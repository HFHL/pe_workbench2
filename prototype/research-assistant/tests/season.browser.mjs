// npm run test:browser uses fresh, offline browser profiles. Set BROWSER_CHANNEL=chromium
// for Playwright's bundled Chromium, or use the installed Chrome (default).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

let server, browser, base
before(async () => {
  if (process.env.PREVIEW_ORIGIN) base = process.env.PREVIEW_ORIGIN
  else {
    server = await createServer({
      server: { host: '127.0.0.1', port: 0, hmr: false, open: false },
      logLevel: 'error',
    })
    await server.listen()
    base = server.resolvedUrls.local[0]
  }
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' })
})
after(async () => {
  await browser?.close()
  await server?.close()
})

async function start(t, hash = 'dashboard', width = 1440, clock = false) {
  const context = await browser.newContext({ viewport: { width, height: 920 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  const errors = []
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== new URL(base).origin) {
      errors.push('unexpected request to ' + url.origin)
      return route.abort()
    }
    return route.continue()
  })
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(7500)
  t.after(async () => {
    await context.close()
    assert.deepEqual(errors, [])
  })
  if (clock) await page.clock.install()
  await page.goto(new URL('#' + hash, base).href)
  await page.waitForSelector('.work-page')
  const input = page.locator('.work-side .composer textarea')
  const ask = async (text) => {
    await input.fill(text)
    await input.press('Enter')
  }
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const last = page.locator('.work-side [role=log] article').last()
  return { page, input, ask, click, last }
}

import { forecastFile } from '../src/season/forecastFile.ts'
import { sample, initial, evaluate } from '../src/season/dcf.ts'
import { rehearse } from './fixtures/filings.ts'
import { classify } from '../src/season/pool/report.ts'
import { strFromU8, unzipSync, strToU8, zipSync } from 'fflate'
import { readFile } from 'node:fs/promises'
const fixture = () => ({
  name: '测试底稿.xlsx',
  mimeType: 'application/octet-stream',
  buffer: Buffer.from(forecastFile(sample, initial, 'v1.0')),
})
async function expectContent(locator, match) {
  await locator.filter({ hasText: match }).first().waitFor()
}
async function fits(page) {
  const overflow = await page
    .locator('.season-scroll, .work-page, .season-page, .home-bar, .season-page>nav')
    .evaluateAll((list) =>
      list
        .filter((e) => e.scrollWidth - e.clientWidth > 2)
        .map((e) => [e.className, e.scrollWidth, e.clientWidth]),
    )
  assert.deepEqual(overflow, [])
}

test('retired links return to dashboard and existing workflows open their own tools', async (t) => {
  const { page, click, ask } = await start(t, 'season/run')
  await page.locator('.home-desk').waitFor()
  assert.equal(new URL(page.url()).hash, '#dashboard')
  for (const old of ['dashboard/pool', 'dashboard/run', 'season/pool']) {
    await page.goto(new URL('#' + old, base).href)
    await page.waitForURL('**/#dashboard')
    await page.locator('.home-desk').waitFor()
    assert.doesNotMatch(await page.locator('body').innerText(), /覆盖池|财报季|演练 52 家/)
    assert.doesNotMatch(await page.locator('.navigator').first().textContent(), /覆盖池|财报季/)
    assert.equal(
      await page.locator('.rp-pool, .rp-highlights, .rp-filters, [data-testid=pool-progress]').count(),
      0,
    )
  }
  await ask('打开 Excel')
  await page.locator('.bk input[type=file]').waitFor({ state: 'attached' })
  assert.equal(new URL(page.url()).hash, '#files/excel')
  assert.doesNotMatch(await page.locator('body').innerText(), /覆盖池|财报季|演练 52 家/)
  await page.goto(new URL('#company/长鑫科技/valuation', base).href)
  await page.locator('.company-view').waitFor()
  assert.equal(await page.locator('.capital-impact,.model-summary,.snapshot-view').count(), 0)
  assert.doesNotMatch(
    await page.locator('.company-view').innerText(),
    /进入情景测算|用原工作簿调模|按公告股本测算/,
  )
  const picker = page.waitForEvent('filechooser')
  await click('选择 Excel 工作簿')
  await (await picker).setFiles(fixture())
  await page.locator('.company-view .original-viewport').waitFor()
  assert.match(decodeURIComponent(page.url()), /company\/长鑫科技\/valuation$/)
  assert.match(await page.locator('.company-view').innerText(), /测试底稿\.xlsx/)
  await ask('打开 Excel')
  await page.locator('.bk input[type=file]').waitFor({ state: 'attached' })
  assert.equal(new URL(page.url()).hash, '#files/excel')
})

