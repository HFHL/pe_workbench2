// Run against the local personal preview. Only the source link attributes are
// inspected here. PDF pages and workbook cells are opened from the private catalog.
import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { startPersonal, uploadTencent, finishWork, pendingWork } from '../src/personal.ts'
import { answerPersonal } from '../src/personalChat.ts'
import { events, sources } from '../src/personalEvidence.ts'
const url = 'http://127.0.0.1:4210/?demo=personal#dashboard'
const key = 'workbench.personal.local.v1'
async function setup(t, seed) {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' })
  t.after(() => browser.close())
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  t.after(() => assert.deepEqual(errors, []))
  if (seed)
    await p.addInitScript(
      ({ key, seed }) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(seed))
      },
      { key, seed },
    )
  await p.goto(url)
  p.setDefaultTimeout(17000)
  await p.getByRole('button', { name: '回看历史对话' }).waitFor()
  return p
}
async function shot(p, name) {
  if (!process.env.SHOTS) return
  await p.waitForTimeout(290)
  await p.screenshot({ path: process.env.SHOTS + '/news-' + name + '.png' })
}
const assistant = (p) => p.locator('.entry-scroll')
async function show(el) {
  await el.evaluate((n) => n.scrollIntoView({ block: 'center' }))
}
test('旧界面补齐新闻，历史与已读消息均可追问，个人输入草稿不丢失', async (t) => {
  const state = startPersonal()
  state.dialogue = state.dialogue.filter((m) => !m.event)
  const receipt = state.dialogue.find((m) => m.notice === 'model')
  receipt.read = true
  delete receipt.basis
  const p = await setup(t, state)
  const chat = assistant(p)
  assert.equal(await chat.locator('.exchange').count(), 19)
  await p.reload()
  await chat.locator('.news-follow').first().waitFor()
  assert.equal(await chat.locator('.news-follow').count(), 8)
  assert.equal(await chat.locator('.model-basis').count(), 1)
  assert.equal(await p.locator('.watch-name').count(), 1)
  assert.equal(await p.locator('.notice-row.personal-notice').count(), 1)
  await p.getByRole('button', { name: '回看历史对话' }).click()
  const history = p.locator('.study-history')
  await history.locator('.news-follow').first().waitFor()
  for (const [id, ev] of Object.entries(events)) {
    const link = history.locator('.exchange').filter({ hasText: ev.title }).locator('.news-source a')
    assert.equal(await link.getAttribute('href'), sources[id].url)
    assert.equal(await link.getAttribute('target'), '_blank')
  }
  await show(history.getByText(events.zte.title))
  await shot(p, 'history')
  await p.locator('.news-bell').click()
  await p.getByRole('button', { name: '已读', exact: true }).click()
  const entries = p.locator('.inbox-item')
  await entries.filter({ hasText: events.zte.title }).waitFor()
  assert.equal(await entries.locator('.news-follow').count(), 8)
  const item = entries.filter({ hasText: events.spot.title })
  await item.locator('.inbox-link').click()
  await chat.locator('[data-recalled]').filter({ hasText: events.spot.title }).waitFor()
  await shot(p, 'inbox')
  const input = p.getByLabel('交代工作或提问')
  await input.fill('先保留我的草稿')
  await item.locator('.news-follow').click()
  const reply = chat.locator('.exchange').filter({ hasText: events.spot.prompt })
  await reply.locator('.personal-links button').first().waitFor()
  assert.match(await reply.innerText(), /39\.47/)
  assert.equal(await input.inputValue(), '先保留我的草稿')
  assert.equal(await chat.locator('.exchange').count(), 20)
  await shot(p, 'reply')
  await p.setViewportSize({ width: 390, height: 844 })
  await p.getByRole('button', { name: '展开投研助理' }).click()
  await p.getByRole('button', { name: '回看历史对话' }).click()
  const mobile = history.locator('.model-basis summary')
  await mobile.click()
  await show(mobile)
  await shot(p, 'mobile')
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
})

