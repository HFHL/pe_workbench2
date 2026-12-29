// End-to-end rehearsal requires the opt-in/private 4210 catalog, never fixture
// copies in source control. Run with node --test tests/personal.local.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { material, note, startPersonal, uploadTencent } from '../src/personal.ts'
const privateDir = new URL('../../../data/viewer/', import.meta.url)
const files = JSON.parse(readFileSync(new URL('manifest.json', privateDir), 'utf8')).files
const original = files.find((f) => f.refs['tx-base'])
const base = 'http://127.0.0.1:4210/'
test('rehearsal with local filings and both actual workbooks', { timeout: 205000 }, async (t) => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  const revised = files.find((f) => f.refs['tx-book'])
  assert.ok(revised)
  page.setDefaultTimeout(30000)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (url.pathname.endsWith('/' + revised.id)) errors.push('后台读取了腾讯复核版')
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== new URL(base).origin)
      errors.push(url.href)
  })
  // Exercise the browser-notification path without sending OS notifications.
  await page.addInitScript(() => {
    window.alertLog = JSON.parse(sessionStorage.getItem('alertLog') || '[]')
    window.Notification = class {
      static permission = sessionStorage.getItem('notices') || 'default'
      static async requestPermission() {
        window.Notification.permission = 'granted'
        sessionStorage.setItem('notices', 'granted')
        return 'granted'
      }
      constructor(title, options) {
        window.alertLog.push({ title, ...options })
        sessionStorage.setItem('alertLog', JSON.stringify(window.alertLog))
      }
    }
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const timeline = page.locator('.entry-scroll .exchange')
  const input = page.getByLabel('交代工作或提问')
  const select = page.getByLabel('切换估值工作簿')
  const waitBook = async (name) => {
    const start = Date.now()
    await page.locator('.sheet-tabs button[aria-pressed=true]').first().waitFor()
    console.log(
      'Loaded',
      name,
      Date.now() - start,
      await page.locator('.sheet-tabs button[aria-pressed=true]').first().innerText(),
    )
  }
  const ask = async (text, reply, tools = false) => {
    await input.fill(text)
    await input.press('Enter')
    const turn = timeline.filter({ hasText: text }).last()
    if (tools) {
      const status = turn.getByRole('status')
      await turn.locator('.reply-intro.reply-stream').waitFor({ timeout: 2500 })
      assert.equal(await turn.locator('.finding-text').count(), 0)
      await status.filter({ hasText: '查找相关资料' }).waitFor({ timeout: 3500 })
      await status.filter({ hasText: '三季度业绩' }).waitFor({ timeout: 3500 })
      await status.filter({ hasText: '中期业绩' }).waitFor({ timeout: 3500 })
      if (reply === '860') await status.filter({ hasText: '计算算力预付款' }).waitFor({ timeout: 3500 })
      await turn.locator('.reply-trace').waitFor({ timeout: 4500 })
      await turn.locator('.finding-text.reply-stream').waitFor({ timeout: 2000 })
    }
    await turn
      .locator('.finding-text')
      .filter({ hasText: reply })
      .waitFor({ timeout: tools ? 10000 : 5500 })
    if (tools) await turn.locator('.personal-links button').first().waitFor({ timeout: 9000 })
  }
  const shot = async (name) => {
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/demo-' + name + '.png' })
  }
  try {
    await page.goto(base + '?demo=personal#dashboard')
    await button('回看历史对话').waitFor()
    assert.equal(await page.locator('.watch-name').count(), 1)
    assert.equal(await timeline.count(), 19)
    assert.doesNotMatch(await page.locator('body').innerText(), /腾讯/)
    await page.evaluate(() => {
      localStorage.setItem('research.season.pool.v1', 'regular-pool')
      localStorage.setItem('workbench.season.open.v1', 'regular-case')
      localStorage.setItem('workbench.research-assistant.v6.ashare', 'regular-history')
    })
    await shot('home')
    await page.locator('.news-bell').click()
    await button('开启系统通知').click()
    await page.getByText('已允许系统通知').waitFor()
    await button('回看历史对话').click()
    await page.locator('.study-history').getByText('上传原模型', { exact: true }).waitFor()
    await page.locator('.study-history').getByText('回到对话').first().click()
    await page.waitForTimeout(280)
    assert.ok(await timeline.first().evaluate((e) => e.getBoundingClientRect().top < 180))
    await button('估值模型').click()
    await waitBook('cx')
    await select.selectOption({ label: '长鑫科技.xlsx' })
    await waitBook('cx-base')
    await ask('打开最新估值模型', '复核版')
    await waitBook('cx-latest')
    assert.match(await select.locator('option:checked').innerText(), /长鑫.*20261228/)
    await page.locator('.shell>input[type=file]').setInputFiles({
      name: '腾讯控股-原模型.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: readFileSync(new URL(original.id, privateDir)),
    })
    await timeline.last().getByText('已加入腾讯控股', { exact: true }).waitFor()
    await timeline
      .last()
      .getByText(/你想先看什么？/)
      .waitFor()
    assert.match(await timeline.last().innerText(), /你想先看/)
    assert.equal(await page.locator('.watch-name').count(), 2)
    await ask('腾讯最近的经营情况怎么样？有哪些变化值得关注？', '自由现金流连续两季为负', true)
    await ask('那收入还在涨，钱都花到哪儿去了？', '860', true)
    await ask('先看 AI 投入和自由现金流，游戏广告也看看', '691', true)
    await ask('为什么现金流成了负数？', '860', true)
    await ask('打开腾讯的估值模型', '你上传的')
    await waitBook('uploaded')
    assert.match(await page.locator('.original-title').innerText(), /腾讯控股-原模型/)
    await shot('before')
    const framework = timeline.filter({ hasText: '腾讯的投资框架已整理好' })
    await framework.waitFor()
    assert.doesNotMatch(await page.locator('body').innerText(), /七节/)
    await framework.getByRole('button', { name: '投资框架', exact: true }).click()
    await page.locator('.pdf-reader canvas').first().waitFor()
    await ask('按最新财报和公告更新腾讯的估值模型，完成了通知我。', '做好后通知你')
    const acceptedAt = Date.now()
    const task = page.locator('.agentdesk .personal-task').filter({ hasText: '腾讯控股' })
    await task.getByText('后台处理中').waitFor()
    assert.equal(await task.locator('progress').count(), 0)
    await shot('commission')
    await page.reload()
    await page.locator('.agentdesk .personal-task').waitFor({ timeout: 6000 })
    await button('公司看板 长鑫科技').click()
    await page.locator('.company-header h1').getByText('长鑫科技').waitFor()
    await timeline.filter({ hasText: '长期跟踪 · HBM 交付待验证' }).waitFor()
    assert.equal(await timeline.filter({ hasText: '长期跟踪 · 自由现金流连续为负' }).count(), 0)
    assert.match(decodeURIComponent(page.url()), /长鑫科技/)
    assert.deepEqual(await page.evaluate(() => window.alertLog.map((n) => n.title)), [
      '腾讯控股 · 投资框架已更新',
    ])
    await ask('以后帮我长期盯着腾讯的现金流和 AI 投入，有风险就提醒我。', '持续跟踪')
    await page.locator('.news-bell').click()
    const risk = page.locator('.inbox-item').filter({ hasText: '长期跟踪 · HBM 交付待验证' })
    assert.equal(
      await page.locator('.inbox-item').filter({ hasText: '长期跟踪 · 自由现金流连续为负' }).count(),
      0,
    )
    await risk.waitFor()
    await shot('notice')
    await risk.getByRole('button', { name: '标为已读' }).click()
    await button('已读').click()
    await risk.waitFor()
    await button('长期跟踪').click()
    await page.locator('.inbox-view').getByText('自由现金流、AI 投入、游戏和广告').waitFor()
    await ask('暂停跟踪腾讯', '暂停')
    await page.locator('.inbox-view').getByText('已暂停').waitFor()
    await ask('恢复腾讯的长期跟踪，有风险提醒我', '持续跟踪')
    await page.getByRole('button', { name: /进行中 1/ }).click()
    await page.locator('.inbox-view .personal-task').getByText('后台处理中').waitFor()
    await shot('pending')
    // Cross the previous completion deadline with the original file still accessible.
    await page.waitForTimeout(Math.max(0, 39000 - (Date.now() - acceptedAt)))
    await task.getByText('后台处理中').waitFor()
    assert.doesNotMatch(await task.innerText(), /%|复核三表/)
    assert.equal(await timeline.filter({ hasText: /腾讯控股.*估值模型已更新/s }).count(), 0)
    assert.ok(await page.evaluate(() => !window.alertLog.some((n) => n.title.includes('估值模型已更新'))))
    await page
      .getByRole('button', { name: /最新动态/ })
      .first()
      .click()
    assert.equal(
      await page
        .locator('.inbox-item')
        .filter({ hasText: /腾讯控股.*估值模型已更新/s })
        .count(),
      0,
    )
    await ask('腾讯模型更新好了吗？', '预计还要')
    assert.deepEqual(await page.evaluate(() => window.alertLog.map((n) => n.title)), [
      '腾讯控股 · 投资框架已更新',
    ])
    await ask('打开腾讯的估值模型', '你上传的')
    await waitBook('original after update request')
    assert.match(await page.locator('.original-title').innerText(), /腾讯控股-原模型/)
    assert.equal(await select.count(), 0)
    await shot('retained')
    await ask('取消腾讯模型更新', '已经停止')
    await task.waitFor({ state: 'detached' })
    await ask('更新腾讯估值模型', '在后台更新')
    await task.getByText('后台处理中').waitFor()
    await button('原型说明').click()
    await button('重置演示').click()
    await button('重置演示').click()
    await page.locator('.watch-name').filter({ hasText: '长鑫' }).waitFor()
    assert.equal(await page.locator('.watch-name').count(), 1)
    assert.equal(await timeline.count(), 19)
    assert.deepEqual(
      await page.evaluate(() =>
        ['research.season.pool.v1', 'workbench.season.open.v1', 'workbench.research-assistant.v6.ashare'].map(
          (key) => localStorage.getItem(key),
        ),
      ),
      ['regular-pool', 'regular-case', 'regular-history'],
    )
    assert.ok(await page.evaluate(() => localStorage.getItem('personal.research.season.pool.v1')))
    assert.deepEqual(errors, [])
  } catch (err) {
    await shot('issue')
    console.error(errors, (await page.locator('body').innerText()).slice(-460))
    throw err
  }
})