// Simulate previous browser data without exposing any batch UI or commands.
async function loadArchivedModel(page, batch, name) {
  const rows = []
  await rehearse(
    batch,
    (row) => rows.push(row),
    evaluate,
    async () => {},
  )
  assert.equal(rows.length, 52)
  assert.deepEqual(
    ['Beat', 'In-Line', 'Miss'].map((c) => rows.filter((r) => classify(r.gap) === c).length),
    [21, 25, 6],
  )
  const selected = rows.find((r) => r.name === name)
  assert.ok(selected)
  await page.evaluate(
    ({ rows, id }) => {
      const local = { rows: [], threshold: 3, alerts: [] }
      localStorage.setItem(
        'research.season.pool.v1',
        JSON.stringify({ local, demo: { ...local, rows }, mode: 'demo' }),
      )
      localStorage.setItem('workbench.season.open.v1', id)
    },
    { rows, id: selected.id },
  )
  await page.reload()
}

test('saved single model → evidence → selective approval → reload → risk answer → rollback', async (t) => {
  const { page, ask, click, last } = await start(t)
  await loadArchivedModel(page, 'old', '澜起科技')
  await ask('打开 Excel')
  assert.equal(await page.locator('.rp-filters, .rp-list, .rp-highlights').count(), 0)
  await click('查看三表与估值草案')
  await expectContent(page.locator('.forecast-result'), /49.2.*56.4/s)
  assert.equal(await page.locator('.forecast-matrix button').count(), 9)
  await page.locator('.forecast-matrix button').last().click()
  await fits(page)
  await page.getByLabel('永续增长率 g（%）').fill('3')
  await page.getByLabel('永续增长率 g（%）').press('Enter')
  await click('复核模型改动')
  await page.getByRole('checkbox', { name: '永续增长率 g' }).uncheck()
  await expectContent(page.locator('.model-review'), /56\.4/)
  await page.locator('.mr-sources button').filter({ hasText: /42/ }).first().click()
  await expectContent(page.locator('.work-source'), /36\.8|高端产品/)
  await click('关闭原文')
  await click('确认替换 2 项')
  await expectContent(page.locator('.model-review'), /已保存 · v1.1/)
  await click('返回模型')
  assert.equal(await page.getByLabel('永续增长率 g（%）').inputValue(), '2.5')
  await page.reload()
  await expectContent(page.locator('.earn-meta'), /v1.1/)
  const qtime = performance.now()
  await ask('昨天上调毛利率的依据和风险是什么？')
  await expectContent(last, /风险情景/)
  t.diagnostic('Confirmed model question including render ' + Math.round(performance.now() - qtime) + 'ms')
  const text = await last.innerText()
  for (const token of ['v1.1', 'IS!C24', '08:12', '待验证假设', '42', '56.4'])
    assert.ok(text.includes(token), text)
  await last.locator('.model-references button').filter({ hasText: /42/ }).first().click()
  await expectContent(page.locator('.work-source'), /高端产品/)
  await click('关闭原文')
  await loadArchivedModel(page, 'new', '天齐锂业')
  await expectContent(page.locator('.forecast h2'), /天齐锂业/)
  await click('查看模型 v1.1')
  await expectContent(page.locator('.model-review'), /澜起科技.*v1.1/s)
  await click('CF!D42')
  await expectContent(page.locator('.forecast-focus'), /17.8/)
  await click('查看模型版本')
  await click('v1.0')
  await click('回滚至 v1.0')
  await click('确认回滚')
  await expectContent(page.locator('.model-review'), /已保存 · v1.2/)
  await click('返回模型')
  assert.equal(await page.getByLabel('2026E 二期产能利用率（%）').inputValue(), '84')
  await ask('把二期产能利用率上调至91%，重算估值')
  await expectContent(last, /尚未确认.*56\.4/)
  await ask('将利用率调至110%')
  await expectContent(last, /0–100%.*没有修改/)
  assert.equal(await page.getByLabel('2026E 二期产能利用率（%）').inputValue(), '91')
  await click('返回综合看板')
  await page.locator('.home-desk').waitFor()
  assert.equal(await page.getByRole('button', { name: '覆盖池' }).count(), 0)
  assert.equal(await page.getByTestId('pool-progress').count(), 0)
})

