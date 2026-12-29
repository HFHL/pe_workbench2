import { adjustment, allotment, presentValue, profit, multiple, discount } from './cxmtImpact.ts'
import { models, snapshotDate, type Snapshot } from './companyModels.ts'
import { revise } from './core.ts'
import type { Project } from './types.ts'

export type Assumptions = { change: number; profitChange: number; peChange: number }
export const baseline: Assumptions = { change: 0, profitChange: 0, peChange: 0 }
export function calculate(m: Snapshot, { change, profitChange, peChange }: Assumptions) {
  const earnings = profit * (1 + profitChange / 100)
  const peRatio = multiple + peChange / 10
  const changed = !!(change || peChange || profitChange)
  const pe = m === models.cxmt
  const driver = pe ? '折现率' : '股权价值'
  const assumption = pe
    ? (discount * 100 + change / 10).toFixed(3) + '%'
    : (change > 0 ? '+' : '') + change + '%'
  const result = pe
    ? String(Math.round(presentValue(earnings, peRatio, discount + change / 1000)))
    : ((124760.428203397 * (1 + change / 100)) / 13272.9096278808).toFixed(2)
  const line =
    (pe
      ? '按公告股本，2030 年归母净利取 ' +
        earnings.toFixed(2) +
        ' 亿元，市盈率取 ' +
        peRatio.toFixed(4) +
        ' 倍，折现率取 '
      : '股数不变，股权价值相对基准变动 ') +
    assumption +
    '，情景估值为 ' +
    result +
    ' ' +
    m.unit +
    '。'

  return { earnings, peRatio, changed, pe, driver, assumption, result, line }
}

export function writeSnapshot(p: Project, m: Snapshot, values: Assumptions) {
  const { pe, changed, line } = calculate(m, values)
  const references = p.docs.flatMap((doc, i) =>
    (
      pe
        ? [allotment.ref, adjustment.ref, 'cxmt-snapshot-1'].includes(doc.ref)
        : doc.snapshot && doc.name === m.valuation.name
    )
      ? [i]
      : [],
  )
  const sources = [...new Set([...p.draft.sources, ...references])]
  const scenario =
    snapshotDate +
    (pe ? ' 模型按公告股本测算，' : ' 模型快照 · ') +
    m.method +
    '基准为 ' +
    m.after +
    ' ' +
    m.unit +
    '。' +
    (changed ? line : pe ? adjustment.text : '')
  return revise(p, { scenario, sources })
}

// Spoken adjustments share the slider's units and bounds. A point is 1% for the
// discount rate, a multiple is one turn of P/E and profit changes are relative.
export function adjustSnapshot(text: string, previous: Assumptions): Assumptions | undefined {
  if (/恢复基准|还原假设|重置测算/.test(text)) return baseline
  if (text.match(/折现率|市盈率|PE|归母净利|净利润|利润预测/gi)?.length !== 1) return
  const key = /折现率/.test(text)
    ? 'change'
    : /市盈率|PE/i.test(text)
      ? 'peChange'
      : /归母净利|净利润|利润预测/.test(text)
        ? 'profitChange'
        : undefined
  if (!key) return
  const amount = text.match(
    /(上调|下调|上升|提高|增加|下降|降低|调高|调低|减少|降|涨|加|减)\s*([一二两三四五六七八九十]|\d+(?:\.\d+)?)\s*(?:个)?(百分点|点|%|％|倍)/,
  )
  if (!amount) return
  const value = Number(amount[2]) || '零一二三四五六七八九十'.indexOf(amount[2].replace('两', '二'))
  if (
    value <= 0 ||
    (key === 'peChange' && amount[3] !== '倍') ||
    (key === 'change' && !amount[3].endsWith('点')) ||
    (key === 'profitChange' && !/[%％]/.test(amount[3]))
  )
    return
  const scale = key === 'profitChange' ? 1 : 10
  const sign = /低|降|减|下/.test(amount[1]) ? -1 : 1
  const next = (/再|继续/.test(text) ? previous[key] : 0) + sign * value * scale
  if (!Number.isInteger(next) || Math.abs(next) > (key === 'peChange' ? 100 : 30)) return
  return { ...previous, [key]: next }
}
