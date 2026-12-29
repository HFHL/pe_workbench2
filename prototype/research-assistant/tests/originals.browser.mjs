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

async function start(t, hash = 'dashboard', width = 1440) {
  const page = await browser.newPage({ viewport: { width, height: 920 }, reducedMotion: 'reduce' })
  const errors = []
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== new URL(base).origin) {
      errors.push('unexpected request to ' + url.origin)
      return route.abort()
    }
    return route.continue()
  })
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(11000)
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  await page.goto(new URL('#' + hash, base).href)
  await page.waitForSelector('.work-page')
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  return { page, click }
}

const company = 'company/长鑫科技/sources'
const pick = (page, name, buffer) =>
  page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name, mimeType: 'application/octet-stream', buffer })
const open = (page, name) => page.locator('.work-content .list-row').filter({ hasText: name }).first().click()
async function visit(page, hash) {
  await page.goto(new URL('#' + hash, base).href)
  await page.reload()
  await page.locator('.work-page').waitFor()
}

test('原文件跨资料库与公司留存，下载字节一致，丢失后拒绝同名异版', async (t) => {
  const { page, click } = await start(t, 'files')
  const name = '长鑫科技记录.txt'
  const body = Buffer.from('长鑫科技\n' + '段落\n'.repeat(7400) + '末尾凭证893')
  await pick(page, name, body)
  await page.locator('.modal-attach').waitFor({ state: 'hidden' })
  await click('资料库')
  await open(page, name)
  assert.match(await page.locator('.original-viewport pre').innerText(), /末尾凭证893/)
  const downloaded = page.waitForEvent('download')
  await click('下载原件')
  const { readFile } = await import('node:fs/promises')
  assert.deepEqual(await readFile(await (await downloaded).path()), body)
  await visit(page, company)
  await open(page, name)
  assert.match(await page.locator('.original-viewport pre').innerText(), /末尾凭证893/)
  await page.evaluate(
    () =>
      new Promise((ok, fail) => {
        const req = indexedDB.deleteDatabase('research-originals-v1')
        req.onsuccess = () => ok(true)
        req.onerror = fail
      }),
  )
  await visit(page, 'files')
  await open(page, name)
  const restore = page.locator('.work-source input[type=file]')
  await restore.setInputFiles({
    name,
    mimeType: 'text/plain',
    buffer: Buffer.concat([body, Buffer.from('改动')]),
  })
  await page.getByText(/与原文件不一致/).waitFor()
  await restore.setInputFiles({ name, mimeType: 'text/plain', buffer: body })
  assert.match(await page.locator('.original-viewport pre').innerText(), /末尾凭证893/)
})