test('open .xlsx → ask selection → edit via shared assistant → approve → reopen copy with actuals and formulas', async (t) => {
  const { page, ask, click, last } = await start(t, 'files/excel')
  const file = fixture()
  const startTime = performance.now()
  const open = async (file) => page.locator('.bk input[type=file]').setInputFiles(file)
  const cell = (ref) => page.locator('[data-cell="' + ref + '"]')
  await open(file)
  await cell('IS!B12').click()
  t.diagnostic(
    'Local Excel ' +
      file.buffer.length +
      ' bytes, load to first selection ' +
      Math.round(performance.now() - startTime) +
      'ms',
  )
  await cell('IS!D12').click({ modifiers: ['Shift'] })
  await ask('解释这个选区的影响')
  await expectContent(last, /IS!B12.*78%.*84%.*88%/s)
  await ask('把二期产能利用率上调至 91%，重算估值')
  await expectContent(last, /已试算 2 格/)
  assert.equal(await cell('IS!B12').innerText(), '78%')
  assert.equal(await cell('IS!C12').innerText(), '91%')
  await expectContent(page.locator('.bk-goal'), /56.40/)
  await click('提交复核')
  await click('确认替换 2 项')
  await expectContent(page.locator('.model-review'), /已保存 · v1.1/)
  await click('返回模型')
  const download = page.waitForEvent('download')
  await click('下载工作副本')
  const saved = await download
  const data = await readFile(await saved.path())
  const parts = unzipSync(data)
  assert.match(strFromU8(parts['xl/worksheets/sheet4.xml']), /56\.404/)
  await open({ ...file, name: saved.suggestedFilename(), buffer: data })
  await expectContent(page.locator('.bk-title'), /工作副本/)
  await expectContent(page.locator('.bk-goal'), /56.40/)
  assert.equal(await cell('IS!B12').innerText(), '78%')
  await open(file)
  await expectContent(page.locator('.bk-tools'), /v1.1/)
  await expectContent(page.locator('.bk-goal'), /56.40/)
  await fits(page)
})