for (const id of ['cx', 'tx'])
  test('更新依据逐项打开真实文件及对应坐标 · ' + id, { timeout: 118000 }, async (t) => {
    let seed = startPersonal()
    if (id === 'tx') {
      const at = Date.now() - 115000
      seed = uploadTencent(
        seed,
        {
          ref: 'tx-base',
          type: 'sheet',
          name: '原件.xlsx',
          text: '',
          entities: ['腾讯控股'],
          imported: {
            name: '腾讯控股',
            code: '00700.HK',
            method: '分部估值',
            sheets: ['Cover Page', 'SOTP'],
          },
        },
        at,
        true,
      )
      seed = answerPersonal(seed, '更新腾讯模型', undefined, at + 1).state
      for (const job of pendingWork(seed)) seed = finishWork(seed, job, job.due, true)
    }
    const p = await setup(t, seed)
    const basis = assistant(p).locator('.model-basis').last()
    await basis.locator('summary').click()
    const surface = p.locator('.work-source')
    await show(basis)
    await shot(p, id + '-basis')
    const expected =
      id === 'cx'
        ? ['PL!Y26', 'PL!BB56', 'PL!BB33', 'Assumption!AI13']
        : ['CFS!EB104', 'SOTP!H135', 'BS!EC223', 'IS!AF1142']
    const cells = basis.locator('.basis-cell')
    assert.deepEqual(await cells.allTextContents(), expected)
    for (const cell of expected) {
      await basis.getByRole('button', { name: cell, exact: true }).click()
      const [sheet, address] = cell.split('!')
      await surface
        .locator('.sheet-tabs button[aria-pressed=true]')
        .filter({ hasText: sheet })
        .first()
        .waitFor()
      await p.waitForFunction(
        (address) => document.querySelector('.work-source .cell-address')?.value === address,
        address,
      )
      await p
        .waitForFunction(() => document.querySelector('.work-source .cell-formula')?.value, null, {
          timeout: 4500,
        })
        .catch(async (e) => {
          await shot(p, id + '-empty')
          throw e
        })
      assert.ok((await surface.locator('.cell-formula').inputValue()).length > 0)
      console.log('OK', cell, (await surface.locator('.cell-formula').inputValue()).slice(0, 43))
      if (cell === 'PL!BB56') {
        await surface.locator('.cell-address').fill('BB51')
        await surface.locator('.cell-address').press('Enter')
        await p.waitForFunction(
          () => document.querySelector('.work-source .cell-result')?.dataset.cell === 'BB51',
        )
        await basis.getByRole('button', { name: cell, exact: true }).click()
        await p.waitForFunction(
          () => document.querySelector('.work-source .cell-result')?.dataset.cell === 'BB56',
        )
      }
      if (cell === 'PL!BB56' || cell === 'IS!AF1142') await shot(p, id + '-sheet')
    }
    const pages = basis.locator('.basis-links button:not(.basis-cell)')
    assert.equal(await pages.count(), 5)
    for (const button of await pages.all()) {
      const expectedPage = Number((await button.innerText()).match(/第 (\d+) 页/)[1])
      await button.click()
      await surface.locator('.pdf-reader canvas').first().waitFor()
      await p.waitForFunction(
        (n) => Number(document.querySelector('.work-source .pdf-number')?.value) === n,
        expectedPage,
      )
      console.log('OK', await button.innerText())
      if (expectedPage === 10) {
        await surface.getByRole('button', { name: '下一页' }).click()
        await p.waitForFunction(() => document.querySelector('.work-source .pdf-number')?.value === '11')
        await button.click()
        await p.waitForFunction(() => document.querySelector('.work-source .pdf-number')?.value === '10')
        await surface.locator('.pdf-reader canvas').first().waitFor()
      }
      if (expectedPage === 67 || expectedPage === 3) await shot(p, id + '-pdf')
    }
    await p.getByRole('button', { name: '关闭原文' }).click()
    await p.locator('.news-bell').click()
    await p.getByRole('button', { name: '已读', exact: true }).click()
    const inbox = p
      .locator('.inbox-item')
      .filter({ hasText: id === 'cx' ? '长鑫科技' : '腾讯控股' })
      .filter({ hasText: '估值模型已更新' })
    await inbox.locator('summary').click()
    assert.deepEqual(await inbox.locator('.basis-cell').allTextContents(), expected)
    await show(inbox)
    await shot(p, id + '-inbox')
  })
