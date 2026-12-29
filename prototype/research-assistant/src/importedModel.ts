import type { Evidence, Project } from './types.ts'
import { quoteFor } from './market.ts'

export type ImportedModel = {
  name: string
  code: string
  method: string
  currency: string
  target?: number
  targetRef?: string
  period?: string
  actual?: string
  forecast?: string
  discount?: number
  navRef?: string
  cachedNav?: number
  sheets: string[]
}

export const latestWorkbook = (p?: Project) =>
  p?.docs
    .slice()
    .reverse()
    .find((d) => d.imported)
export const importedTicker = (p?: Project) => latestWorkbook(p)?.imported?.code
export const priceLabel = (m: ImportedModel) =>
  m.target === undefined ? '未提取' : m.target + ' ' + m.currency
const marketQuestion = /股价|现价|行情|实时|收盘|市价|最新价/
const cellReference = /\b[A-Z]{1,3}\$?\d{1,7}\b/i
export const asksWorkbook = (q: string) =>
  marketQuestion.test(q) ||
  cellReference.test(q) ||
  /估值|目标价|参考价|封面|模型|表格|预测期|折价|控股公司|分部|重算|缓存|折扣|SOTP|NAV|每股净资产|公式|工作表|工作簿|来源|依据/i.test(
    q,
  )

export function workbookAnswer(doc: Evidence, q: string) {
  const m = doc.imported!
  const cell = q.match(cellReference)?.[0].replace('$', '').toUpperCase()
  const at = (ref?: string) => !!cell && ref?.split('!').pop() === cell
  let answer = doc.text
  if (marketQuestion.test(q)) {
    const quote = quoteFor(m.name, m.code)
    answer =
      (quote
        ? '可在' + m.name + '的综合概览查看 ' + quote.date + ' 收盘快照和股价走势。当前未接入实时行情。'
        : '目前没有接入' + m.name + '的行情，无法提供股价或收盘价。') +
      (m.target != null ? '工作簿中的 ' + priceLabel(m) + ' 是封面目标价。' : '')
  } else if (m.navRef && (at(m.navRef) || (/NAV|每股净资产|缓存/i.test(q) && !cell)))
    answer =
      m.navRef +
      (m.cachedNav == null
        ? ' 没有缓存结果，无法从文件直接读出每股净资产估值。'
        : ' 的每股净资产估值缓存为 ' + m.cachedNav + ' 港元。') +
      '本次没有重新计算工作簿。'
  else if (cell && !at(m.targetRef)) {
    const row = doc.rows?.find((r) => r[2]?.split(' ← ')[0].endsWith('!' + cell))
    answer = row
      ? row[2] + ' 对应' + row[0] + '，值为 ' + row[1] + '。'
      : '这次导入没有提取 ' + cell + ' 的值，请查看原工作簿。'
  } else if (/折价|折扣|控股公司/.test(q) && m.discount != null)
    answer = '控股公司折价为 ' + m.discount + '%，计入核心业务、投资和净现金合计后的资产净值。' + doc.takeaway
  else if (cell || /公式|来源|重算|依据|怎么|封面|目标价|估值|SOTP|缓存/i.test(q))
    answer += ' ' + doc.takeaway
  return {
    title: m.name + ' · ' + m.method,
    answer,
    gap: '',
    used: [doc.ref!],
    rows: [{ name: m.name, ref: doc.ref!, excerpt: answer }],
  }
}