test('mobile layout and dark mode, local filing + valuation assumptions, conditional alert and manual export', async (t) => {
  const { page, click } = await start(t, 'files/excel', 390)
  await click('切换到深色模式')
  await page.getByText('核对单家公司公告', { exact: true }).click()
  await fits(page)
  await page.getByPlaceholder('输入或选择公司').fill('集成验收甲')
  for (const [kind, text] of [
    ['底稿说明', '营业收入 10 亿元，毛利率 40%'],
    ['交易所公告', '营业收入 9 亿元，毛利率 36%'],
  ]) {
    await page.getByLabel('资料类型').selectOption(kind)
    await page.getByLabel('粘贴原文').fill(text)
    await click('导入并核对')
  }
  await expectContent(page.locator('.rp-detail'), /低于预期.*-10%/)
  await click('预警记录')
  await click('查看依据')
  await page.getByLabel('通知渠道').selectOption('钉钉')
  const download = page.waitForEvent('download')
  await click('导出通知')
  const saved = await download
  assert.match(await readFile(await saved.path(), 'utf8'), /钉钉.*集成验收甲.*4 个百分点/s)
  await click('标记已处理')
  await click('重新打开')
  await fits(page)
  await page.getByPlaceholder('输入或选择公司').fill('另一家公司')
  assert.equal(await page.locator('.rp-detail').count(), 0)
  assert.equal(await page.getByRole('button', { name: '查看依据' }).count(), 0)
  await page.getByText('核对单家公司公告', { exact: true }).click()
  await click('查看三表与估值草案')
  await fits(page)
  await click('复核模型改动')
  assert.equal(await page.getByRole('checkbox', { name: '永续增长率 g' }).isChecked(), false)
  assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 2)
  await fits(page)
  await click('返回模型')
  await click('返回综合看板')
  await page.goto(new URL('#files/excel', base).href)
  await page.locator('.bk input[type=file]').setInputFiles(fixture())
  await page.locator('.bk-tools').waitFor()
  await fits(page)
})
test('real filing maps exact period, withdrawal of source invalidates approval and a fresh binding uses new evidence', async (t) => {
  const { page, click } = await start(t, 'files/excel')
  await page.getByText('核对单家公司公告', { exact: true }).click()
  await page.getByPlaceholder('输入或选择公司').fill('测试标的')
  await page.getByPlaceholder('2026Q3').fill('2026')
  await page.getByLabel('资料类型').selectOption('交易所公告')
  await page.getByLabel('选择本地资料').setInputFiles({
    name: '样例文件.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('二期产能利用率 91%。营业收入 108 亿元。'),
  })
  await click('导入并核对')
  await page.getByLabel('绑定 Excel 底稿').setInputFiles(fixture())
  await expectContent(page.locator('.bk-notice'), /1 项匹配/)
  await expectContent(page.locator('.bk-changes'), /91%/)
  await click('提交复核')
  await expectContent(page.locator('.model-review'), /样例文件.txt/)
  await click('返回模型')
  await page.getByText('核对单家公司公告', { exact: true }).click()
  await page.locator('.rp-sources summary').first().click()
  await click('移除此来源')
  await click('确认移除并重算')
  await expectContent(page.locator('.season-scroll'), /来源已变化/)
  assert.equal(await page.getByRole('button', { name: '提交复核' }).isDisabled(), true)
  await click('审批与版本')
  assert.equal(await page.getByRole('button', { name: /确认替换/ }).count(), 0)
})

test('direct sample matches model and stops at a broken balance equation', async (t) => {
  const { page, click } = await start(t, 'files/excel')
  await click('打开四表 Excel 示例')
  await expectContent(page.locator('.bk-goal'), /49.20/)
  await page.locator('[data-cell="IS!D12"]').click()
  await page.getByLabel('修改选区').fill('0%')
  await click('预览修改')
  await expectContent(page.locator('.bk-error'), /DCF!C9.*终值期/)
  assert.ok(await page.getByRole('button', { name: '提交复核' }).isDisabled())
  await click('撤回')
  await click('BS')
  await page.locator('[data-cell="BS!C15"]').click()
  await page.getByLabel('修改选区').fill('30')
  await click('预览修改')
  await expectContent(page.locator('.bk'), /BS!C17.*配平差额/)
  assert.ok(await page.getByRole('button', { name: '提交复核' }).isDisabled())
})

test('reads 12 sheets and 486 numeric formulas without truncation, including inputs below row 100', async (t) => {
  const { page, click } = await start(t, 'files/excel')
  const sheets = Array.from({ length: 12 }, (_, i) => 'Tab' + (i + 1))
  const parts = {
    'xl/workbook.xml': strToU8(
      '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        sheets.map((name) => '<sheet name="' + name + '" r:id="' + name + '"/>').join('') +
        '</sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<Relationships>' +
        sheets
          .map((name) => '<Relationship Id="' + name + '" Target="worksheets/' + name + '.xml"/>')
          .join('') +
        '</Relationships>',
    ),
  }
  for (const [index, name] of sheets.entries()) {
    const rows = Array.from({ length: index < 6 ? 41 : 40 }, (_, i) => {
      const row = 101 + i
      return (
        '<row r="' +
        row +
        '"><c r="A' +
        row +
        '"><v>' +
        row +
        '</v></c><c r="B' +
        row +
        '"><f>Tab1!A' +
        row +
        '*2</f><v>0</v></c></row>'
      )
    })
    parts['xl/worksheets/' + name + '.xml'] = strToU8(
      '<worksheet><sheetData>' + rows.join('') + '</sheetData></worksheet>',
    )
  }
  const file = {
    name: '多表验收.xlsx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(zipSync(parts)),
  }
  const time = performance.now()
  await page.locator('.bk input[type=file]').setInputFiles(file)
  await expectContent(page.locator('.bk-info'), /12 张工作表.*486 \/ 486 条公式/s)
  await click('Tab12')
  assert.equal(await page.locator('[data-cell="Tab12!B140"]').innerText(), '280')
  t.diagnostic(
    '12 sheets, 486 simple formulas, including switch to last sheet ' +
      Math.round(performance.now() - time) +
      'ms',
  )
})

