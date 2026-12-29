import { Workbook, type Cell, type CellValue } from 'exceljs'
import { format } from 'ssf'
import { parse } from 'papaparse'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { checkArchive } from './office'

export type SheetCell = {
  text: string
  formula?: string
  raw?: string
  bold?: boolean
  right?: boolean
  center?: boolean
  fg?: string
  bg?: string
}
export type Sheet = {
  name: string
  hidden?: boolean
  rows: number
  cols: number
  widths: number[]
  data: Record<number, Record<number, SheetCell>>
}
function color(argb?: string) {
  if (argb && /^[a-f\d]{8}$/i.test(argb)) return '#' + argb.slice(-6)
}
function cellData(cell: Cell): SheetCell {
  let value: CellValue = cell.value
  let formula: string | undefined
  if (value && typeof value === 'object' && ('formula' in value || 'sharedFormula' in value)) {
    try {
      formula = cell.formula
    } catch {
      /* Some external references cannot be translated. */
    }
    formula ||= value.formula || ('sharedFormula' in value ? '共享公式 ' + value.sharedFormula : '')
    // ExcelJS drops falsy results from the public value object.
    value = cell.result
  }
  const numeric = typeof value === 'number' || value instanceof Date
  let text = value == null ? (formula ? '无缓存值' : '') : String(value)
  const raw = numeric ? (value instanceof Date ? value.toISOString() : text) : undefined
  if (numeric && cell.numFmt) {
    try {
      text = format(cell.numFmt, value)
    } catch {
      /* Display the saved value on unsupported custom formats. */
    }
  } else if (value && typeof value === 'object') {
    if ('richText' in value) text = value.richText.map((p) => p.text).join('')
    if ('error' in value) text = value.error
    if ('hyperlink' in value) text = value.text
  }
  const align = cell.alignment?.horizontal
  const bg = cell.fill?.type === 'pattern' ? color(cell.fill.fgColor?.argb) : undefined
  const fg = color(cell.font?.color?.argb)
  return {
    text,
    raw,
    formula,
    bg,
    fg: !bg && fg?.toLowerCase() === '#ffffff' ? undefined : fg,
    bold: cell.font?.bold,
    right: align === 'right' || (!align && numeric),
    center: align === 'center',
  }
}
async function excel(file: File) {
  const data = await file.arrayBuffer()
  checkArchive(data)
  let book = new Workbook()
  try {
    await book.xlsx.load(data)
  } catch {
    // Broken drawing anchors can prevent ExcelJS from opening valid cell data.
    // Retry on a transient copy without drawings. The source stays byte-identical.
    const entries = unzipSync(new Uint8Array(data), {
      filter: (f) => !/^xl\/(drawings|media|charts)\//.test(f.name),
    })
    for (const name in entries)
      if (/^xl\/worksheets\/sheet\d+\.xml$/.test(name)) {
        entries[name] = strToU8(strFromU8(entries[name]).replace(/<drawing\b[^>]*\/>/g, ''))
      }
    book = new Workbook()
    await book.xlsx.load(zipSync(entries, { level: 0 }).buffer as ArrayBuffer)
  }
  const result: Sheet[] = []
  for (const sheet of book.worksheets) {
    const cells: Sheet['data'] = {}
    sheet.eachRow((row, i) => {
      const line: Record<number, SheetCell> = {}
      row.eachCell((cell, j) => {
        if (cell.isMerged && cell.master.address !== cell.address) return
        line[j] = cellData(cell)
      })
      cells[i] = line
    })
    result.push({
      name: sheet.name,
      hidden: sheet.state !== 'visible',
      rows: Math.max(1, sheet.rowCount),
      cols: Math.max(1, sheet.columnCount),
      widths: (sheet.columns ?? []).map((c) => Math.max(70, Math.min(380, (c.width ?? 14) * 7.4 + 12))),
      data: cells,
    })
  }
  return result
}

async function delimited(file: File, ext: string) {
  const { data } = parse<string[]>(await file.text(), {
    delimiter: ext === 'csv' ? ',' : '\t',
    skipEmptyLines: false,
  })
  const sheet: Sheet = { name: ext.toUpperCase(), rows: data.length, cols: 1, widths: [], data: {} }
  data.forEach((line, i) => {
    sheet.cols = Math.max(sheet.cols, line.length)
    const cells: Record<number, SheetCell> = {}
    line.forEach((text, j) => {
      if (text) cells[j + 1] = { text, bold: i === 0 }
    })
    sheet.data[i + 1] = cells
  })
  return [sheet]
}

self.onmessage = async ({ data: { file, ext } }: MessageEvent<{ file: File; ext: string }>) => {
  try {
    const sheets = await (ext === 'xlsx' ? excel(file) : delimited(file, ext))
    self.postMessage(sheets)
  } catch {
    self.postMessage([])
  }
}
