import { accounts, entries } from './pool/actuals.ts'
import { strToU8, zipSync } from 'fflate'
import type { Inputs, Notice } from './api.ts'
import { refs, runDCF, salesBase, salesFactor } from './dcf.ts'
import { officeText } from '../officeText.ts'

const ns = 'http://schemas.openxmlformats.org/'
const rel = ns + 'officeDocument/2006/relationships'
const main = ns + 'spreadsheetml/2006/main'
const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'
const esc = (s: string) =>
  officeText(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const xml = (s: string) => strToU8('<?xml version="1.0" encoding="UTF-8"?>' + s)
function links(entries: string[][]) {
  return xml(
    '<Relationships xmlns="' +
      ns +
      'package/2006/relationships">' +
      entries
        .map(
          ([kind, path], i) =>
            '<Relationship Id="rId' + (i + 1) + '" Type="' + rel + '/' + kind + '" Target="' + path + '"/>',
        )
        .join('') +
      '</Relationships>',
  )
}
function writer(names: string[]) {
  const sheets = names.map(() => new Map<number, string[]>())
  function put(sheet: number, row: number, col: string, v: string | number, f = '', percent = false) {
    const rows = sheets[sheet],
      content = rows.get(row) ?? []
    const data =
      typeof v === 'number'
        ? (f ? '<f>' + esc(f) + '</f>' : '') + '<v>' + v + '</v>'
        : '<is><t>' + esc(v) + '</t></is>'
    content.push(
      '<c r="' +
        col +
        row +
        '"' +
        (percent ? ' s="1"' : '') +
        (typeof v === 'string' ? ' t="inlineStr"' : '') +
        '>' +
        data +
        '</c>',
    )
    rows.set(row, content)
  }
  return {
    put,
    save() {
      const files: Record<string, Uint8Array> = {
        '[Content_Types].xml': xml(
          '<Types xmlns="' +
            ns +
            'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
            [
              ['workbook', 'sheet.main'],
              ['styles', 'styles'],
              ...names.map((_, i) => ['worksheets/sheet' + (i + 1), 'worksheet']),
            ]
              .map(([p, t]) => '<Override PartName="/xl/' + p + '.xml" ContentType="' + type + t + '+xml"/>')
              .join('') +
            '</Types>',
        ),
        '_rels/.rels': links([['officeDocument', 'xl/workbook.xml']]),
        'xl/_rels/workbook.xml.rels': links([
          ...names.map((_, i) => ['worksheet', 'worksheets/sheet' + (i + 1) + '.xml']),
          ['styles', 'styles.xml'],
        ]),
        'xl/workbook.xml': xml(
          '<workbook xmlns="' +
            main +
            '" xmlns:r="' +
            rel +
            '"><sheets>' +
            names
              .map(
                (name, i) =>
                  '<sheet sheetId="' + (i + 1) + '" name="' + name + '" r:id="rId' + (i + 1) + '"/>',
              )
              .join('') +
            '</sheets><calcPr fullCalcOnLoad="1"/></workbook>',
        ),
        'xl/styles.xml': xml(
          '<styleSheet xmlns="' +
            main +
            '"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="2" xfId="0"/><xf numFmtId="10" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
        ),
      }
      sheets.forEach((rows, i) => {
        files['xl/worksheets/sheet' + (i + 1) + '.xml'] = xml(
          '<worksheet xmlns="' +
            main +
            '"><cols><col min="1" max="1" width="40" customWidth="1"/><col min="2" max="4" width="18" customWidth="1"/></cols><sheetData>' +
            [...rows]
              .sort(([a], [b]) => a - b)
              .map(([row, cells]) => '<row r="' + row + '">' + cells.sort().join('') + '</row>')
              .join('') +
            '</sheetData></worksheet>',
        )
      })
      return zipSync(files, { mtime: new Date(2000, 0, 1) })
    },
  }
}
export function actualsFile(n: Notice) {
  const names = Object.keys(accounts)
  const { put, save } = writer(names)
  names.forEach((sheet, i) => {
    put(i, 1, 'A', (n.demo ? '演示 · ' : '') + n.name + ' ' + n.code + ' · 披露摘录')
    put(i, 2, 'A', sheet + ' · 亿元或百分比')
    put(i, 2, 'B', n.period + 'A')
    put(i, 2, 'C', '原文位置')
    put(i, 2, 'D', '资料来源')
    put(i, 2, 'E', '引用摘录')
  })
  for (const f of entries(n)) {
    put(f.index, f.row, 'A', f.label)
    put(f.index, f.row, 'B', f.value, '', f.unit === '%')
    put(f.index, f.row, 'C', f.source.location)
    put(f.index, f.row, 'D', f.source.label)
    put(f.index, f.row, 'E', f.source.excerpt)
  }
  return save()
}
export function forecastFile(n: Notice, x: Inputs, version: string) {
  const names = ['IS', 'BS', 'CF', 'DCF']
  const { put, save } = writer(names)
  names.forEach((name, i) => {
    put(i, 1, 'A', n.name + ' · ' + version + ' · 演示简表（亿元）')
    put(i, 2, 'A', name)
    if (i !== 3) ['2025A', '2026E', '2027E'].forEach((v, j) => put(i, 2, 'BCD'[j], v))
  })
  const d = runDCF(x)
  put(0, 12, 'B', 0.78, '', true)
  put(0, 24, 'B', 0.319, '', true)
  put(0, 18, 'B', salesBase)
  put(0, 13, 'A', '出货量增速')
  put(0, 13, 'C', x[refs[4]], '', true)
  put(0, 14, 'A', '综合售价增速')
  put(0, 14, 'C', x[refs[5]], '', true)
  const [u, v, r, g] = refs.map((k) => x[k])
  d.statements.forEach((y, i) => {
    const c = i ? 'D' : 'C'
    function add(sheet: number, row: number, label: string, value: number, expr = '', pct = false) {
      if (!i) put(sheet, row, 'A', label)
      put(sheet, row, c, value, expr.replaceAll('@', c), pct)
    }
    add(0, 12, '二期产能利用率', i ? v : u, '', true)
    add(0, 18, '营业收入（亿元）', y.revenue, i ? 'C18*' + salesFactor : 'B18*(1+C13)*(1+C14)')
    add(0, 19, '营业成本', y.cost, '@18*(1-@24)')
    add(0, 24, '综合毛利率', y.margin, i ? '0.35+(@12-0.88)*0.8' : '0.342+(@12-0.84)*0.026/0.07', true)
    add(0, 25, '期间费用', y.expense)
    add(0, 26, '息税前利润', y.ebit, '@18-@19-@25')
    add(0, 27, '税后经营利润', y.earnings, '@26-MAX(0,@26*0.2)')
    add(1, 10, '现金', y.cash, (i ? 'C10' : '10') + '+CF!@42')
    add(1, 11, '固定资产净额', y.fixed, (i ? 'C11' : '40') + '+CF!@40-CF!@37')
    add(1, 12, '净营运资本', y.nwc, (i ? 'C12' : '20') + '+CF!@38')
    add(1, 14, '资产合计（净额列示）', y.assets, 'SUM(@10:@12)')
    add(1, 15, '有息负债', 36.8)
    add(1, 16, '权益', y.equity, (i ? 'C16' : '33.2') + '+IS!@27')
    add(1, 17, '配平差额', y.gap, '@14-@15-@16')
    add(2, 37, '折旧摊销', y.da)
    add(2, 38, '营运资本增加', y.wc)
    add(2, 39, '经营现金流', y.ocf, 'IS!@27+@37-@38')
    add(2, 40, '资本开支', y.capex)
    add(2, 42, '自由现金流', y.fcff, '@39-@40')
  })
  const bridge: [string, number, string?][] = [
    ['折现率 WACC', r],
    ['永续增长率', g],
    ['第一年现值', d.pv1, 'CF!C42/(1+C5)'],
    ['第二年现值', d.pv2, 'CF!D42/(1+C5)^2'],
    ['2028E 现金流', d.terminalFlow, 'IS!D27*1.27-2.51'],
    ['终值现值', d.terminal, 'C9/(C5-C6)/(1+C5)^2'],
    ['企业价值', d.ev, 'C7+C8+C10'],
    ['净债务', 26.8],
    ['少数股东权益', 6.8],
    ['股权价值', d.equityValue, 'C11-C12-C13'],
    ['股本（亿股）', 6],
    ['每股目标价（元）', d.target, 'C14/C15'],
  ]
  bridge.forEach(([label, value, formula], i) => {
    put(3, i + 5, 'A', label)
    put(3, i + 5, 'C', value, formula, i < 2)
  })
  return save()
}
export function exportDCF(n: Notice, x: Inputs, v: string) {
  downloadBook(forecastFile(n, x, v), n.name + '-演示估值-' + v + '.xlsx')
}
export function downloadBook(data: Uint8Array, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([new Uint8Array(data)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  )
  a.download = name.replace(/[/\\:*?"<>|]/g, '-')
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
