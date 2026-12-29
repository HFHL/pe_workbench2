import type { Original } from '../types.ts'
// All numeric input and formula values use Excel units (91% = 0.91).
export type Inputs = Record<string, number>
export type Source = {
  original?: Original
  kind: 'fact' | 'assumption'
  label: string
  location: string
  excerpt: string
}
export type Change = {
  ref: string
  label: string
  optional?: boolean
  before: number
  after: number
  unit?: string
  sources: Source[]
}
export type Result = {
  valid: boolean
  error?: string
  target?: number
  balance?: number
  outputs: { label: string; ref: string; value: number; unit?: string }[]
}
export type Case = {
  id: string
  name: string
  period: string
  code: string
  demo: boolean
  title: string
  currency: string
  initial: Inputs
  changes: Change[]
  goal?: string
  noticeId?: string
  stillValid?: () => boolean
  baseVersion?: string
  calculate: (inputs: Inputs) => Result
}
export type Notice = {
  id: string
  name: string
  code: string
  period: string
  demo: boolean
  sources: Source[]
  facts: { label: string; value: number; unit: string; source: Source }[]
}
export type ReviewProps = {
  initialVersion?: string
  model: Case
  onInputs: (inputs: Inputs, version: string) => void
  onInspect: (ref: string) => void
  onSource: (source: Source) => void
  onDone: () => void
}
export type BookProps = {
  stale?: boolean
  onFile?: (file: File) => void
  onDirty?: () => void
  file?: File
  initialSheet?: string
  notice?: Notice
  inspect?: { ref: string; id: number }
  command?: { text: string; id: number }
  onReply?: (text: string) => void
  onSelection?: (ref: string) => void
  onModel?: (model: Case) => void
  onReview: (model: Case) => void
  confirmed?: { id: string; inputs: Inputs; version: string }
}