async function importFromCompany(page, name, buffer) {
  await page.getByRole('button', { name: '补充资料', exact: true }).click()
  await page
    .locator('.intake input[type=file]')
    .setInputFiles({ name, mimeType: 'application/octet-stream', buffer })
  await page.getByRole('button', { name: '只存资料', exact: true }).click()
  await page.locator('.modal-attach').waitFor({ state: 'hidden' })
  await visit(page, company)
  await open(page, name)
}
test('PDF 原件可跨过索引页数翻到末页、检索和选择文本', async (t) => {
  const { page, click } = await start(t, company)
  const blank = await browser.newPage()
  await blank.setContent(
    Array.from(
      { length: 15 },
      (_, i) =>
        '<section style="break-before:page">' +
        (i === 14 ? 'Appendix marker' : 'Evidence ' + (i + 1)) +
        '</section>',
    ).join(''),
  )
  const pdf = await blank.pdf()
  await blank.close()
  await importFromCompany(page, '年报.pdf', pdf)
  const number = page.getByLabel('跳转页码')
  await number.fill('15')
  await number.press('Enter')
  const end = page.locator('.pdfViewer .page[data-page-number="15"]')
  await end.locator('canvas').waitFor()
  await end.getByText('Appendix marker').waitFor()
  await page.getByLabel('搜索 PDF').fill('Appendix')
  await page.locator('.pdf-find').getByText('1 / 1').waitFor()
  await click('上一页')
  assert.equal(await number.inputValue(), '14')
  await click('摘录与引用')
  assert.doesNotMatch(await page.locator('.reference-content .raw-source').innerText(), /Appendix/)
})
test('Excel 可切换全部原表、定位百行以外的公式、引用保存值', async (t) => {
  const { page, click } = await start(t, company)
  const { default: Excel } = await import('exceljs')
  const book = new Excel.Workbook()
  book.addWorksheet('封面').getCell('A1').value = '内部测算'
  const second = book.addWorksheet('预测原表')
  second.getCell('A1').value = '核对首格'
  second.getCell('A2').value = { formula: 'IF(1=1,"","x")', result: '' }
  second.getCell('A3').value = { formula: '"00123"', result: '00123' }
  second.getCell('A3').numFmt = '@'
  second.getCell('A4').value = { formula: '1-1', result: 0 }
  second.getCell('A4').numFmt = '0;-0;;@'
  second.getCell('AC350').value = { formula: 'SUM(1,3)', result: 8 }
  second.getCell('AC350').numFmt = '0.00'
  second.getCell('AC349').value = { formula: '1-1', result: 0 }
  second.getCell('AC348').value = { formula: '1=2', result: false }
  second.getCell('AC347').value = { formula: '1+1' }
  await importFromCompany(page, '年度测算.xlsx', Buffer.from(await book.xlsx.writeBuffer()))
  await click('预测原表')
  const address = page.getByLabel('跳转单元格')
  // The native grid paints on canvas. Jump to each cell and check the same
  // saved value the viewer passes to its renderer and to the reading context.
  await page.locator('.xlsx-surface canvas').first().waitFor()
  await address.fill('A1')
  await address.press('Enter')
  const cited = page.locator('.agent-context').filter({ hasText: '预测原表!A1' })
  await cited.waitFor()
  for (let i = 0; i < 2; i++) {
    await page.locator('.xlsx-surface').click({ position: { x: 67, y: 35 } })
    await cited.waitFor()
  }
  for (const [ref, expected] of [
    ['A2', ''],
    ['A3', '00123'],
    ['A4', ''],
  ]) {
    await address.fill(ref)
    await address.press('Enter')
    const result = page.locator('[data-cell="' + ref + '"]')
    await result.waitFor({ state: 'attached' })
    assert.equal(await result.innerText(), expected, ref)
  }
  for (const [ref, expected] of [
    ['AC347', '无缓存值'],
    ['AC348', 'false'],
    ['AC349', '0'],
    ['AC350', '8.00'],
  ]) {
    await address.fill(ref)
    await address.press('Enter')
    const value = page.locator('[data-cell="' + ref + '"]')
    await value.filter({ hasText: expected }).waitFor()
    assert.equal(await value.innerText(), expected)
  }
  await page.locator('[data-cell="AC350"]').click()
  assert.equal(await page.getByLabel('单元格内容').inputValue(), '=SUM(1,3)')
  assert.match(await page.locator('.agent-context').innerText(), /预测原表!AC350/)
  assert.equal(await page.locator('.sheet-tabs button').count(), 2)
  await click('全屏阅读')
  await click('退出全屏')
  assert.equal(await address.inputValue(), 'AC350')
})
test('Word 从原件展示表格与末尾段落，CSV 支持引号和换行', async (t) => {
  const { page, click } = await start(t, company)
  const { Document, Packer, Paragraph, Table, TableRow, TableCell } = await import('docx')
  const file = new Document({
    sections: [
      {
        children: [
          new Paragraph('完整文字'.repeat(5100)),
          new Table({
            rows: [new TableRow({ children: [new TableCell({ children: [new Paragraph('表格验证771')] })] })],
          }),
          new Paragraph('末尾凭证886'),
        ],
      },
    ],
  })
  await importFromCompany(page, '工作纪要.docx', await Packer.toBuffer(file))
  const word = page.frameLocator('.viewer-word')
  await word.locator('table').getByText('表格验证771').waitFor()
  await word.getByText('末尾凭证886').waitFor()
  await click('关闭原文')
  await importFromCompany(page, '底表.csv', Buffer.from('名称,备注\n"一,二","原行\n二行"'))
  assert.equal(await page.locator('[data-cell=A2]').textContent(), '一,二')
  assert.equal(await page.locator('[data-cell=B2]').textContent(), '原行\n二行')
})
test('公司公告核对的原件可在引用、资料库与公司之间复用', async (t) => {
  const { page, click } = await start(t, 'files/excel')
  await page.locator('.filing-check > summary').click()
  const name = '公司公告.txt'
  await page.getByLabel('选择本地资料').setInputFiles({
    name,
    mimeType: 'text/plain',
    buffer: Buffer.from('营业收入 9 亿元。\n' + '核对文字\n'.repeat(4600) + '附表签署624'),
  })
  await click('导入并核对')
  await page.locator('.rp-detail details summary').last().click()
  await click('查看原件')
  assert.match(await page.locator('.original-viewport pre').innerText(), /附表签署624/)
  for (const location of ['files', company]) {
    await visit(page, location)
    await open(page, name)
    assert.match(await page.locator('.original-viewport pre').innerText(), /附表签署624/)
  }
})

