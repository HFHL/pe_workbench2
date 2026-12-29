import { originalsFor } from './viewer/originals.ts'
import type { Evidence, Filing, State } from './types.ts'

function originals(state: State) {
  const docs = new Map<string, Evidence>()
  for (const d of [...state.projects.flatMap((p) => p.docs), ...(state.loose ?? [])])
    if (d.ref && !docs.has(d.ref)) docs.set(d.ref, d)
  return docs
}

function namesOf(names: string[]) {
  return new Set(names.map((name) => name.trim()).filter((name) => name && name !== '未知'))
}

export function filedUnder(state: State, doc: Evidence) {
  return [...namesOf(state.fileGroups?.[doc.ref!]?.companies ?? doc.entities ?? [])]
}

// Filing supplies missing context. It never transfers a known issuer's figures
// to another company, including disclosures uploaded as ordinary spreadsheets.
export function catalog(state: State): Evidence[] {
  return [...originals(state).values()].map((doc) =>
    state.fileGroups?.[doc.ref!] && !namesOf(doc.entities ?? []).size
      ? { ...doc, entities: filedUnder(state, doc) }
      : doc,
  )
}

// Analysis sees the current grouping. Attaching a source to a draft must not
// make that grouping permanent, even when the last archive copy is consumed.
export function projectSources(state: State, docs: Evidence[]) {
  if (!docs.some((d) => state.fileGroups?.[d.ref!])) return docs
  const stored = originals(state)
  return docs.map((doc) => {
    const source = doc.ref && state.fileGroups?.[doc.ref] && stored.get(doc.ref)
    if (!source) return doc
    return source.entities ? source : { ...source, entities: [] }
  })
}

export function originalIssuer(doc: Evidence, group: string) {
  const companies = namesOf(doc.entities ?? [])
  if (companies.size && !companies.has(group)) return [...companies].join('、')
}

export function setFiling(state: State, ref: string, filing?: Filing): State {
  const fileGroups = { ...state.fileGroups }
  if (filing) fileGroups[ref] = filing
  else delete fileGroups[ref]
  return { ...state, fileGroups }
}

function destinations(state: State, docs: Evidence[]) {
  return namesOf([
    ...state.projects.flatMap((p) => p.subjects ?? [p.name]),
    ...docs.flatMap((d) => d.entities ?? []),
    ...docs.flatMap((d) => state.fileGroups?.[d.ref!]?.companies ?? []),
  ])
}

// Empty string denotes 未知. A shared document keeps its other links unless
// the user explicitly moves it to 未知.
export function moveFile(state: State, ref: string, from: string, to: string, at = Date.now()) {
  if (from === to) return state
  const docs = originals(state)
  const doc = docs.get(ref)
  if (!doc || (to && !destinations(state, [...docs.values()]).has(to))) return state
  const current = filedUnder(state, doc)
  if (from ? !current.includes(from) : current.length > 0) return state
  const companies = to ? [...new Set([...current.filter((n) => n !== from), to])] : []
  return setFiling(state, ref, { companies, at })
}

export function fileGroups(state: State, filter = '全部', query = '') {
  const docs = [...originals(state).values()]
  const groups = new Map<string, Evidence[]>()
  for (const name of destinations(state, docs)) groups.set(name, [])
  groups.set('', [])
  const needle = query.trim().toLowerCase()
  const archived = new Set(state.loose?.map((d) => d.ref))
  const recent = [...(state.entries ?? [])].reverse().flatMap((f) => f.files)
  const order = new Map([...new Set(recent)].map((ref, i) => [ref, i]))
  const rank = (doc: Evidence) => order.get(doc.ref!) ?? recent.length
  for (const doc of docs.sort((a, b) => rank(a) - rank(b))) {
    if (filter === '我上传的' && !doc.local) continue
    if (filter === '仅存档' && !archived.has(doc.ref)) continue
    const names = filedUnder(state, doc)
    const matched =
      !needle ||
      [doc.name, doc.text, doc.location, ...originalsFor(doc).map((f) => f.name)].some((v) =>
        v.toLowerCase().includes(needle),
      )
    for (const name of names.length ? names : ['']) {
      if (matched || (name || '未知').toLowerCase().includes(needle)) groups.get(name)!.push(doc)
    }
  }
  // Surface unclassified uploads first, but keep an empty drop target at the end.
  const unknown = { name: '', docs: groups.get('')! }
  groups.delete('')
  const result = [...groups].map(([name, docs]) => ({ name, docs }))
  return unknown.docs.length ? [unknown, ...result] : [...result, unknown]
}
