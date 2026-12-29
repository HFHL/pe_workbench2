import { analysisTool } from './season/navigation.ts'
import type { State, Project, Panel, View, Draft, Evidence, Model, EventRef } from './types.ts'
import { actuals, estimates } from './examples.ts'
import { revise, notices, record, validateModel, includeFragment } from './core.ts'

export type Route = {
  company?: string
  section?: string
  thread?: string
  view: View
  id: string
  panel: Panel
  source?: number
  listen?: boolean
  talking?: boolean
  watchId?: string
  eventAt?: number
}
export const defaultPanel = (p: Project): Panel =>
  p.id === 'cheng' && p.last === 'analysis' ? 'draft' : p.last
export function routeHash(r: Route) {
  if (analysisTool(r)) return '#' + r.view + '/' + r.section
  if (r.view === 'today' && r.section) return '#today/' + r.section
  if (r.view === 'company' && r.company)
    return '#company/' + encodeURIComponent(r.company) + '/' + (r.section ?? 'overview')
  if (r.view === 'assistant' && r.thread) return '#assistant/' + encodeURIComponent(r.thread)
  return '#' + (r.view === 'project' ? 'project/' + r.id + '/' + r.panel : r.view)
}
export const isPreparing = (p: Project) =>
  !!p.job &&
  !p.job.binding &&
  ['waiting', 'running', 'paused'].includes(p.job.status) &&
  !p.past.length &&
  !p.future.length &&
  !p.releases.length
