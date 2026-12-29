import { isQuestion, isNegative, unquoted } from '../intent.ts'

const dashboardTools = ['model', 'review'] as const
const fileTools = ['excel', 'book-review'] as const

export function analysisTool({ view, section }: { view: string; section?: string }) {
  if (!section) return
  if (view === 'dashboard') return dashboardTools.find((key) => key === section)
  if (view === 'files') return fileTools.find((key) => key === section)
}

export function analysisCommand(text: string) {
  if (isNegative(text) || isQuestion(text)) return
  const value = unquoted(text).replace(/[\s。！!]/g, '')
  if (/^(请|帮我)?(打开|进入)(Excel|工作簿|模型工作区|Excel工作区)$/i.test(value)) return 'excel'
}
