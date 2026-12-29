// Run with the private 4210 catalog. This test waits out the actual 90 seconds.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { startPersonal, uploadTencent } from '../src/personal.ts'
import { answerPersonal } from '../src/personalChat.ts'

const base = 'http://127.0.0.1:4210/?demo=personal#dashboard'
const directory = new URL('../../../data/viewer/', import.meta.url)
const catalog = JSON.parse(readFileSync(new URL('manifest.json', directory))).files
const source = (ref) => catalog.find((f) => f.refs[ref])
const bytes = (ref) => readFileSync(new URL(source(ref).id, directory))
const prompt = '按最新财报和公告更新腾讯的估值模型，完成了通知我。'

async function start(t) {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  t.after(() => assert.deepEqual(errors, []))
  await page.addInitScript(() => {
    window.Notification = class {
      static permission = 'granted'
      constructor(title) {
        const log = JSON.parse(sessionStorage.getItem('popups') || '[]')
        sessionStorage.setItem('popups', JSON.stringify([...log, title]))
      }
    }
  })
  return page
}

test('腾讯原表上传、跨公司与刷新后约 90 秒交付一次，只有框架和模型通知', { timeout: 165000 }, async (t) => {
  const page = await start(t)
  const reads = []
  page.on('request', (r) => {
    if (r.url().endsWith('/' + source('tx-book').id)) reads.push(Date.now())
  })
  const shot = async (name) => {
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/delivery-' + name + '.png' })
  }
  const popups = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('popups') || '[]'))
  const chat = page.locator('.entry-scroll .exchange')
  const task = page.locator('.agentdesk .personal-task').filter({ hasText: '更新估值模型' })
  const delivery = chat.filter({ hasText: '腾讯的新模型已归档' })
  const input = page.getByLabel('交代工作或提问')
  await page.goto(base)
  await page.getByRole('button', { name: '回看历史对话' }).waitFor()
  const file = process.env.PERSONAL_BOOK || {
    name: '腾讯控股-原模型.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: bytes('tx-base'),
  }
  await page.locator('.shell>input[type=file]').setInputFiles(file)
  await chat.filter({ hasText: '这次研究腾讯，你想先看什么？' }).waitFor()
  await input.fill(prompt)
  const submitted = Date.now()
  await input.press('Enter')
  await task.getByText('后台处理中').waitFor()
  await chat.filter({ hasText: '做好后通知你' }).waitFor()
  await page.reload()
  await task.getByText('后台处理中').waitFor()
  await page.getByRole('button', { name: '公司看板 长鑫科技' }).click()
  await page.locator('.company-header h1').getByText('长鑫科技').waitFor()
  await chat.filter({ hasText: '腾讯的投资框架已整理好' }).waitFor({ timeout: 55000 })
  await page.waitForTimeout(Math.max(0, submitted + 82000 - Date.now()))
  assert.deepEqual(await popups(), ['腾讯控股 · 投资框架已更新'])
  assert.equal(await delivery.count(), 0)
  assert.deepEqual(reads, [])
  assert.ok(await task.isVisible())
  await shot('pending')
  await delivery.waitFor({ timeout: 21000 })
  console.log('交付用时（毫秒）', Date.now() - submitted)
  assert.ok(reads.length > 0 && reads[0] - submitted >= 90000)
  assert.match(decodeURIComponent(page.url()), /长鑫科技/)
  await task.waitFor({ state: 'detached' })
  await page.locator('.personal-banner').filter({ hasText: '腾讯控股 · 估值模型已更新' }).waitFor()
  await shot('banner')
  assert.equal(await chat.filter({ hasText: /腾讯控股.*长期跟踪 · 自由现金流/s }).count(), 0)
  assert.equal(await chat.filter({ hasText: '长期跟踪 · HBM 交付待验证' }).count(), 1)
  await page.goto(base)
  await page.locator('.watch-card').filter({ hasText: '484.23' }).waitFor()
  assert.equal(await delivery.count(), 1)
  await shot('dashboard')
  await delivery.getByRole('button', { name: '查看最新模型' }).click()
  const select = page.getByLabel('切换估值工作簿')
  await page.locator('.sheet-tabs button[aria-pressed=true]').first().waitFor()
  assert.match(await select.locator('option:checked').innerText(), /腾讯控股.*20261228/)
  assert.equal(await select.locator('option').count(), 2)
  await shot('book')
  for (const ref of ['tx-book', 'tx-base']) {
    if (ref === 'tx-base') await select.selectOption({ index: 1 })
    await page.locator('.sheet-tabs button[aria-pressed=true]').first().waitFor()
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: '下载原件' }).click()
    assert.deepEqual(readFileSync(await (await download).path()), bytes(ref))
  }
  await page.locator('.news-bell').click()
  await page.getByRole('button', { name: '已读', exact: true }).click()
  const inbox = page.locator('.inbox-item').filter({ hasText: '腾讯的新模型已归档' })
  await inbox.locator('.inbox-link').click()
  await select.locator('option:checked').filter({ hasText: '20261228' }).waitFor({ state: 'attached' })
  await delivery.getByRole('button', { name: '三表验收' }).click()
  await page.locator('.pdf-reader canvas').first().waitFor()
  assert.deepEqual(await popups(), ['腾讯控股 · 投资框架已更新', '腾讯控股 · 估值模型已更新'])
})