export function workspaceStart(s: State, hash: string, lastId?: string): Route {
  const [view, id, tab] = hash.replace(/^#/, '').split('/')
  const p =
    s.projects.find((item) => item.id === (view === 'project' ? id : lastId)) ??
    s.projects.find((item) => item.id === 'cxmt') ??
    s.projects[0]
  const page = ['today', 'library', 'tasks', 'memory', 'tracking'].includes(view) ? (view as View) : 'project'
  const panel =
    id === p.id &&
    ['analysis', 'sources', 'model', 'draft', 'follow', 'notes', 'versions', 'job'].includes(tab)
      ? (tab as Panel)
      : defaultPanel(p)
  return { view: page, id: p.id, panel }
}
export const pinProject = (p: Project): Project => ({ ...p, pinned: !p.pinned })
export const visibleProjects = (s: State) =>
  [...s.projects].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
export type InboxRow =
  | { kind: 'decision' | 'result' | 'paused'; p: Project }
  | ({ kind: 'signal' } & EventRef)
export function inboxRows(s: State): InboxRow[] {
  const items: InboxRow[] = []
  for (const p of s.projects) {
    if (p.job?.status === 'waiting') items.push({ kind: 'decision', p })
    else if (p.job?.status === 'paused') items.push({ kind: 'paused', p })
    else if (p.unread) items.push({ kind: 'result', p })
  }
  for (const event of notices(s.projects, s.settings.quiet)) items.push({ kind: 'signal', ...event })
  return items
}
// Merge keystrokes only while the precise draft written by this field remains current.
export function changeInline(p: Project, patch: Partial<Draft>, last?: Draft): Project {
  if (p.draft === last && p.past.length && p.releases.at(-1)?.draft !== last)
    return { ...p, draft: { ...p.draft, ...patch }, future: [] }
  return revise(p, patch)
}
export const questions = (d: Draft) =>
  d.questions
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
export function setQuestion(p: Project, index: number, text: string) {
  const list = questions(p.draft),
    next = text.trim()
  if (index < 0 || index > list.length || next === list[index] || (!next && index === list.length)) return p
  const checked = (p.draft.checked ?? [])
    .filter((i) => i !== index)
    .map((i) => (!next && i > index ? i - 1 : i))
  if (next) list[index] = next
  else list.splice(index, 1)
  return revise(p, { questions: list.join('\n'), checked: checked.length ? checked : undefined })
}
export function checkQuestion(p: Project, index: number) {
  const checked = p.draft.checked ?? []
  if (!questions(p.draft)[index]) return p
  const next = checked.includes(index)
    ? checked.filter((i) => i !== index)
    : [...checked, index].sort((a, b) => a - b)
  return revise(p, { checked: next.length ? next : undefined })
}
export function findExcerpt(doc: Pick<Evidence, 'text'>, query: string) {
  const text = query
    .toLowerCase()
    .replace(/(这份|这个|资料|材料|帮我|核对|请问|如何|什么|提取|一下|原文|有没有)/g, '')
  const keys = new Set<string>()
  for (const token of text.match(/[\u4e00-\u9fa5]+|[\da-z.]+/g) ?? []) {
    if (/^[a-z0-9.]/.test(token)) keys.add(token)
    else for (let i = 1; i < token.length; i++) keys.add(token.slice(i - 1, i + 1))
  }
  const lines = doc.text
    .split(/[\n]+|(?<=[。；！？])/u)
    .map((x) => x.trim())
    .filter(Boolean)
  let best = '',
    score = 0
  for (const line of lines) {
    const lower = line.toLowerCase()
    let amount = 0
    for (const k of keys) if (lower.includes(k)) amount++
    if (amount > score) {
      score = amount
      best = line
    }
  }
  const value = best || doc.text
  return value.slice(0, 360) + (value.length > 360 ? '…' : '')
}
const periods = ['去年 Q3', '去年 Q4', '今年 Q1', '今年 Q2', '今年 Q3']
export function marginContext(p: Project, index: number, quarter?: number) {
  if (p.id !== 'cheng' || (index !== 0 && index !== 1) || quarter == null || !periods[quarter]) return
  const label = periods[quarter] + (index === 0 ? ' 实际毛利率' : ' 模型预期毛利率')
  const value = (index === 0 ? actuals : estimates)[quarter].toFixed(1) + '%'
  const location =
    index === 0 ? p.docs[index].location : '盈利预测 · ' + ['D', 'E', 'F', 'G', 'H'][quarter] + '29'
  return { label, value, location, period: periods[quarter], sentence: label + '为 ' + value + '。' }
}
export function insertMetric(p: Project, i: number, quarter: number) {
  const x = marginContext(p, i, quarter)
  if (!x) return p
  const fragment = x.sentence + '（' + p.docs[i].name + ' · ' + x.location + '）'
  return includeFragment(p, i, fragment, {
    quarter,
    location: i === 0 ? x.location + ' · ' + x.period : x.location,
  })
}
export function sourceTurn(p: Project, i: number, question: string, quarter?: number) {
  const d = p.docs[i]
  if (!d) return p
  const target = quarter === 4 && /上年同期|去年同期/.test(question) ? 0 : quarter
  const metric = marginContext(p, i, target)
  const next = record(
    p,
    question,
    metric
      ? metric.sentence + '\n出自「' + d.name + '」' + metric.location + '。'
      : '「' + d.name + '」' + d.location + '的摘录\n' + findExcerpt(d, question) + '\n\n' + d.takeaway,
    'sources',
    i,
  )
  if (metric) next.turns[next.turns.length - 1].quarter = target
  return next
}
export function filterDocs(p: Project, query: string, citedOnly: boolean) {
  const filter = query.toLowerCase().trim()
  return p.docs
    .map((d, i) => ({ d, i, cited: p.draft.sources.includes(i) }))
    .filter(
      ({ d, cited }) =>
        (!citedOnly || cited) &&
        [d.name, d.filename, d.location, d.text, d.takeaway, ...(d.rows?.flat() ?? [])]
          .join(' ')
          .toLowerCase()
          .includes(filter),
    )
}
export function toggleCitation(p: Project, i: number) {
  if (!p.docs[i]) return p
  const items = p.draft.sources
  return revise(p, {
    sources: items.includes(i) ? items.filter((n) => n !== i) : [...items, i].sort((a, b) => a - b),
  })
}
export function scenarioChoices(m: Model | null) {
  if (!m) return []
  const lower = Math.floor(m.costs * 10 + 1) / 10
  return [
    ...new Set([
      Math.max(lower, +(m.base - 3).toFixed(2)),
      Math.max(lower, +(m.base - 2).toFixed(2)),
      m.base,
    ]),
  ].filter((x) => x > m.costs && x <= 100)
}

export function updateAssumption(
  p: Project,
  field: keyof Model | 'assumption',
  value: number,
): Project | null {
  if (!Number.isFinite(value) || !p.model) return null
  if (field === 'assumption')
    return value <= p.model.costs || value > 100 ? null : { ...p, assumption: value }
  const model = { ...p.model, [field]: value }
  if (!validateModel(model)) return null
  return { ...p, model, assumption: p.assumption > model.costs ? p.assumption : model.base }
}