test('长鑫回复先开场后核对，连发时等上轮答完，刷新不重播旧回复', { timeout: 50000 }, async (t) => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage()
  await page.goto(base + '?demo=personal#dashboard')
  const input = page.getByLabel('交代工作或提问')
  const ask = async (question) => {
    await input.fill(question)
    await input.press('Enter')
    return page.locator('.entry-scroll .exchange').filter({ hasText: question })
  }
  const start = Date.now()
  const first = await ask('长鑫的估值为什么下调了？')
  await first.locator('.reply-intro.reply-stream').waitFor({ timeout: 2500 })
  assert.doesNotMatch(await first.innerText(), /H29|51\.22/)
  await first.getByRole('status').filter({ hasText: '读取原模型' }).waitFor()
  assert.match(await first.innerText(), /原表和复核版/)
  await first.getByRole('status').filter({ hasText: '读取复核版' }).waitFor()
  await first.locator('.finding-text.reply-stream').waitFor()
  const second = await ask('长鑫的 HBM 放量怎么看？')
  await second.getByText('等待上一条回复').waitFor({ timeout: 2000 })
  assert.equal(await second.locator('.reply-intro').count(), 0)
  await first.locator('.personal-links button').first().waitFor()
  console.log('长鑫首轮用时', Date.now() - start)
  assert.match(await first.innerText(), /51\.22/)
  await second.locator('.reply-intro.reply-stream').waitFor({ timeout: 2500 })
  await second.locator('.personal-links button').first().waitFor()
  await page.reload()
  await first.locator('.personal-links button').first().waitFor()
  assert.equal(await page.locator('.reply-stream, .reply-current').count(), 0)
  assert.match(await second.innerText(), /163\.14/)
  assert.equal(await first.locator('.reply-intro').count(), 1)
  await first.locator('summary').click()
  assert.match(await first.innerText(), /H29.*129.*H29.*51/s)
})

