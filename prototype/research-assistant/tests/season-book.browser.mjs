import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'

const xml = strToU8
const sheet = (rows) =>
  xml(
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
      rows +
      '</sheetData></worksheet>',
  )
function fixture() {
  return Buffer.from(
    zipSync({
      'xl/workbook.xml': xml(
        '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="IS" r:id="b"/><sheet name="DCF" r:id="a"/></sheets></workbook>',
      ),
      'xl/_rels/workbook.xml.rels': xml(
        '<Relationships><Relationship Id="a" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="b" Target="worksheets/sheet1.xml"/></Relationships>',
      ),
      'xl/sharedStrings.xml': xml('<sst><si><t>二期产能利用率</t></si></sst>'),
      'xl/styles.xml': xml(
        '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="9"/></cellXfs></styleSheet>',
      ),
      'xl/worksheets/sheet1.xml': sheet(
        '<row r="1"><c r="B1" t="inlineStr"><is><t>2025A</t></is></c><c r="C1" t="inlineStr"><is><t>2026E</t></is></c><c r="D1" t="inlineStr"><is><t>2027E</t></is></c></row><row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2" s="1"><v>0.78</v></c><c r="C2" s="1"><v>0.84</v></c><c r="D2" s="1"><v>0.88</v></c></row>',
      ),
      'xl/worksheets/sheet2.xml': sheet(
        '<row r="1"><c r="A1" t="inlineStr"><is><t>目标价</t></is></c><c r="B1"><f>ROUND(SUM(IS!C2:D2)*50,2)</f><v>1</v></c><c r="C1"><f>INDIRECT("B1")</f><v>88</v></c></row>',
      ),
      'xl/media/preserved.bin': xml('untouched'),
    }),
  )
}
test('real local xlsx input, selection, ask, draft, linked review, explicit mapping, approved export', async (t) => {
  const { outputFiles } = await build({
    stdin: {
      loader: 'tsx',
      resolveDir: process.cwd(),
      contents: `
    import React from 'react'
    import {createRoot} from 'react-dom/client'
    import {Workbook} from './src/season/book/Workbook'
    const root=createRoot(document.getElementById('app'))
    const notice={name:'甲公司',code:'X',period:'2026',demo:false,id:'n',sources:[],facts:[{label:'利用率',value:.92,unit:'%',source:{kind:'fact',label:'年报',location:'P3',excerpt:'92%'}}]}
    window.dirty=0
    window.show=(confirmed,options={})=>root.render(<Workbook notice={notice} onDirty={()=>window.dirty++} {...options} confirmed={confirmed} onReview={m=>window.review=m} onModel={m=>window.model=m}/>)
    show()
  `,
    },
    bundle: true,
    jsx: 'automatic',
    write: false,
    outdir: 'memory',
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(3500)
  await page.route('**/*', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<main id="app"></main>' }),
  )
  await page.goto('https://book.test/')
  for (const f of outputFiles)
    if (f.path.endsWith('.css')) await page.addStyleTag({ content: f.text })
    else await page.addScriptTag({ content: f.text })
  const file = fixture()
  await page.evaluate(() => {
    document.addEventListener(
      'change',
      (e) => {
        window.original = e.target.files[0]
      },
      { capture: true, once: true },
    )
  })
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'test.xlsx', mimeType: 'application/octet-stream', buffer: file })
  const cell = (ref) => page.locator('[data-cell="' + ref + '"]')
  const press = (name) => page.getByRole('button', { name, exact: true }).click()
  await cell('IS!B2').click()
  await cell('IS!D2').click({ modifiers: ['Shift'] })
  await press('询问选区')
  assert.match(await page.getByRole('status').innerText(), /78%.*84%.*88%/s)
  await page.getByLabel('修改选区').fill('把二期产能利用率上调至 91%，重算估值')
  await press('预览修改')
  assert.equal(await cell('IS!B2').innerText(), '78%')
  assert.equal(await cell('IS!C2').innerText(), '91%')
  await press('DCF')
  await cell('DCF!B1').click()
  assert.equal(await cell('DCF!B1').innerText(), '91')
  assert.match(await page.locator('body').innerText(), /IS!C2/)
  await cell('DCF!C1').click()
  assert.match(await page.locator('body').innerText(), /INDIRECT/)
  await press('IS')
  await cell('IS!C2').click()
  await press('映射公告')
  await press('确认映射')
  await press('提交复核')
  assert.equal(
    await page.evaluate(() =>
      ['id', 'code', 'period', 'demo'].every((k) => window.model[k] === window.review[k]),
    ),
    true,
  )
  assert.equal(await page.evaluate(() => window.review.baseVersion), 'v1.0')
  assert.deepEqual(await page.evaluate(() => Object.keys(window.review.initial)), ['IS!C2', 'IS!D2'])
  assert.equal(
    await page.evaluate(() => window.review.changes.find((c) => c.ref === 'IS!C2').sources[0].kind),
    'fact',
  )
  assert.equal(await page.evaluate(() => window.review.calculate(window.review.initial).target), 86)
  await page.evaluate(() =>
    window.show({ id: window.review.id, version: 'v1.1', inputs: { 'IS!C2': 0.92, 'IS!D2': 0.91 } }),
  )
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= 390), true)
  const download = page.waitForEvent('download')
  await press('下载工作副本')
  const result = unzipSync(
    await (await download).createReadStream().then(async (stream) => {
      const chunks = []
      for await (const chunk of stream) chunks.push(chunk)
      return Buffer.concat(chunks)
    }),
  )
  assert.match(strFromU8(result['xl/worksheets/sheet1.xml']), /<v>0.78<\/v>.*<v>0.92<\/v>.*<v>0.91<\/v>/)
  assert.match(strFromU8(result['xl/worksheets/sheet2.xml']), /ROUND.*<v>91.5<\/v>/)
  assert.doesNotMatch(strFromU8(result['xl/worksheets/sheet2.xml']), /<v>88<\/v>/)
  assert.equal(strFromU8(result['xl/media/preserved.bin']), 'untouched')
  const untouched = await page.locator('input[type=file]').evaluate(async () => {
    const bytes = await window.original.arrayBuffer()
    return Array.from(new Uint8Array(bytes))
  })
  assert.deepEqual(Buffer.from(untouched), file)
  await cell('IS!B2').dragTo(cell('IS!D2'))
  await press('询问选区')
  assert.match(await page.getByRole('status').innerText(), /78%.*92%.*91%/s)
  await page.getByLabel('定位单元格或选区').fill('C2')
  await page.getByLabel('定位单元格或选区').press('Enter')
  await page.getByLabel('修改选区').fill('改成93%')
  await press('预览修改')
  await press('提交复核')
  assert.equal(await page.evaluate(() => window.review.changes[0].before), 0.92)
  assert.equal(await page.evaluate(() => window.review.baseVersion), 'v1.1')
  await page.evaluate(() =>
    window.show(undefined, {
      notice: {
        name: '乙公司',
        code: 'Y',
        id: 'n2',
        period: '2026',
        demo: false,
        sources: [],
        facts: [
          {
            label: '二期产能利用率',
            value: 0.94,
            unit: '%',
            source: { kind: 'fact', label: '公告', location: 'P1', excerpt: '利用率94%' },
          },
        ],
      },
    }),
  )
  await page.getByText('同期间同单位', { exact: false }).waitFor()
  assert.equal(await cell('IS!C2').innerText(), '94%')
  assert.equal(await cell('IS!D2').innerText(), '88%')
  assert.equal(await page.evaluate(() => window.review.id === window.model.id), false)
  await press('撤回')
  assert.equal(await cell('IS!C2').innerText(), '84%')
  assert.equal(await page.getByRole('button', { name: '提交复核' }).isDisabled(), true)
  assert.equal(await page.evaluate(() => window.dirty), 4)
  await page.evaluate(() => window.show(undefined, { onFile: (f) => (window.chosen = f) }))
  await page.getByRole('button', { name: '选择 .xlsx' }).waitFor()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'controlled.xlsx', mimeType: 'application/octet-stream', buffer: file })
  assert.equal(await page.evaluate(() => window.chosen.name), 'controlled.xlsx')
  assert.equal(await cell('IS!C2').count(), 0)
  await page.evaluate(() => window.show(undefined, { file: window.chosen, notice: undefined }))
  await cell('IS!C2').waitFor()
  await page.evaluate(() =>
    window.show(undefined, { file: window.chosen, notice: undefined, inspect: { id: 1, ref: 'IS!C2' } }),
  )
  await page.locator('[data-cell="IS!C2"][aria-pressed="true"]').waitFor()
  await page.evaluate(() =>
    window.show(undefined, { file: window.chosen, notice: undefined, command: { id: 1, text: '改成 97%' } }),
  )
  await page.getByRole('status').waitFor()
  assert.equal(await cell('IS!C2').innerText(), '97%')
  await page.evaluate(() => window.show(undefined, { file: new File(['bad'], 'broken.xlsx') }))
  await page.getByRole('alert').waitFor()
  assert.equal(await cell('IS!C2').count(), 0)
})
