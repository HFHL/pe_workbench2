import { officeText } from './officeText.ts'
import { strToU8, zipSync } from 'fflate'
import { valueOf, validateModel } from './core.ts'
import type { Project } from './types.ts'
const escapeText = (s: string) => officeText(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const pack = 'http://schemas.openxmlformats.org/package/2006/relationships'
const xml = (s: string) => strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + s)
const rels = (values: string[][]) =>
  xml(
    `<Relationships xmlns="${pack}">${values.map(([kind, target], i) => `<Relationship Id="rId${i + 1}" Type="${rel}/${kind}" Target="${target}"/>`).join('')}</Relationships>`,
  )
export function workbook(p: Project) {
  const m = p.model
  if (!m || !validateModel(m)) throw new Error('需要先设定模型假设')
  const rows: Array<Array<string | number>> = [
    [p.name + ' · 情景测算', '基准', '当前假设', '口径'],
    ['收入', m.revenue, m.revenue, '亿元'],
    ['毛利率', m.base, p.assumption, '百分点数，例 30 表示 30%'],
    ['费用率', m.costs, m.costs, '同上'],
    ['税率', m.tax, m.tax, '同上'],
    ['市盈率', m.pe, m.pe, '倍'],
    ['股本', m.shares, m.shares, '亿股'],
    ['每股估值', valueOf(m, m.base), valueOf(m, p.assumption), '元'],
    ['说明', '演示副本', '', '忽略非经营损益，以原模型为准'],
  ]
  const sheet = rows
    .map(
      (row, i) =>
        `<row r="${i + 1}" ht="28" customHeight="1">${row
          .map((v, j) => {
            const col = 'ABCD'[j]
            const style = i === 0 || i === 7 ? 1 : 0
            const formula = `<f>ROUND(${col}2*(${col}3-${col}4)/100*(1-${col}5/100)*${col}6/${col}7,2)</f>`
            const addr = `r="${col}${i + 1}" s="${style}"`
            return typeof v === 'number'
              ? `<c ${addr}>${i === 7 ? formula : ''}<v>${v}</v></c>`
              : `<c ${addr} t="inlineStr"><is><t>${escapeText(v)}</t></is></c>`
          })
          .join('')}</row>`,
    )
    .join('')
  return zipSync({
    '[Content_Types].xml': xml(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    ),
    '_rels/.rels': rels([['officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml': xml(
      `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="情景测算" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': rels([
      ['worksheet', 'worksheets/sheet1.xml'],
      ['styles', 'styles.xml'],
    ]),
    'xl/worksheets/sheet1.xml': xml(
      `<worksheet xmlns="${main}"><cols><col min="1" max="1" width="35" customWidth="1"/><col min="2" max="3" width="16" customWidth="1"/><col min="4" max="4" width="45" customWidth="1"/></cols><sheetData>${sheet}</sheetData></worksheet>`,
    ),
    'xl/styles.xml': xml(
      `<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="12"/><name val="Arial"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF302F2C"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf xfId="0" fontId="0" fillId="0" borderId="0" numFmtId="0"/><xf xfId="0" fontId="1" fillId="2" borderId="0" numFmtId="0" applyFill="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ),
  })
}
