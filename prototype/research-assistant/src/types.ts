import type { ImportedModel } from './importedModel.ts'
export type Panel = 'analysis' | 'sources' | 'model' | 'draft' | 'follow' | 'versions' | 'notes' | 'job'
export type View =
  | 'dashboard'
  | 'companies'
  | 'chats'
  | 'company'
  | 'assistant'
  | 'files'
  | 'today'
  | 'library'
  | 'tracking'
  | 'tasks'
  | 'project'
  | 'memory'
export type Settings = {
  name: string
  focus: string
  format: '晨会稿' | '研究报告'
  preference: string
  quiet: boolean
}
export type Original = { id: string; name: string; size: number; at?: string | number }
export type Evidence = {
  original?: Original
  imported?: ImportedModel
  ref?: string
  entities?: string[]
  sample?: boolean
  snapshot?: boolean
  name: string
  location: string
  type: 'report' | 'sheet' | 'call' | 'local'
  text: string
  takeaway: string
  rows?: string[][]
  filename?: string
  local?: boolean
}
export type Model = { revenue: number; costs: number; tax: number; pe: number; shares: number; base: number }
export type Job = {
  title: string
  status: 'running' | 'paused' | 'done' | 'cancelled' | 'waiting'
  since: number
  elapsed: number
  // Only excerpts, manuscript text and reference keys. Never copy file binaries
  // or private notes into a background job.
  binding?: {
    owner: string
    version: string
    scope: string
    releases: number
    draft: Draft
    keys: string[]
    documentCount: number
    sources: number[]
    summary: string
  }
  result?: Pick<Draft, 'body' | 'sources'>
  decided?: string
  log: string[]
}
export type Turn = {
  findingId?: string
  question: string
  answer: string
  action?: Panel
  evidence?: number
  quarter?: number
  probe?: string
  at: number
}
export type Draft = {
  risk?: string
  checked?: number[]
  citations?: { source: number; quarter: number; location: string }[]
  // Positions in the append-only project evidence list at the time of this edit.
  sources: number[]
  title: string
  body: string
  questions: string
  analysis: string
  challenge: string
  scenario: string
  observation: string
  quote: string
  first: boolean
  comparison: string
  kind: Settings['format']
}
export type Release = { at: number; draft: Draft; refs: string[] }
export type WatchRule = {
  metric: string
  direction: 'lt' | 'gt'
  threshold: number
  weeks: number
  frequency: '每天' | '每周' | '每月'
  unit?: string
}
export type WatchEvent = {
  at: number
  value: number
  triggered: boolean
  // Kept as the completion flag for persisted v4 records. Opening a review is separate.
  seen: boolean
  reviewed?: boolean
  metric: string
  unit: string
  condition: string
}
export type Watch = WatchRule & {
  id: string
  enabled: boolean
  created: number
  events: WatchEvent[]
}
export type PersonalWork = {
  id: string
  owner: string
  start: number
  kind: 'framework' | 'model'
  due: number
}
export type PersonalStudy = {
  base: string
  matched: boolean
  tracking: boolean
  focus?: string
  jobs: PersonalWork[]
}
export type Project = {
  personal?: PersonalStudy
  editedAt?: number
  snapshotId?: string
  subjects?: string[]
  automatic?: boolean
  pinned?: boolean
  id: string
  name: string
  sector: string
  framework: string
  writing: string
  goal: string
  previous: string
  headline: string
  interpretation: string
  gap: string
  trigger: string
  docs: Evidence[]
  model: Model | null
  assumption: number
  draft: Draft
  past: Draft[]
  future: Draft[]
  notes: string[]
  releases: Release[]
  watches: Watch[]
  turns: Turn[]
  job: Job | null
  unread: boolean
  last: Panel
  created: number
}
export type Lens = 'margin' | 'share' | 'cash' | 'demand' | 'retention' | 'inventory' | 'moat' | 'overview'
export type Detail = {
  name: string
  ref: string
  excerpt: string
  value?: number
  before?: number
  metric?: string
}
export type Finding = {
  thread?: string
  id: string
  at: number
  kind: 'study' | 'clarify' | 'saved' | 'answer'
  owner?: string
  subjects: string[]
  topic: Lens
  focusQuestion?: string
  comparison?: string[]
  question: string
  files: string[]
  used: string[]
  title: string
  answer: string
  gap: string
  why: string
  rows: Detail[]
  previous?: string
  action?: Panel
  demo?: boolean
}
export type CompanySort = 'activity' | 'added' | 'name' | 'gainers' | 'decliners'
export type Filing = { companies: string[]; at: number }
export type ModelLink = {
  demoNotice?: import('./season/api.ts').Notice
  id: string
  version: string
  book: boolean
  evidence: Evidence[]
}
export type ReplyStep = { label: string; detail: string; failed?: boolean }
export type Dialogue = {
  opening?: string
  preparing?: string
  confirmed?: boolean
  calculation?: 'prepayments'
  trace?: { steps: ReplyStep[]; finished: number; elapsed: number }
  followUp?: 'games' | 'ads' | 'growth' | 'cash'
  owner?: string
  title?: string
  refs?: string[]
  notice?: 'model' | 'risk' | 'framework' | 'error' | 'news'
  event?: import('./personalEvidence.ts').EventId
  basis?: import('./personalEvidence.ts').Basis
  read?: boolean
  modelLink?: ModelLink
  id: string
  at: number
  question: string
  answer: string
  scope?: string
  ref?: string
}
export type State = {
  personal?: boolean
  discussing?: string
  dialogue?: Dialogue[]
  schema: 1
  companySort?: CompanySort
  removedCompanies?: string[]
  fileGroups?: Record<string, Filing>
  settings: Settings
  projects: Project[]
  entries?: Finding[]
  loose?: Evidence[]
  readCapitalChange?: boolean
}
export type EventRef = { p: Project; w: Watch; index: number; event: Watch['events'][number] }