test('two tabs share filings safely, replacement stages against confirmed Excel inputs and restores prior evidence', async (t) => {
  const { page, click } = await start(t, 'files/excel')
  await page.getByText('核对单家公司公告', { exact: true }).click()
  const second = await page.context().newPage()
  t.after(async () => {
    if (!second.isClosed()) await second.close()
  })
  second.setDefaultTimeout(5000)
  await second.goto(page.url())
  const other = (name) => second.getByRole('button', { name, exact: true }).first().click()
  const checkNotice = second.getByText('核对单家公司公告', { exact: true })
  await checkNotice.click()
  await second.getByPlaceholder('输入或选择公司').fill('跨页测试甲')
  await second.getByPlaceholder('2026Q3').fill('2026')
  await page.getByPlaceholder('输入或选择公司').fill('跨页测试甲')
  await page.getByPlaceholder('2026Q3').fill('2026')
  await page.getByLabel('资料类型').selectOption('交易所公告')
  async function ingest(value) {
    await page.getByLabel('粘贴原文').fill('二期产能利用率 ' + value + '%。')
    await click('导入并核对')
  }
  await ingest(91)
  await checkNotice.click()
  await checkNotice.click()
  await expectContent(second.locator('.rp-detail'), /跨页测试甲/)
  async function bind() {
    await second.getByLabel('绑定 Excel 底稿').setInputFiles(fixture())
  }
  await bind()
  await expectContent(second.locator('.bk-changes'), /91%/)
  await other('提交复核')
  await other('确认替换 1 项')
  await expectContent(second.locator('.model-review'), /已保存 · v1.1/)
  await other('返回模型')
  const remove = async () => {
    await page.locator('.rp-sources summary').first().click()
    await click('移除此来源')
    await click('确认移除并重算')
  }
  await remove()
  await expectContent(second.locator('.season-scroll'), /来源已变化/)
  await ingest(84)
  await checkNotice.click()
  await expectContent(second.locator('.rp-detail'), /跨页测试甲/)
  await bind()
  await expectContent(second.locator('.bk-changes'), /91%.*84%/)
  await other('提交复核')
  await second.getByRole('button', { name: '确认替换 1 项' }).waitFor()
  await remove()
  await expectContent(second.locator('.season-scroll'), /来源已变化/)
  assert.equal(await second.getByRole('button', { name: /确认替换/ }).count(), 0)
})

test('custom formula target and approval stay with the same example after the day changes', async (t) => {
  const { page, click } = await start(t, 'files/excel', 1440, true)
  await click('打开四表 Excel 示例')
  await page.locator('[data-cell="IS!C24"]').click()
  await click('设为重算目标')
  await page.locator('[data-cell="IS!C12"]').click()
  await page.getByLabel('修改选区').fill('91%')
  await click('预览修改')
  await click('提交复核')
  await click('确认替换 1 项')
  await expectContent(page.locator('.model-review'), /已保存 · v1.1/)
  await click('返回模型')
  await page.clock.fastForward(86400000)
  await page.reload()
  await click('打开四表 Excel 示例')
  await expectContent(page.locator('.bk-tools'), /v1.1/)
  await expectContent(page.locator('.bk-goal'), /IS!C24.*36.8%/s)
})

