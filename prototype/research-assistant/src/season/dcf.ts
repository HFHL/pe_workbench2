import { isNegative, isQuestion, unquoted } from '../intent.ts'
import type { Case, Change, Inputs, Notice, Result, Source } from './api.ts'

const report: Source = {
  kind: 'fact',
  label: '三季报 · 演示摘录',
  location: '第 42 页 · 附注 12',
  excerpt: '高端产品收入占比 38%，本季综合毛利率 36.8%。',
}
const call: Source = {
  kind: 'fact',
  label: '管理层访谈 · 演示转写',
  location: '08:12',
  excerpt: '二期产能利用率已达 91%。',
}
export const sample: Notice = {
  id: 'sample',
  demo: true,
  name: '澜起科技',
  code: '688008.SH',
  period: '2026Q3',
  sources: [report, call],
  facts: [
    { label: '毛利率', unit: '%', value: 0.368, source: report },
    { label: '二期产能利用率', unit: '%', value: 0.91, source: call },
    { label: '高端产品收入占比', unit: '%', value: 0.38, source: report },
  ],
}
export const pct = (v: number) => Number((v * 100).toFixed(3)) + '%'
export const refs = ['IS!C12', 'IS!D12', 'DCF!C5', 'DCF!C6', 'IS!C13', 'IS!C14'] as const
export const labels = [
  '2026E 二期产能利用率',
  '2027E 二期产能利用率',
  '折现率 WACC',
  '永续增长率 g',
  '2026E 出货量增速',
  '2026E 综合售价增速',
]
export const initial: Inputs = {
  'IS!C12': 0.84,
  'IS!D12': 0.88,
  'DCF!C5': 0.098,
  'DCF!C6': 0.025,
  'IS!C13': 0.28,
  'IS!C14': 0.042,
}
export function requestEdit(text: string, base: Inputs, invalid?: (message: string) => void) {
  if (isNegative(text) || isQuestion(text)) return
  const m = unquoted(text)
    .replace(/\s/g, '')
    .match(
      /^(?:请|帮我)?(?:把|将)?(202[67]E?年?)?(二期产能利用率|产能利用率|利用率|WACC|折现率|永续增长率)(?:上调至|下调至|改成|调整为|调整到|调至|设为|改为|调到|提高到|降至)(\d+(?:\.\d+)?)[%％](?:[，,]?(?:并)?(?:重算|重新计算)(?:估值|目标价)?)?[！。!]?$/i,
    )
  if (!m) return
  const isUse = m[2].includes('利用率')
  if (m[1] && !isUse) return
  const keys = isUse
    ? m[1]
      ? [refs[m[1].startsWith('2026') ? 0 : 1]]
      : refs.slice(0, 2)
    : [refs[m[2] === '永续增长率' ? 3 : 2]]
  const next = { ...base }
  for (const k of keys) next[k] = Number(m[3]) / 100
  const error = calculate(next).error
  if (error) {
    invalid?.(error)
    return
  }
  return next
}
function validate(x: Inputs) {
  const [u, v, r, g, volume, price] = refs.map((k) => x[k])
  if (![u, v, r, g, volume, price].every(Number.isFinite)) return '请补齐全部假设'
  if (volume <= -1 || price <= -1) return '出货量与售价增速应大于 −100%'
  if (Math.min(u, v) < 0 || Math.max(u, v) > 1) return '产能利用率必须在 0–100% 之间'
  if (r <= 0 || r >= 1 || g <= -1 || r <= g)
    return '折现率需在 0 到 100% 之间，且高于永续增长率（大于 −100%）'
}
// Simplified, unlevered demo forecast, CNY 100m. Two explicit years followed by a
// normalised year. Opening cash 10, fixed assets 40, NWC 20, debt 36.8 and equity 33.2.
// Cash and equity roll independently. Never fill a balance check with a plug.
export const salesBase = 105.77 / 1.28 / 1.042,
  salesFactor = 140.625 / 105.77
