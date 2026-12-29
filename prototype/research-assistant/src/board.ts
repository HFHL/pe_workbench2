import { analysisTool } from './season/navigation.ts'
import { begin, catalog, subjectsOf, threadOf } from './organize.ts'
import { unique } from './intent.ts'
import { changeWatch, record, reviewSignal } from './core.ts'
import { importedTicker } from './importedModel.ts'
import { snapshotFor } from './companyModels.ts'
import { quoteFor, researchQuote } from './market.ts'
import { filedUnder } from './filing.ts'
import type { Route } from './workspace.ts'
import type { CompanySort, Evidence, Finding, Project, State } from './types.ts'

export const sections = {
  overview: '综合概览',
  thesis: '投资框架',
  financials: '财务分析',
  valuation: '估值模型',
  history: '研究历程',
  sources: '相关资料',
}
export function conversations(state: State) {
  const grouped = new Map<string, Finding[]>()
  for (const f of state.entries ?? []) {
    const key = threadOf(f)
    const items = grouped.get(key) ?? []
    items.push(f)
    grouped.delete(key)
    grouped.set(key, items)
  }
  return [...grouped].reverse().map(([id, items]) => {
    const first = items.find((f) => f.kind === 'study') ?? items[0]
    const subjects = unique(items.flatMap((f) => f.subjects))
    return { id, items, subjects, latest: items.at(-1)!, title: first.question || first.title }
  })
}

function projectActivity(p: Project, name: string) {
  let last = Math.max(
    p.created,
    p.editedAt ?? 0,
    p.turns.at(-1)?.at ?? 0,
    p.releases.at(-1)?.at ?? 0,
    p.job?.since ?? 0,
  )
  for (const watch of p.watches) {
    if (subjectsOf(p).length > 1 && !watch.metric.startsWith(name + ' · ')) continue
    last = Math.max(last, watch.created, watch.events[0]?.at ?? 0)
  }
  return last
}

// An index over existing work, never a new company copy or a copy of its manuscript.
export function companies(state: State) {
  const work = state.projects
  const studies = (state.entries ?? []).filter((f) => f.kind === 'study').reverse()
  const names = unique([
    ...work.filter((p) => p.pinned).flatMap(subjectsOf),
    ...studies.filter((f) => !f.demo).flatMap((f) => f.subjects),
    ...work.filter((p) => subjectsOf(p).length === 1).flatMap(subjectsOf),
    ...work.flatMap(subjectsOf),
  ])
  const docs = catalog(state)
  return names.map((name) => {
    const related = work.filter((p) => subjectsOf(p).includes(name))
    const primary = related.find((p) => subjectsOf(p).length === 1)
    const linked = studies.filter((f) => f.subjects.includes(name))
    const recent = linked[0]
    const owner = primary ?? related.find((p) => p.id === recent?.owner) ?? related[0]
    const title = recent && (!recent.demo || !primary) ? recent.title : owner.draft.title
    const summary = recent && (!recent.demo || !primary) ? recent.answer : owner.draft.body
    const code = primary?.personal
      ? primary.id === 'cx'
        ? '688825.SH'
        : '00700.HK'
      : (importedTicker(primary) ?? snapshotFor(primary)?.code)
    const materials = docs.filter((d) => filedUnder(state, d).includes(name))
    const activityAt = Math.max(
      ...related.map((p) => projectActivity(p, name)),
      ...materials.map((d) => state.fileGroups?.[d.ref!]?.at ?? 0),
      ...(state.entries ?? [])
        .filter(
          (e) =>
            !e.demo &&
            e.subjects.includes(name) &&
            (e.kind === 'study' || (e.kind === 'saved' && e.files.length > 0)),
        )
        .map((e) => e.at),
    )
    return {
      name,
      code,
      quote: primary?.personal ? researchQuote(name) : quoteFor(name, code),
      addedAt: Math.min(...related.map((p) => p.created)),
      activityAt,
      primary,
      owner,
      related,
      studies: linked,
      title,
      summary,
      materials,
      docs: docs.filter((d) => d.entities?.includes(name)),
    }
  })
}
export type Company = ReturnType<typeof companies>[number]

export const companySorts: Record<CompanySort, string> = {
  activity: '最近动态',
  added: '最近加入',
  name: '名称 A–Z',
  gainers: '涨幅优先',
  decliners: '跌幅优先',
}