test('historical and ambiguous dates stay locked even in a sheet named 盈利预测', async (t) => {
  const { page, click } = await start(t, 'files/excel')
  const data = unzipSync(fixture().buffer)
  for (const name of Object.keys(data).filter((n) => n.endsWith('.xml'))) {
    const text = strFromU8(data[name])
      .replaceAll('IS!', '盈利预测!')
      .replace('name="IS"', 'name="盈利预测"')
      .replace('2025A', '2025年12月31日')
      .replace('2027E', '待定')
    data[name] = strToU8(text)
  }
  await page
    .locator('.bk input[type=file]')
    .setInputFiles({ ...fixture(), buffer: Buffer.from(zipSync(data)) })
  const cell = (ref) => page.locator('[data-cell="盈利预测!' + ref + '"]')
  await cell('B12').click()
  await cell('D12').click({ modifiers: ['Shift'] })
  await expectContent(page.locator('.bk-tools'), /已选 3 格 · 可调整 1 格/)
  await page.getByLabel('修改选区').fill('91%')
  await click('预览修改')
  assert.equal(await cell('B12').innerText(), '78%')
  assert.equal(await cell('C12').innerText(), '91%')
  assert.equal(await cell('D12').innerText(), '88%')
})

test('restoring a company keeps a filing imported without a code and invalidates its old binding after edits', async (t) => {
  const { page, click, ask } = await start(t)
  await click('研究标的')
  await click('删除标的 长鑫科技')
  await click('确认删除')
  await ask('打开 Excel')
  const check = page.getByText('核对单家公司公告', { exact: true })
  await check.click()
  await page.getByPlaceholder('输入或选择公司').fill('长鑫科技')
  await page.getByPlaceholder('2026Q3').fill('2026')
  await page.getByLabel('资料类型').selectOption('交易所公告')
  await page.getByLabel('粘贴原文').fill('二期产能利用率 91%。毛利率 36%。')
  await click('导入并核对')
  await page.getByLabel('绑定 Excel 底稿').setInputFiles(fixture())
  await expectContent(page.locator('.bk-changes'), /91%/)
  await click('研究标的')
  await page.getByRole('button', { name: /已删除 \(1\)/ }).click()
  await click('恢复标的 长鑫科技')
  await ask('打开 Excel')
  await check.click()
  assert.match(await page.locator('.filing-check').innerText(), /交易所公告.*91%/s)
  await page.getByLabel('资料类型').selectOption('底稿说明')
  await page.getByLabel('粘贴原文').fill('毛利率 40%。')
  await click('导入并核对')
  await expectContent(page.locator('.bk-alert'), /来源已变化/)
  await expectContent(page.locator('.rp-detail'), /2 份资料/)
  await click('预警记录')
  await expectContent(page.locator('.rp-box article'), /长鑫科技.*4 个百分点/)
})

test('same name and period with two saved codes requires an explicit choice before binding', async (t) => {
  const { page, click } = await start(t, 'files/excel')
  const { stage } = await import('../src/season/pool/report.ts')
  const { extract } = await import('../src/season/pool/extract.ts')
  let rows = []
  for (const [code, value] of [
    ['', 91],
    ['123456.SH', 84],
  ]) {
    const packet = extract('交易所公告', '样例.txt', [{ number: 1, text: '二期产能利用率 ' + value + '%。' }])
    rows = stage(rows, { name: '同名标的', code, period: '2026', demo: false }, [packet])
  }
  await page.evaluate((rows) => {
    const demo = { rows: [], threshold: 3, alerts: [] }
    localStorage.setItem('research.season.pool.v1', JSON.stringify({ demo, local: { ...demo, rows } }))
  }, rows)
  await page.reload()
  await page.getByText('核对单家公司公告', { exact: true }).click()
  await page.getByPlaceholder('输入或选择公司').fill('同名标的')
  await page.getByPlaceholder('2026Q3').fill('2026')
  await page.getByLabel('粘贴原文').fill('营业收入 10 亿元。')
  const choice = page.getByLabel('公告公司代码')
  await choice.waitFor()
  assert.ok(await page.getByRole('button', { name: '导入并核对' }).isDisabled())
  assert.equal(await page.getByLabel('绑定 Excel 底稿').count(), 0)
  await choice.selectOption('123456.SH')
  await expectContent(page.locator('.rp-detail'), /84%/)
  await choice.selectOption('')
  await expectContent(page.locator('.rp-detail'), /91%/)
  await click('导入并核对')
  await expectContent(page.locator('.rp-detail'), /2 份资料/)
  await choice.selectOption('123456.SH')
  await expectContent(page.locator('.rp-detail'), /1 份资料.*84%/s)
})