test('同名资料按内容区分，取消添加不保留原件', async (t) => {
  const { page, click } = await start(t, company, 1280)
  const name = '同名记录.txt'
  const bytes = '记录'.repeat(9500)
  const originals = () =>
    page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open('research-originals-v1')
          req.onsuccess = () => {
            const db = req.result
            const count = db.transaction('files').objectStore('files').count()
            count.onsuccess = () => {
              db.close()
              resolve(count.result)
            }
            count.onerror = reject
          }
        }),
    )
  for (const suffix of ['原始', '修订']) {
    await importFromCompany(page, name, Buffer.from(bytes + suffix))
    await click('关闭原文')
  }
  assert.equal(await originals(), 2)
  await click('补充资料')
  await page
    .locator('.intake input[type=file]')
    .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(bytes + '未确认') })
  await page.locator('.intake .samples').waitFor()
  await page.locator('.modal-attach').getByLabel('关闭').click()
  assert.equal(await originals(), 2)
  const rows = page.locator('.company-view .list-row').filter({ hasText: name })
  assert.equal(await rows.count(), 2)
  const tails = []
  for (let i = 0; i < 2; i++) {
    await rows.nth(i).click()
    tails.push((await page.locator('.original-viewport pre').innerText()).slice(-2))
    await click('关闭原文')
  }
  assert.deepEqual(tails.sort(), ['修订', '原始'].sort())
})

test('同一原件按公司共享，重置清除公告记录后可重新导入', async (t) => {
  const { page, click } = await start(t, 'files/excel')
  const name = '行业共用资料.txt'
  const check = async () => {
    await page
      .getByLabel('选择本地资料')
      .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from('行业资料，营业收入 9 亿元。') })
    await click('导入并核对')
    await page.locator('.rp-detail details summary').last().waitFor()
  }
  await page.locator('.filing-check > summary').click()
  await check()
  await page.getByPlaceholder('输入或选择公司').fill('对照科技')
  await check()
  await click('资料库')
  const rows = page.locator('.source-row').filter({ hasText: name })
  await rows.first().waitFor()
  assert.equal(await rows.count(), 2)
  await click('原型说明')
  await click('重置演示')
  await page.locator('.modal-confirm').getByRole('button', { name: '重置演示' }).click()
  await page.locator('.modal-confirm').waitFor({ state: 'hidden' })
  await visit(page, 'files/excel')
  await page.locator('.filing-check > summary').click()
  assert.equal(await page.locator('.rp-detail').count(), 0)
  await check()
  await click('资料库')
  await open(page, name)
  assert.match(await page.locator('.original-viewport pre').innerText(), /营业收入 9 亿元/)
})

