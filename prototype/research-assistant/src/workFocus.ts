import type { Draft, Evidence, Project } from './types.ts'
import { currentRelease } from './core.ts'
import { findExcerpt } from './workspace.ts'

export const fieldLabels = {
  title: '稿件标题',
  body: '当前判断',
  questions: '追问',
  risk: '风险提示',
  analysis: '研究分析',
  challenge: '反面证据与验证条件',
  scenario: '情景测算',
  quote: '管理层原话',
  observation: '跟踪复核',
  comparison: '同期对比',
}
export type TextField = keyof typeof fieldLabels
export type Cursor = { field: TextField; start: number; end: number; value: string }
export type Reading = { text: string; location?: string; source?: Evidence }

export function questionAt(cursor: Cursor) {
  return cursor.value.slice(0, cursor.start).split('\n').length - 1
}
export function fieldName(cursor: Cursor) {
  return cursor.field === 'questions' ? '追问 ' + (questionAt(cursor) + 1) : fieldLabels[cursor.field]
}

export function cursorText(cursor: Cursor, draft: Draft) {
  if (cursor.value !== (draft[cursor.field] ?? '')) return ''
  return cursor.value.slice(cursor.start, cursor.end)
}

export function cellReading(doc: Evidence, row: number, column: number): Reading | undefined {
  const values = doc.rows?.[row]
  const heading = doc.rows?.[0]
  if (!values || !heading || !values[column]) return
  const coordinate = values.find((v) => /(?:^|!)[A-Z]{1,3}\d{1,7}(?:$|\s)/.test(v))
  const label = [values[0], column > 0 ? heading[column] : '', coordinate].filter(Boolean)
  return {
    source: doc,
    location: [...new Set(label)].join(' · '),
    text: values
      .slice(1)
      .map((v, i) => [heading[i + 1], v].filter(Boolean).join(' '))
      .join('，'),
  }
}

export function versionLabel(p: Project) {
  return currentRelease(p)
    ? '定稿 V' + p.releases.length
    : p.releases.length
      ? '草稿 · 基于 V' + p.releases.length
      : '草稿'
}

type Focus = {
  description: string
  draft?: Project
  cursor?: Cursor
  reading?: Reading
  doc?: Evidence
  company?: string
  version?: Draft
}

// Read-only answers are deliberately separate from instructions that can change a draft.
export function readFocus(text: string, focus: Focus) {
  const { doc, draft, cursor, reading, version } = focus
  if (
    /我(现在|当前|正在)?(在|正在)?(看|查看|编辑|打开|读)(的|着)?(是)?(什么|哪)|当前(页面|文件|文档|公司|标的|位置|上下文)(是|叫)?(什么|哪)|这(家|个)(公司|标的)(是谁|是哪个|叫什么)/.test(
      text,
    )
  ) {
    return (
      '你正在查看' + focus.description + '。' + (draft ? '编辑目标是《' + draft.draft.title + '》。' : '')
    )
  }
  const pointed =
    /这(一)?(天|个|处|里|段|份|句|条|些|张|版|行|列|页|项)|选中|所选|刚(才)?改|光标|这数|这个数|来源|来[自源]|出自|解释|依据|概括|总结|核对|读一下|为什么|什么内容|怎么来的|怎么算/.test(
      text,
    )
  if (
    !pointed ||
    /打开|切换|生成|写进|写入|改成|替换|添加|补进|加入|移到|移入|更新模型|帮我改|导出|提醒|跟踪|撤销/.test(
      text,
    )
  )
    return
  if (reading?.location) {
    const d = reading.source
    return [reading.location + '。' + reading.text, d && '来源：' + d.name + ' · ' + d.location, d?.takeaway]
      .filter(Boolean)
      .join('\n')
  }
  if (doc) {
    const excerpt = reading?.text || findExcerpt(doc, text)
    return '《' + doc.name + '》 · ' + doc.location + '\n' + excerpt + '\n' + doc.takeaway
  }
  if (reading) return focus.description + '\n' + reading.text
  if (version)
    return focus.description + '\n' + version.title + '\n' + findExcerpt({ text: version.body }, text)
  if (!draft) return
  const d = draft.draft
  const field = cursor?.field ?? 'body'
  const selected = cursor && cursorText(cursor, d)
  if (!selected && /选中|所选/.test(text)) return '当前没有选中文字。选中要核对的内容后直接问我。'
  if (
    !selected &&
    !/这(一)?(段|句|篇|份|版|条追问)|光标|刚(才)?改|稿件|工作稿|正文|当前判断|这一节/.test(text)
  )
    return
  const current =
    selected ||
    (cursor && field === 'questions' ? d.questions.split('\n')[questionAt(cursor)] : d[field]) ||
    ''
  if (/改了什么|改动|哪[里些]变|和上[一版]|和之前|改前/.test(text)) {
    const before = draft.past
      .slice()
      .reverse()
      .find((old) => old[field] !== d[field])
    return before ? '上次：' + before[field] + '\n现在：' + d[field] : '这一节还没有更早的修改记录。'
  }
  const citations = /证据|来源|依据|出自|为什么/.test(text)
    ? '\n稿件引用：' +
      (d.sources
        .map((i) => draft.docs[i]?.name)
        .filter(Boolean)
        .join('、') || '暂无。') +
      ' 需逐条核对原文。'
    : ''
  return (
    fieldLabels[field] +
    ' · ' +
    (selected ? '选中内容' : '当前正文') +
    '\n' +
    current.slice(0, 1200) +
    (current.length > 1200 ? '…' : '') +
    citations
  )
}