test('减少动态效果时直接显示每段文字，原件核对失败不提前给出数值', async (t) => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const id = files.find((f) => f.refs['cx-base']).id
  await page.route('**/__originals/' + id, (r) => r.abort())
  await page.goto(base + '?demo=personal#dashboard')
  const input = page.getByLabel('交代工作或提问')
  const question = '长鑫的估值为什么下调了？'
  await input.fill(question)
  await input.press('Enter')
  const turn = page.locator('.entry-scroll .exchange').filter({ hasText: question })
  await turn.locator('.reply-intro').waitFor()
  assert.equal(await turn.locator('.reply-stream').count(), 0)
  assert.match(await turn.innerText(), /原表和复核版的估值。/)
  await turn.locator('.finding-text').filter({ hasText: '没能核对' }).waitFor({ timeout: 6000 })
  assert.doesNotMatch(await turn.innerText(), /129 元|51\.22/)
  assert.equal(await turn.locator('.reply-stream').count(), 0)
  await turn.locator('summary').click()
  assert.match(await turn.innerText(), /未能核对/)
})

// Previous rehearsals may already have a verified version. Check that those
// saved files and their original reading links still work independently.
test('previously archived Tencent workbooks remain readable', { timeout: 60000 }, async (t) => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const select = page.getByLabel('切换估值工作簿')
  const state = uploadTencent(
    startPersonal(),
    {
      ref: 'tx-base',
      name: original.name,
      text: '',
      type: 'sheet',
      entities: ['腾讯控股'],
    },
    Date.now(),
    true,
  )
  const tx = state.projects[0]
  tx.personal.jobs = []
  tx.docs.push(material('tx-book'))
  const prior = note(state, tx, Date.now(), '', '腾讯旧版归档', {
    notice: 'model',
    title: '估值模型已更新',
    refs: ['tx-book', 'verified-checks'],
  })
  await page.addInitScript(
    (s) => localStorage.setItem('workbench.personal.local.v1', JSON.stringify(s)),
    prior,
  )
  await page.goto(base + '?demo=personal#dashboard')
  await page.locator('.news-bell').click()
  await page.locator('.inbox-item').filter({ hasText: '腾讯旧版归档' }).locator('.inbox-link').click()
  await page.locator('.sheet-tabs button[aria-pressed=true]').first().waitFor()
  assert.match(await select.locator('option:checked').innerText(), /腾讯控股.*20261228/)
  assert.equal(await select.locator('option').count(), 2)
  await button('SOTP').click()
  await page.getByLabel('跳转单元格').fill('J134')
  await page.getByLabel('跳转单元格').press('Enter')
  await page.locator('.sheet-tabs button[aria-pressed=true]').filter({ hasText: 'SOTP' }).waitFor()
  await page.locator('.news-bell').click()
  await button('已读').click()
  await page.locator('.inbox-item').filter({ hasText: '腾讯旧版归档' }).waitFor()
})
