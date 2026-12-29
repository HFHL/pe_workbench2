import { workspaceKey } from '../../viewer/originals.ts'
import type { Case, Change, Inputs, Result, Source } from '../api.ts'

type Batch = { goal?: string; noticeId?: string; date: string; changes: Change[]; accepted: string[] }
type Rollback = { goal?: string; date: string; restore: number }
type Event = Batch | Rollback
type Snapshot = Map<string, Change>
export type Review = {
  key: string
  batch: string
  raw: string | null
  events: Event[]
  versions: Snapshot[]
  error?: string
}
type Decision = { accept: string[] } | { reject: true } | { restore: number }
type Trial = { inputs: Inputs; result: Result; error?: string }

export const version = (index: number) => 'v1.' + index
export const head = (review: Review) => review.versions.length - 1
export const keyFor = ({ id, code, period, demo }: Case) =>
  workspaceKey('workbench.season.review.v1.') + JSON.stringify([id, code, period, demo])
export const batchFor = (model: Case) => JSON.stringify([model.baseVersion, model.changes])

export function amount(value: number, unit = '') {
  if (!Number.isFinite(value)) return '—'
  const n = unit === '%' ? value * 100 : value
  if (n !== 0 && Math.abs(n) < 1e-5) return n.toExponential(4) + unit
  return n.toLocaleString('zh-CN', { maximumFractionDigits: 6 }) + unit
}

export function outputAmount(value: number, unit?: string) {
  return unit === '亿元'
    ? value.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + unit
    : amount(value, unit)
}

function inputsAt(model: Case, snapshot: Snapshot) {
  const inputs = { ...model.initial }
  for (const [ref, change] of snapshot) inputs[ref] = change.after
  return inputs
}

export const targetLabel = (currency: string) => (!currency || currency === '%' ? '目标公式' : '目标价')

export function priceOf(value: number, currency: string) {
  if (targetLabel(currency) === '目标公式') return amount(value, currency)
  return value.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + currency
}

function apply(model: Case, from: Snapshot, changes: Change[], refs: string[]) {
  if (!refs.length || new Set(refs).size !== refs.length) throw Error('请选择要替换的输入。')
  const next = new Map(from)
  for (const ref of refs) {
    const rows = changes.filter((c) => c.ref === ref)
    if (rows.length !== 1 || !Object.hasOwn(model.initial, ref)) throw Error(ref + ' 引用重复或已失效。')
    const c = rows[0]
    if (!Number.isFinite(c.before) || (from.get(ref)?.after ?? model.initial[ref]) !== c.before)
      throw Error(ref + ' 旧值与当前模型不一致，请重新生成建议。')
    if (!Number.isFinite(c.after) || c.before === c.after) throw Error(ref + ' 需要有效且不同的新值。')
    if (
      !c.sources.length ||
      c.sources.some(
        (s) =>
          !s.excerpt.trim() ||
          !s.label.trim() ||
          !s.location.trim() ||
          !['fact', 'assumption'].includes(s.kind),
      )
    )
      throw Error(ref + ' 需要标明来源、位置和摘录。')
    next.set(ref, c)
  }
  return next
}

function wellFormed(c: Change) {
  return (
    typeof c.ref === 'string' &&
    typeof c.label === 'string' &&
    (c.unit === undefined || typeof c.unit === 'string') &&
    Number.isFinite(c.before) &&
    Number.isFinite(c.after) &&
    Array.isArray(c.sources) &&
    c.sources.every(
      (s) =>
        ['fact', 'assumption'].includes(s.kind) &&
        [s.label, s.location, s.excerpt].every((field) => typeof field === 'string'),
    )
  )
}

// Keep only decisions locally. Replay checks old values against the immutable workbook.
export function openReview(model: Case): Review {
  const state: Review = {
    key: keyFor(model),
    batch: batchFor(model),
    raw: null,
    events: [],
    versions: [new Map()],
  }
  try {
    state.raw = globalThis.localStorage.getItem(state.key)
    if (state.raw === null) return state
    const events: Event[] = JSON.parse(state.raw)
    if (!Array.isArray(events)) throw Error()
    for (const event of events) {
      if (!Number.isFinite(Date.parse(event.date))) throw Error()
      if ('restore' in event) {
        if (!Number.isInteger(event.restore) || !state.versions[event.restore]) throw Error()
        state.versions.push(state.versions[event.restore])
      } else {
        if (
          !Array.isArray(event.changes) ||
          !event.changes.every(wellFormed) ||
          !Array.isArray(event.accepted)
        )
          throw Error()
        if (event.accepted.length)
          state.versions.push(apply(model, state.versions[head(state)], event.changes, event.accepted))
      }
    }
    state.events = events
    return state
  } catch {
    return {
      ...state,
      versions: [new Map()],
      error: '无法读取模型历史，请检查本地存储和原底稿。仅展示原底稿，暂停审批。',
    }
  }
}