function uploadedState(at) {
  return uploadTencent(
    startPersonal(),
    {
      ref: 'tx-base',
      type: 'sheet',
      name: source('tx-base').name,
      text: '',
      imported: { name: '腾讯控股', code: '00700.HK', method: '分部估值', sheets: ['Cover Page', 'SOTP'] },
      entities: ['腾讯控股'],
    },
    at,
    true,
  )
}

test('咨询耗时不委托，投资框架缺失时仍能单独交付腾讯模型并核验目标价', async (t) => {
  const page = await start(t)
  const at = Date.now() - 100000
  const state = uploadedState(at)
  const key = 'workbench.personal.local.v1'
  await page.addInitScript(
    ({ key, state }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(state))
    },
    { key, state },
  )
  await page.route('**/__originals/' + source('tx-framework').id, (r) => r.fulfill({ status: 404 }))
  await page.goto(base)
  const chat = page.locator('.entry-scroll .exchange')
  const input = page.getByLabel('交代工作或提问')
  await chat.filter({ hasText: '整理投资框架未完成' }).waitFor()
  await input.fill('腾讯调模要几分钟')
  await input.press('Enter')
  await chat.filter({ hasText: '约需 90 秒' }).waitFor()
  assert.equal(await page.locator('.agentdesk .personal-task').count(), 0)
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key)
  assert.deepEqual(saved.projects[0].personal.jobs, [])
  const due = answerPersonal(saved, prompt, undefined, at).state
  await page.evaluate(({ key, due }) => localStorage.setItem(key, JSON.stringify(due)), { key, due })
  await page.reload()
  await chat.filter({ hasText: '腾讯的新模型已归档' }).waitFor()
  await input.fill('腾讯的目标价是多少？')
  await input.press('Enter')
  const answer = chat.filter({ hasText: '腾讯的目标价是多少？' })
  await answer.getByText(/分部估值 484\.23.*485 港元/).waitFor()
  assert.doesNotMatch(await answer.innerText(), /409\.67|没能核对|核对未完成/)
})

test('旧演示的复核版损坏时不可发布，已排队及历史腾讯预警也不再出现', async (t) => {
  const page = await start(t)
  const at = Date.now() - 100000
  const state = answerPersonal(uploadedState(at), prompt, undefined, at).state
  const tx = state.projects[0]
  const job = tx.personal.jobs.find((j) => j.kind === 'model')
  delete job.due
  tx.personal.jobs = [{ id: 'obsolete', owner: 'tx', kind: 'risk', start: at, due: at + 2000 }, job]
  state.dialogue.push({
    id: 'old',
    owner: 'tx',
    notice: 'risk',
    title: '旧版腾讯预警',
    question: '',
    answer: '旧版提醒',
    at,
  })
  await page.addInitScript(
    (s) => localStorage.setItem('workbench.personal.local.v1', JSON.stringify(s)),
    state,
  )
  const corrupt = Buffer.from(bytes('tx-book'))
  corrupt[0] ^= 1
  let checked = false
  await page.route('**/__originals/' + source('tx-book').id, (r) => {
    checked = true
    return r.fulfill({ body: corrupt })
  })
  await page.goto(base)
  await page.locator('.entry-scroll').getByText('更新估值模型未完成').waitFor()
  const body = await page.locator('body').innerText()
  assert.ok(checked)
  assert.doesNotMatch(body, /旧版腾讯预警|腾讯的新模型已归档|484\.23/)
  assert.match(body, /原工作簿/)
  assert.match(body, /HBM 交付待验证/)
  assert.deepEqual(await page.evaluate(() => JSON.parse(sessionStorage.getItem('popups'))), [
    '腾讯控股 · 更新估值模型未完成',
  ])
})
