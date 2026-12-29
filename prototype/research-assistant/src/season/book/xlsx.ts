import { unzipSync, zipSync, strToU8 } from 'fflate'
import { evaluateBook, point, rectangle } from './formula.ts'
import type { RawCell } from './formula.ts'
import { period } from './edits.ts'
import type { Case, Inputs, Change, Notice, Result } from '../api.ts'

function nodes(root: Document | Element, name: string) {
  return Array.from(root.getElementsByTagNameNS('*', name))
}
function xml(data: Uint8Array) {
  if (!data) throw new Error('工作簿结构不完整')
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(data), 'application/xml')
  if (doc.querySelector('parsererror') || doc.doctype) throw new Error('工作簿 XML 无法识别')
  return doc
}
function richText(node: Element) {
  return nodes(node, 't')
    .map((n) => n.textContent)
    .join('')
}

export type Cell = RawCell & {
  label: string
  period?: string
  percent: boolean
  lock?: string
}
type Sheet = { name: string; path: string; rows: number[]; columns: number[] }

export async function readBook(file: File) {
  if (!/\.xlsx$/i.test(file.name) || file.size > 10 * 1024 * 1024)
    throw new Error('请选择 10 MB 以内的 .xlsx 工作簿')
  const bytes = await file.arrayBuffer()
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  const id = 'xlsx:' + Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
  let total = 0
  const parts = unzipSync(new Uint8Array(bytes), {
    filter(entry) {
      total += entry.originalSize
      if (total > 80 * 1024 * 1024) throw new Error('解压后超过 80 MB，请拆分工作簿')
      if (/vbaProject\.bin$/i.test(entry.name)) throw new Error('不支持含宏的工作簿')
      return true
    },
  })
  const book = xml(parts['xl/workbook.xml'])
  const paths = new Map(
    nodes(xml(parts['xl/_rels/workbook.xml.rels']), 'Relationship').map((r) => [
      r.getAttribute('Id'),
      r.getAttribute('Target'),
    ]),
  )
  const strings = parts['xl/sharedStrings.xml']
    ? nodes(xml(parts['xl/sharedStrings.xml']), 'si').map(richText)
    : []
  const styles = parts['xl/styles.xml'] ? xml(parts['xl/styles.xml']) : null
  const formats = new Map(
    styles
      ? nodes(styles, 'numFmt').map((n) => [n.getAttribute('numFmtId'), n.getAttribute('formatCode')])
      : [],
  )
  const xf = styles && nodes(styles, 'cellXfs')[0]
  const styleInfo = xf
    ? nodes(xf, 'xf').map((s) => {
        const n = s.getAttribute('numFmtId')
        const code = formats.get(n) ?? ''
        return {
          percent: n === '9' || n === '10' || code.includes('%'),
          date: (Number(n) >= 14 && Number(n) <= 22) || /[yd]/i.test(code.replace(/"[^"]*"|\[[^\]]+\]/g, '')),
        }
      })
    : []
  const cells = new Map<string, Cell>(),
    sheets: Sheet[] = [],
    initial: Inputs = {}
  for (const sheet of nodes(book, 'sheet')) {
    const name = sheet.getAttribute('name')
    const rel = Array.from(sheet.attributes).find((a) => a.localName === 'id')?.value
    const target = paths.get(rel ?? '')
    if (!name || !target) throw new Error('无法识别工作表关系')
    const path = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '')
    const doc = xml(parts[path])
    const rows = new Set<number>(),
      columns = new Set<number>()
    const headers = new Map<number, string>()
    const merged = new Map<string, number>()
    for (const merge of nodes(doc, 'mergeCell')) {
      const [start, end] = merge.getAttribute('ref')?.split(':') ?? []
      if (start && end) merged.set(start, point(end).column)
    }
    const protectedSheet = nodes(doc, 'sheetProtection').some((n) =>
      /^(1|true)$/.test(n.getAttribute('sheet') ?? ''),
    )
    const arrays = new Set<string>()
    for (const formula of nodes(doc, 'f')) {
      if (!['array', 'dataTable'].includes(formula.getAttribute('t') ?? '')) continue
      const span = formula.getAttribute('ref')
      if (span) for (const addr of rectangle(...(span.split(':') as [string, string]))) arrays.add(addr)
    }
    for (const row of nodes(doc, 'row')) {
      let label = '',
        rowPeriod = ''
      for (const node of nodes(row, 'c')) {
        const addr = node.getAttribute('r')
        if (!addr) throw new Error('缺少单元格坐标')
        const { row: r, column: c } = point(addr)
        const ref = name + '!' + addr
        const type = node.getAttribute('t') ?? 'n'
        const f = nodes(node, 'f')[0]
        const raw = nodes(node, 'v')[0]?.textContent ?? ''
        const number = type === 'n' && raw.trim() !== '' && Number.isFinite(Number(raw))
        const value = number
          ? Number(raw)
          : type === 's'
            ? strings[Number(raw)]
            : type === 'inlineStr'
              ? richText(node)
              : raw
        if (!f && (value === undefined || value === '')) continue
        const style = styleInfo[Number(node.getAttribute('s'))]
        const formula = f?.textContent ?? (arrays.has(addr) ? '' : undefined)
        const header =
          formula === undefined &&
          (typeof value === 'string' || ((r <= 10 || c === 1) && /^20\d{2}$/.test(raw))) &&
          period(String(value))
        if (header) {
          for (let col = c; col <= (merged.get(addr) ?? c); col++) headers.set(col, String(value))
          if (c === 1) rowPeriod = String(value)
        }
        const colPeriod = headers.get(c)
        const periods = [rowPeriod, colPeriod].map((h) => period(h ?? ''))
        if (period(name) === 'actual' || style?.date) periods.push('actual')
        if (style?.date && ('' + value).length) headers.set(c, '实际期')
        const lock =
          f || arrays.has(addr)
            ? '公式'
            : protectedSheet
              ? '受保护工作表'
              : !number
                ? '文本或空值'
                : header || style?.date
                  ? '期间'
                  : periods.includes('actual')
                    ? '实际期'
                    : periods.includes('estimate')
                      ? undefined
                      : '期间未识别'
        if (!lock || lock === '期间未识别') initial[ref] = Number(value)
        if (!label && typeof value === 'string' && !f) label = value.trim()
        cells.set(ref, {
          value,
          formula,
          label: label || addr,
          period: rowPeriod || colPeriod,
          percent: !!style?.percent,
          lock,
          invalid:
            arrays.has(addr) || (f && !formula) ? '暂不支持数组、数据表或共享公式从属单元格' : undefined,
        })
        if (cells.size > 200000) throw new Error('工作簿超过 20 万个非空单元格，请拆分后重试')
        rows.add(r)
        columns.add(c)
      }
    }
    sheets.push({
      name,
      path,
      rows: [...rows].sort((a, b) => a - b),
      columns: [...columns].sort((a, b) => a - b),
    })
  }
  if (!sheets.length || !cells.size) throw new Error('未找到有数据的工作表')
  const engine = evaluateBook(cells)
  const original = engine.run(initial)
  const valid = [...engine.reads.keys()].filter((ref) => original.values.has(ref))
  const goal =
    valid.find((ref) => /目标价|每股估值|target price/i.test(cells.get(ref)!.label)) ??
    (valid.length === 1 ? valid[0] : '')
  return { id, title: file.name, sheets, cells, engine, initial, original, goal, parts }
}