// ICU defaults to zhǎng for 长. The company name 长鑫 starts with cháng.
const sortName = (name: string) => name.replace(/^长鑫/, '常鑫')

export function companyLists(state: State) {
  const firms = companies(state).sort((a, b) => b.activityAt - a.activityAt)
  const removed = new Set(state.removedCompanies)
  const recentFirms = firms.filter((c) => !removed.has(c.name))
  const removedFirms = firms.filter((c) => removed.has(c.name))
  const sort = state.companySort ?? 'activity'
  const compare = (a: Company, b: Company) => {
    if (sort === 'added') return b.addedAt - a.addedAt
    if (sort === 'name') return sortName(a.name).localeCompare(sortName(b.name), 'zh-CN')
    if (sort === 'gainers' || sort === 'decliners') {
      if (!a.quote || !b.quote) return Number(!!b.quote) - Number(!!a.quote)
      const difference = a.quote.delta / a.quote.previous - b.quote.delta / b.quote.previous
      return sort === 'gainers' ? -difference : difference
    }
    return 0
  }
  return {
    firms,
    recentFirms,
    listedFirms: [...recentFirms].sort(compare),
    removedFirms: removedFirms.sort(compare),
  }
}

// Membership is independent of the shared documents, work products and comparisons.
export function setCompanyRemoved(state: State, name: string, removed: boolean): State {
  const names = new Set(state.removedCompanies)
  if (removed) names.add(name)
  else names.delete(name)
  return { ...state, removedCompanies: [...names] }
}

// Only new uploads count. Files selected from the library and import replays do not restore membership.
export function restoreUploads(state: State, uploads: Evidence[], entry: Finding): State {
  if (!state.removedCompanies?.length || !uploads.length || entry.kind !== 'study') return state
  const removedCompanies = state.removedCompanies.filter(
    (name) => !entry.subjects.includes(name) || !uploads.some((d) => d.imported?.name === name),
  )
  return removedCompanies.length === state.removedCompanies.length ? state : { ...state, removedCompanies }
}

export function deskRoute(state: State, hash: string, lastId?: string): Route {
  const base = begin(state, hash, lastId)
  const [view, key, tab] = hash.replace(/^#/, '').split('/')
  if (view === 'tasks' || view === 'tracking')
    return { ...base, view: 'today', section: view === 'tasks' ? 'running' : 'rules' }
  if (view === 'today') return { ...base, view: 'today', section: key }
  if (view === 'season') return { ...base, view: 'dashboard' }
  if (view === 'dashboard' || view === 'files') {
    const section = analysisTool({ view, section: key })
    return section ? { ...base, view, section } : { ...base, view }
  }
  if (!view) return { ...base, view: 'dashboard' }
  if (view === 'companies' || view === 'chats') return { ...base, view }
  let decoded = ''
  try {
    decoded = decodeURIComponent(key || '')
  } catch {
    /* fall back to the index */
  }
  if (view === 'company') {
    const c = companies(state).find((c) => c.name === decoded)
    if (!c) return { ...base, view: 'companies' }
    return {
      view: 'company',
      id: c.owner.id,
      panel: c.owner.last,
      company: c.name,
      section: Object.hasOwn(sections, tab) ? tab : 'overview',
    }
  }
  if (view === 'assistant') {
    const list = conversations(state)
    const group = key ? list.find((g) => g.id === decoded) : list[0]
    return { ...base, view: 'assistant', thread: group?.id ?? 'new', id: group?.latest.owner ?? base.id }
  }
  return base
}
export function reviewEvent(p: Project, watchId: string, at: number) {
  const rule = p.watches.find((w) => w.id === watchId)
  const e = rule?.events.find((e) => e.at === at)
  if (!rule || !e || e.reviewed) return p
  const next = changeWatch(p, watchId, {
    events: rule.events.map((item) => (item === e ? { ...item, reviewed: true } : item)),
  })
  const { answer, probe } = reviewSignal(p, e)
  return record(next, '', answer, 'follow', undefined, probe)
}
export function setResolved(p: Project, watchId: string, at: number, resolved: boolean) {
  const rule = p.watches.find((w) => w.id === watchId)
  if (!rule) return p
  return changeWatch(p, watchId, {
    events: rule.events.map((e) => (e.at === at ? { ...e, seen: resolved } : e)),
  })
}