export function lastApproval(model: Case) {
  const log = openReview(model)
  return log.events
    .slice()
    .reverse()
    .find((e) => 'restore' in e || e.accepted.length > 0)
}
export function latest(model: Case): { inputs: Inputs; version: string } {
  const review = openReview(model)
  return { inputs: inputsAt(model, review.versions[head(review)]), version: version(head(review)) }
}

export function batchStatus(model: Case, review: Review) {
  const last = review.events.at(-1)
  if (!last || 'restore' in last || JSON.stringify(last.changes) !== JSON.stringify(model.changes))
    return 'pending'
  return last.accepted.length ? 'approved' : 'rejected'
}

function historicalSnapshot(model: Case, review: Review, index: number) {
  if (keyFor(model) !== review.key) throw Error('模型已过期，请重新打开。')
  if (!Number.isInteger(index) || !review.versions[index]) throw Error('找不到该模型版本。')
  return review.versions[index]
}

export function compare(model: Case, review: Review, index: number): Change[] {
  const old = historicalSnapshot(model, review, index)
  const current = review.versions[head(review)]
  const diff: Change[] = []
  for (const ref of new Set([...old.keys(), ...current.keys()])) {
    const before = old.get(ref)?.after ?? model.initial[ref]
    const after = current.get(ref)?.after ?? model.initial[ref]
    if (before !== after) diff.push({ ...(current.get(ref) ?? old.get(ref)!), before, after })
  }
  return diff
}

function calculate(model: Case, inputs: Inputs): Trial {
  try {
    const result = model.calculate({ ...inputs })
    const { balance, target, outputs, valid, error } = result
    if (!valid) return { inputs, result, error: error || '模型公式未通过校验。' }
    if ((target !== undefined && !Number.isFinite(target)) || outputs.some((o) => !Number.isFinite(o.value)))
      return { inputs, result, error: '公式结果异常，请核对输入。' }
    if (balance !== undefined && balance !== 0)
      return { inputs, result, error: '三表差额 ' + amount(balance) + '，请核对输入。' }
    return { inputs, result }
  } catch {
    return { inputs, result: { valid: false, outputs: [] }, error: '无法重算模型，请检查公式和引用。' }
  }
}

export function restored(model: Case, review: Review, index: number): Trial {
  return calculate(model, inputsAt(model, historicalSnapshot(model, review, index)))
}

function checkBinding(model: Case, review: Review) {
  if (review.error) throw Error(review.error)
  if (
    keyFor(model) !== review.key ||
    batchFor(model) !== review.batch ||
    (model.baseVersion && model.baseVersion !== version(head(review)))
  )
    throw Error('建议已过期，请按当前版本重新生成。')
  if (batchStatus(model, review) === 'approved') throw Error('本批已确认，建议中的旧值已过期。')
}

export function preview(model: Case, review: Review, refs: string[]): Trial {
  try {
    checkBinding(model, review)
    const selected = apply(model, review.versions[head(review)], model.changes, refs)
    return calculate(model, inputsAt(model, selected))
  } catch (error) {
    return {
      inputs:
        keyFor(model) === review.key ? inputsAt(model, review.versions[head(review)]) : { ...model.initial },
      result: { valid: false, outputs: [] },
      error: (error as Error).message,
    }
  }
}

export async function decide(
  model: Case,
  review: Review,
  decision: Decision,
  active = () => true,
): Promise<Review> {
  function commit() {
    const current = openReview(model)
    if (review.error || current.error) throw Error(review.error || current.error)
    if (
      (model.stillValid && !model.stillValid()) ||
      !active() ||
      current.key !== review.key ||
      current.batch !== review.batch ||
      current.raw !== review.raw
    )
      throw Error('审批已过期，请重新打开模型。')
    const date = new Date().toISOString()
    let event: Event
    if ('restore' in decision) {
      if (decision.restore === head(current)) throw Error('请选择一个历史版本。')
      const trial = restored(model, current, decision.restore)
      if (trial.error) throw Error(trial.error)
      event = { date, goal: model.goal, restore: decision.restore }
    } else {
      checkBinding(model, current)
      if (!model.changes.length || !model.changes.every(wellFormed)) throw Error('建议数据不完整，无法保存。')
      if ('accept' in decision) {
        const trial = preview(model, current, decision.accept)
        if (trial.error) throw Error(trial.error)
      }
      event = {
        date,
        goal: model.goal,
        noticeId: model.noticeId,
        changes: model.changes,
        accepted: 'accept' in decision ? decision.accept : [],
      }
    }
    try {
      globalThis.localStorage.setItem(review.key, JSON.stringify([...current.events, event]))
    } catch {
      throw Error('未能保存审批记录，请检查浏览器存储空间。')
    }
    return openReview(model)
  }
  // Serialize tabs when supported. The synchronous commit also checks the exact log viewed.
  return globalThis.navigator?.locks ? navigator.locks.request(review.key, async () => commit()) : commit()
}