export type Book = Awaited<ReturnType<typeof readBook>>

export function modelId(book: Book, notice?: Notice) {
  return (
    book.id +
    (notice
      ? '/' +
        JSON.stringify([
          notice.name,
          notice.code,
          notice.period,
          notice.demo,
          ...(notice.demo ? [notice.id] : []),
        ])
      : '')
  )
}

// Only explicit balance differences are checks. Never infer a successful tie-out
// from a file that lacks this line or from a non-numeric cached formula.
export function verifyBook(book: Book, run: Book['original'], inputs: Inputs) {
  if (
    String(book.cells.get('DCF!A1')?.value).endsWith('演示简表（亿元）') &&
    book.cells.get('DCF!C9')?.label === '2028E 现金流'
  ) {
    if (!((run.values.get('DCF!C9') ?? 0) > 0))
      return { ref: 'DCF!C9', error: '终值期现金流必须为正，请核对预测假设' }
    if (inputs['IS!C13'] <= -1 || inputs['IS!C14'] <= -1) return { error: '出货量与售价增速应大于 −100%' }
  }
  let balance: number | undefined
  const rates = new Map<string, number>()
  const growth = new Map<string, number>()
  for (const [ref, cell] of book.cells) {
    if (cell.formula !== undefined && /^(三表|资产负债表)?配平差额(?:[（(].+?[）)])?$/.test(cell.label)) {
      const gap = run.values.get(ref)
      if (gap === undefined) return { ref, error: '配平差额无法重算' }
      if (Math.abs(gap) > 1e-8)
        return { ref, error: '配平差额 ' + Number(gap.toPrecision(7)) + '，请核对输入' }
      balance = 0
    }
    const n = inputs[ref]
    if (n == null || !cell.percent) continue
    if (/利用率|占比|良率/.test(cell.label) && (n < 0 || n > 1)) return { ref, error: '比例应在 0–100% 之间' }
    const col = ref.replace(/\d+$/, '')
    if (/^(折现率( WACC)?|WACC)$/i.test(cell.label)) rates.set(col, n)
    if (/^永续增长率( g)?$/i.test(cell.label)) growth.set(col, n)
  }
  for (const [col, r] of rates) {
    const g = growth.get(col)
    if (g !== undefined && (g >= r || g <= -1 || r <= 0 || r >= 1))
      return { error: '请核对 ' + col + ' 的估值参数，WACC 应大于永续增长率且在 0–100% 之间' }
  }
  return { balance }
}

