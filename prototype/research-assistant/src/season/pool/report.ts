import { gap as statementGap } from './actuals.ts'
import type { Notice, Result } from '../api.ts'
import type { Field, Packet } from './extract.ts'

export type Company = Pick<Notice, 'name' | 'code' | 'period' | 'demo'>
type Submission = Company & { id: string; packets: Packet[] }
export type Report = Submission & {
  notice: Notice
  gap?: number
  checked: string[]
  conflicts: string[]
  triggered: boolean
  target?: number
  balance?: number
  error?: string
  expected: Field[]
  elapsed?: number
}
export type Alert = Company & {
  id: string
  actual: Field
  expected: Field
  threshold: number
  drop: number
  at: number
  handled: boolean
}
export type Evaluate = (notice: Notice) => Result
export function classify(gap?: number) {
  return gap == null ? '待比较' : gap > 2 ? 'Beat' : gap < -2 ? 'Miss' : 'In-Line'
}
export function format(field: Field) {
  return (field.unit === '%' ? Number((field.value * 100).toFixed(4)) : field.value) + field.unit
}
function diff(n: number) {
  return Number(n.toFixed(6))
}
export function assess(data: Submission, evaluate?: Evaluate): Report {
  const { id, name, code, period, demo, packets } = data
  const triggered = packets.some((p) => p.kind === '交易所公告' || p.kind === '财务报告')
  const fields = packets.flatMap((p) => p.fields)
  const checked: string[] = [],
    conflicts: string[] = []
  const facts: Field[] = [],
    expected: Field[] = []
  for (const label of new Set(fields.map((f) => f.label))) {
    for (const kind of ['fact', 'assumption'] as const) {
      const group = fields.filter((f) => f.label === label && f.source.kind === kind)
      if (!group.length) continue
      if (group.some((f) => f.value !== group[0].value)) {
        conflicts.push((kind === 'assumption' ? '预期' : '') + label)
        continue
      }
      if (kind === 'assumption') expected.push(group[0])
      else {
        // Prefer the report itself for a fact also cited by supplementary materials.
        facts.push(
          group.find((f) => f.source.label.startsWith('财务报告')) ??
            group.find((f) => f.source.label.startsWith('交易所公告')) ??
            group[0],
        )
        if (new Set(group.map((f) => f.source.label)).size > 1) checked.push(label)
      }
    }
  }
  const sources = packets.flatMap((p) => (p.fields.length ? p.fields.map((f) => f.source) : [p.sample]))
  const notice = { id, name, code, period, demo, sources, facts }
  const actual = facts.find((f) => f.label === '营业收入')?.value
  const forecast = expected.find((f) => f.label === '营业收入')?.value
  const gap =
    triggered && actual != null && forecast != null && forecast > 0
      ? diff((actual / forecast - 1) * 100)
      : undefined
  const row: Report = { ...data, notice, checked, conflicts, triggered, expected, gap }
  const diffBS = statementGap(notice)
  if (diffBS) return { ...row, error: '披露的资产负债表相差 ' + diffBS + ' 亿元，请检查期间与舍入。' }
  if (evaluate && triggered && facts.length && !conflicts.length) {
    try {
      const result = evaluate(notice)
      if (!result.valid) row.error = result.error ?? '模型校验未通过'
      else {
        row.target = result.target
        row.balance = result.balance
      }
    } catch (error) {
      row.error = error instanceof Error ? error.message : '试算失败'
    }
  }
  return row
}

export function stage(
  rows: Report[],
  company: Company,
  additions: Packet[],
  evaluate?: Evaluate,
  remove?: Packet,
) {
  const existing = rows.find(
    (r) =>
      r.name === company.name &&
      r.code === company.code &&
      r.period === company.period &&
      r.demo === company.demo,
  )
  const packets = (existing?.packets ?? []).filter((p) => p !== remove)
  for (const next of additions) {
    if (!packets.some((p) => JSON.stringify(p) === JSON.stringify(next))) packets.push(next)
  }
  if (existing && packets.length === existing.packets.length && !remove) return rows
  const rest = rows.filter((r) => r !== existing)
  if (!packets.length) return rest
  return [assess({ ...company, id: crypto.randomUUID(), packets }, evaluate), ...rest]
}
export function warnings(previous: Alert[], rows: Report[], threshold: number) {
  const list = [...previous]
  for (const row of rows) {
    if (!row.triggered) continue
    const actual = row.notice.facts.find((f) => f.label === '毛利率')
    const expected = row.expected.find((f) => f.label === '毛利率')
    if (!actual || !expected) continue
    const drop = diff((expected.value - actual.value) * 100)
    if (drop < threshold) continue
    const { demo, name, period, code } = row
    const id = JSON.stringify([demo, name, code, period, actual, expected, threshold])
    if (!list.some((item) => item.id === id))
      list.unshift({
        id,
        demo,
        name,
        code,
        period,
        actual,
        expected,
        threshold,
        drop,
        at: Date.now(),
        handled: false,
      })
  }
  return list
}
export function message(entry: Alert, channel: string) {
  const { demo, name, code, period, actual, expected, drop, threshold, at } = entry
  return [
    '【' + channel + ' · ' + (demo ? '演示数据' : '本地资料') + '】' + name + ' ' + code + ' · ' + period,
    '毛利率 ' +
      format(actual) +
      '，低于预期 ' +
      format(expected) +
      ' 共 ' +
      drop +
      ' 个百分点（阈值 ≥ ' +
      threshold +
      ' 个百分点）。',
    ...[actual, expected].map((f) => f.source.label + ' · ' + f.source.location + '\n' + f.source.excerpt),
    '触发于 ' + new Date(at).toLocaleString('zh-CN') + '，请复核毛利率及估值假设。',
  ].join('\n')
}