function citation(s: Source) {
  return s.excerpt + '（' + s.label + ' · ' + s.location + '）'
}

const cellPattern = /(?<![a-z0-9])([a-z]{1,3}[1-9]\d*)(?![a-z0-9])/gi

function matches(text: string, change: Pick<Change, 'ref' | 'label'>) {
  const q = text.toLowerCase()
  const ref = change.ref.split('!').at(-1)!.toLowerCase()
  const label = change.label
    .toLowerCase()
    .replace(/20\d\d[eaf]?/g, '')
    .trim()
  const cells = [...q.matchAll(cellPattern)]
  if (cells.length)
    return cells.some((cell) => {
      if (cell[0] !== ref) return false
      const prefix = q.slice(0, cell.index)
      return (
        !prefix.endsWith('!') ||
        (change.ref.includes('!') && (prefix + ref).endsWith(change.ref.toLowerCase()))
      )
    })
  const year = q.match(/20\d\d/)?.[0]
  if (year && /20\d\d/.test(change.label) && !change.label.includes(year)) return false
  return (
    (label && q.includes(label)) ||
    ['毛利率', '增长率', '现金流', '折现率', '利用率', '净利润', '收入', '销量', '单价', 'wacc', 'fcff'].some(
      (term) => q.includes(term) && label.includes(term),
    )
  )
}

export function answer(model: Case, text: string): string {
  const review = openReview(model)
  text = text.replace(/v\d+\.\d+/gi, '')
  const name = [
    model.name,
    model.code,
    model.period,
    model.title,
    version(head(review)),
    model.demo ? '演示' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  if (review.error) return name + '\n' + review.error
  const current = restored(model, review, head(review))
  if (current.error) return name + '\n' + current.error
  const target = current.result.target
  const goal = targetLabel(model.currency)
  const price = target === undefined ? '' : '模型' + goal + ' ' + priceOf(target, model.currency) + '。'
  const all = [...review.versions[head(review)].values()]
  const focused = all.filter((change) => matches(text, change))
  const outputs = current.result.outputs.filter((o) => matches(text, o))
  const known = [...model.changes, ...review.events.flatMap((e) => ('changes' in e ? e.changes : []))]
  const unavailable = name + '\n' + price + '当前版本没有这项已确认的变更依据。请在模型审批中核对来源。'
  if (
    !all.length ||
    (!focused.length && !outputs.length && (text.match(cellPattern) || known.some((c) => matches(text, c))))
  )
    return unavailable

  // For a formula question, isolate the effect of reverting each confirmed input.
  const rows = focused.length ? focused : all
  const scenarios = rows.flatMap((change) => {
    const trial = calculate(model, { ...current.inputs, [change.ref]: change.before })
    if (
      !focused.length &&
      outputs.length &&
      (trial.error ||
        !outputs.some((o) => trial.result.outputs.some((p) => p.ref === o.ref && p.value !== o.value)))
    )
      return []
    return [{ change, scenario: trial.error ? undefined : trial.result.target }]
  })
  if (!scenarios.length) return unavailable

  const original = restored(model, review, 0)
  const formulas = outputs.map((o) => {
    const old = original.result.outputs.find((p) => p.ref === o.ref)
    const before = old && !original.error ? outputAmount(old.value, old.unit) + ' → ' : ''
    return o.label + ' ' + before + outputAmount(o.value, o.unit) + '（' + o.ref + '）'
  })
  const summary = scenarios.map(
    ({ change: c }) => c.label + ' ' + amount(c.before, c.unit) + ' → ' + amount(c.after, c.unit),
  )
  function citations(kind: Source['kind']) {
    return (
      [
        ...new Set(
          scenarios.flatMap(({ change: c }) => c.sources.filter((s) => s.kind === kind).map(citation)),
        ),
      ].join('；') || '未记录'
    )
  }
  const risk = scenarios.map(({ change: c, scenario }) => {
    const impact =
      target !== undefined && scenario !== undefined
        ? '，' + goal + '变为 ' + priceOf(scenario, model.currency)
        : '，需重新核对相关公式'
    return '若' + c.label + '回到 ' + amount(c.before, c.unit) + impact
  })
  const records = review.events.filter((e) => 'restore' in e || e.accepted.length)
  const provenance = scenarios.map(({ change }) => {
    const i = review.versions.findIndex((snapshot) => snapshot.get(change.ref) === change)
    const date = new Date(records[i - 1].date).toLocaleDateString('zh-CN')
    return change.label + ' · ' + change.ref + '（' + date + ' 确认于 ' + version(i) + '）'
  })
  return [
    name,
    '核心判断　' + [...formulas, ...summary].join('、') + '。' + price,
    '事实依据　' + citations('fact'),
    '待验证假设　' + citations('assumption'),
    '风险情景　' + risk.join('；'),
    '模型出处　' + provenance.join('、'),
  ].join('\n')
}