export function makeCase(book: Book, goal: string, changes: Change[], notice?: Notice): Case {
  const { title, initial, cells, engine, original } = book
  const id = modelId(book, notice)
  const target = cells.get(goal)
  function calculate(inputs: Inputs): Result {
    const safe: Inputs = {}
    for (const ref of Object.keys(initial)) safe[ref] = inputs[ref] ?? initial[ref]
    const run = engine.run(safe)
    const checked = verifyBook(book, run, safe)
    if (checked.error)
      return { valid: false, error: [checked.ref, checked.error].filter(Boolean).join(' · '), outputs: [] }
    const result = run.values.get(goal)
    const broken = [...run.errors.keys()].find((ref) => original.values.has(ref))
    if (!target?.formula || result === undefined || broken) {
      const ref = broken || goal
      return {
        valid: false,
        outputs: [],
        error: ref ? ref + ' · ' + (run.errors.get(ref) ?? '请选择可重算的公式') : '先选一个可重算的目标公式',
      }
    }
    return {
      valid: true,
      balance: checked.balance,
      target: result,
      outputs: [{ ref: goal, value: result, label: target.label, unit: target.percent ? '%' : undefined }],
    }
  }
  return {
    id,
    title,
    initial,
    changes,
    calculate,
    goal,
    noticeId: notice?.id,
    name: notice?.name ?? title,
    code: notice?.code ?? '',
    period: notice?.period ?? '本机工作簿',
    currency: target?.percent
      ? '%'
      : target && /(目标价|每股估值).*[（(]元[）)]/.test(target.label)
        ? '元'
        : '',
    demo: !!notice?.demo,
  }
}

export function exportCopy(book: Book, inputs: Inputs) {
  const parts = { ...book.parts }
  const safe: Inputs = {}
  for (const ref of Object.keys(book.initial)) {
    const value = inputs[ref] ?? book.initial[ref]
    if (!Number.isFinite(value)) throw new Error(ref + ' 不是有效输入')
    safe[ref] = value
  }
  const run = book.engine.run(safe)
  for (const { name, path } of book.sheets) {
    const doc = xml(parts[path])
    for (const node of nodes(doc, 'c')) {
      const ref = name + '!' + node.getAttribute('r')
      const cell = book.cells.get(ref)
      if (!cell) continue
      const isFormula = cell.formula !== undefined
      if (!isFormula && safe[ref] === book.initial[ref] && !cell.invalid) continue
      const value = isFormula ? run.values.get(ref) : safe[ref]
      const v = nodes(node, 'v')[0]
      if (value === undefined) {
        v?.remove()
        continue
      }
      node.removeAttribute('t')
      const dest = v ?? node.appendChild(doc.createElementNS(node.namespaceURI, 'v'))
      dest.textContent = String(value)
    }
    parts[path] = strToU8(new XMLSerializer().serializeToString(doc))
  }
  return zipSync(parts)
}