export function runDCF(x: Inputs, shock = 0) {
  const [u, v, r, g, volume, price] = refs.map((k) => x[k])
  const margin = 0.342 + (u - 0.84) * (0.026 / 0.07) + shock
  const nextMargin = 0.35 + (v - 0.88) * 0.8 + shock
  const revenue = salesBase * (1 + volume) * (1 + price)
  const years = [
    { margin, revenue, expense: 16.548, da: 4.6, capex: 7.2, wc: 0.5 },
    { margin: nextMargin, revenue: revenue * salesFactor, expense: 20.34375, da: 5, capex: 11, wc: 2 },
  ]
  let cash = 10,
    fixed = 40,
    nwc = 20,
    equity = 33.2
  const statements = years.map((y) => {
    const cost = y.revenue * (1 - y.margin)
    const ebit = y.revenue - cost - y.expense
    const tax = Math.max(0, ebit * 0.2)
    const earnings = ebit - tax
    const ocf = earnings + y.da - y.wc,
      fcff = ocf - y.capex
    cash += fcff
    fixed += y.capex - y.da
    nwc += y.wc
    equity += earnings
    const assets = cash + fixed + nwc,
      liabilities = 36.8 + equity
    return {
      ...y,
      cost,
      ebit,
      tax,
      earnings,
      ocf,
      fcff,
      cash,
      fixed,
      nwc,
      equity,
      assets,
      liabilities,
      gap: assets - liabilities,
    }
  })
  const [a, b] = statements
  const terminalFlow = b.earnings * 1.27 - 2.51
  const pv1 = a.fcff / (1 + r),
    pv2 = b.fcff / (1 + r) ** 2,
    terminal = terminalFlow / (r - g) / (1 + r) ** 2
  const ev = pv1 + pv2 + terminal,
    equityValue = ev - 26.8 - 6.8,
    target = equityValue / 6
  const balance = Math.max(...statements.map((y) => Math.abs(y.gap)))
  return {
    margin,
    fcff: a.fcff,
    statements,
    terminalFlow,
    pv1,
    pv2,
    terminal,
    ev,
    equityValue,
    target,
    balance: balance < 1e-9 ? 0 : balance,
  }
}
export function calculate(inputs: Inputs): Result {
  const error = validate(inputs)
  if (error) return { valid: false, error, outputs: [] }
  const a = runDCF(inputs)
  const outputs = a.statements.flatMap((y, i) => {
    const col = i ? 'D' : 'C',
      prefix = i ? '2027E ' : '2026E '
    return [
      { ref: 'IS!' + col + '24', label: prefix + '毛利率', value: y.margin, unit: '%' },
      { ref: 'CF!' + col + '42', label: prefix + '自由现金流', value: y.fcff, unit: '亿元' },
      { ref: 'BS!' + col + '14', label: prefix + '资产合计', value: y.assets, unit: '亿元' },
    ]
  })
  const ok = Number.isFinite(a.target) && a.balance === 0 && a.terminalFlow > 0
  return {
    valid: ok,
    error: ok ? undefined : '请复核三表差额和终值期现金流，暂不能确认',
    outputs,
    balance: a.balance,
    target: ok ? a.target : undefined,
  }
}
export function sensitivity(x: Inputs) {
  const a = runDCF(x)
  return [-0.018, 0, 0.012].flatMap((shock) =>
    [0.007, 0, -0.008].map((move) => {
      const rate = x['DCF!C5'] + move
      const adjusted = { ...x, 'DCF!C5': rate }
      const trial = runDCF(adjusted, shock)
      return {
        rate,
        margin: a.margin + shock,
        shock,
        target:
          validate(adjusted) || trial.terminalFlow <= 0 || !Number.isFinite(trial.target)
            ? NaN
            : trial.target,
      }
    }),
  )
}
export function changesFrom(before: Inputs, after: Inputs, notice: Notice): Change[] {
  const evidence = notice.facts.filter((f) => /利用率|毛利率|高端产品/.test(f.label)).map((f) => f.source)
  return refs.flatMap((ref, i) => {
    if (before[ref] === after[ref]) return []
    const assumption: Source = {
      kind: 'assumption',
      label: '演示预测 · 待验证',
      location: i < 2 ? '下季复核产能与产品结构' : i < 4 ? '估值参数复核' : '下季复核量价假设',
      excerpt:
        labels[i] +
        ' 取 ' +
        pct(after[ref]) +
        '，' +
        (i < 2 ? '当前披露不保证未来产能水平。' : '需独立确认，不来自公司公告。'),
    }
    const sources =
      i < 2
        ? evidence.filter(
            (s, j) => evidence.findIndex((t) => t.location === s.location && t.label === s.label) === j,
          )
        : []
    return [
      {
        ref,
        label: labels[i],
        before: before[ref],
        after: after[ref],
        unit: '%',
        sources: [...sources, assumption],
      },
    ]
  })
}
export function buildCase(n: Notice): Case {
  if (!n.demo) throw new Error('真实财报需要绑定原始工作簿，无法套用演示预测')
  const use = n.facts.find((f) => f.label.includes('利用率') && f.unit === '%')?.value
  const next = use == null ? initial : { ...initial, 'IS!C12': use, 'IS!D12': use }
  return {
    id: 'forecast-1/' + n.code + '/' + n.period + '/' + n.id,
    name: n.name,
    code: n.code,
    period: n.period,
    title: '二期扩产 · DCF 工作副本',
    currency: '元',
    demo: true,
    initial: { ...initial },
    changes: changesFrom(initial, next, n),
    calculate,
  }
}
export function apply(x: Inputs, changes: Change[]) {
  const draft = { ...x }
  for (const c of changes) draft[c.ref] = c.after
  return draft
}
export function evaluate(n: Notice): Result {
  if (!n.demo) return { valid: false, error: '请先绑定工作簿', outputs: [] }
  const model = buildCase(n)
  return model.calculate(apply(model.initial, model.changes))
}