test('Excel 跨工作表显示隐藏区域中的原生图表，保留原文件及估值模型入口', async (t) => {
  const { page, click } = await start(t, company)
  const { chartWorkbook } = await import('./fixtures/chartWorkbook.mjs')
  const file = await chartWorkbook()
  const name = '逐季对照.xlsx'
  await importFromCompany(page, name, file)
  async function viewChart() {
    await page.locator('.sheet-tabs button').first().waitFor()
    assert.equal(await page.locator('.excel-tools select, .chart-jump, [aria-label="定位图表"]').count(), 0)
    assert.doesNotMatch(await page.locator('.excel-tools').innerText(), /定位图表|图表\s*[(（]/)
    await click('数据')
    const surface = page.locator('.xlsx-surface')
    const zoom = page.locator('.sheet-zoom [title="恢复工作表缩放"]')
    assert.equal(await zoom.innerText(), '100%')
    assert.equal(
      await surface.evaluate((el) =>
        [...el.querySelectorAll('div')].some((n) => n.scrollTop || n.scrollLeft),
      ),
      false,
    )
    // Use the normal workbook controls to view the chart at its original location.
    if (page.viewportSize().width < 500) {
      for (let i = 0; i < 5; i++) await click('缩小工作表')
    }
    const address = page.getByLabel('跳转单元格')
    await address.fill('W56')
    await address.press('Enter')
    const svg = page.locator('.xlsx-surface svg[data-xlsx-chart-renderer="office-charts"]')
    await svg.filter({ hasText: '98.1' }).waitFor()
    const text = await svg.textContent()
    for (const v of ['47.2', '98.1', '32.3']) assert(text.includes(v))
    assert.equal(await page.locator('.sheet-tabs [aria-pressed=true]').innerText(), '数据')
    await page.waitForFunction(() => {
      const r = document.querySelector('.xlsx-surface svg[data-xlsx-chart-renderer]')?.getBoundingClientRect()
      const v = document.querySelector('.xlsx-surface')?.getBoundingClientRect()
      return (
        r &&
        v &&
        r.width > 200 &&
        r.height > 100 &&
        r.x >= v.x &&
        r.right <= v.right + 1 &&
        r.y >= v.y &&
        r.bottom <= v.bottom + 1
      )
    })
  }
  await viewChart()
  const download = page.waitForEvent('download')
  await click('下载原件')
  const { readFile } = await import('node:fs/promises')
  assert.deepEqual(await readFile(await (await download).path()), file)
  await visit(page, 'files')
  await open(page, name)
  await viewChart()
  await visit(page, 'company/长鑫科技/valuation')
  await page.setViewportSize({ width: 390, height: 844 })
  await viewChart()
  assert.equal(await page.locator('.company-view .segmented,.capital-impact,.snapshot-view').count(), 0)
  assert.doesNotMatch(
    await page.locator('.company-view').innerText(),
    /进入情景测算|用原工作簿调模|按公告股本测算/,
  )
})

test('Excel 图表两端偏移相等且终点列可见时仍按原宽显示', async (t) => {
  const { page, click } = await start(t, company)
  const { chartWorkbook } = await import('./fixtures/chartWorkbook.mjs')
  await importFromCompany(page, '跨列.xlsx', await chartWorkbook({ visibleEnd: true }))
  await click('数据')
  const address = page.getByLabel('跳转单元格')
  await address.fill('W56')
  await address.press('Enter')
  const chart = page.locator('.xlsx-surface [data-xlsx-chart-id]').first()
  await chart.waitFor({ state: 'attached' })
  assert.ok((await chart.boundingBox()).width > 400)
  await chart.getByText('98.1', { exact: true }).first().waitFor()
})
