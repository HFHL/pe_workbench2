import { useEffect, useLayoutEffect, useState } from 'react'
import { sections } from './board'
import { cursorText, fieldName, versionLabel, type Cursor, type Reading } from './workFocus'
import type { Evidence, Project } from './types'
import type { Route } from './workspace'
import { routeHash } from './workspace'

export function useWorkFocus(route: Route, p: Project, source?: Evidence, comparison?: string) {
  const [cursor, setCursor] = useState<Cursor>()
  const [reading, setReading] = useState<Reading>()
  const [revision, setRevision] = useState<number>()
  const page = routeHash(route)
  const draft = !comparison && route.view === 'project' && route.panel === 'draft' ? p : undefined
  const privateView = route.view === 'memory' || (route.view === 'project' && route.panel === 'notes')
  const release =
    route.view === 'project' && route.panel === 'versions' ? (revision ?? p.releases.length - 1) : undefined
  const version = !comparison && release != null ? p.releases[release]?.draft : undefined
  useLayoutEffect(() => {
    setCursor(undefined)
    setRevision(undefined)
  }, [page])
  useLayoutEffect(() => {
    setReading(undefined)
  }, [page, source?.ref, release, comparison])
  useEffect(() => {
    // Focus moving into the composer collapses a native selection. Keep the last
    // selection from the *visible* work page, never the chat, notes or dialogs.
    if (privateView && !source) return
    function capture() {
      const sel = window.getSelection()
      if (!sel?.rangeCount || sel.isCollapsed) return
      const node = sel.getRangeAt(0).commonAncestorContainer
      const el = node instanceof Element ? node : node.parentElement
      if (
        !el?.closest(
          source ? '.work-source .raw-source' : comparison ? '.work-comparison' : '.work-content',
        ) ||
        el.closest('textarea,input,[inert],.note,.editor')
      )
        return
      const text = sel.toString().trim()
      if (text) setReading({ text, source })
    }
    document.addEventListener('selectionchange', capture)
    return () => document.removeEventListener('selectionchange', capture)
  }, [source, privateView, comparison])

  const editor =
    cursor &&
    draft &&
    (draft.draft.kind === '研究报告' || !['analysis', 'challenge'].includes(cursor.field)) &&
    cursor.value === draft.draft[cursor.field]
      ? cursor
      : undefined
  const selected = editor && cursorText(editor, p.draft)
  const doc = reading?.source ?? source
  const company = route.view === 'company' ? route.company : route.view === 'project' ? p.name : undefined
  const editing = draft
    ? [p.name, p.draft.kind, versionLabel(p), editor && fieldName(editor)].filter(Boolean).join(' · ')
    : ''
  const section = route.view === 'company' ? sections[route.section as keyof typeof sections] : ''
  const title =
    editing ||
    (version ? p.name + ' · 定稿 V' + (release! + 1) : '') ||
    (section ? company + ' · ' + section : '')
  const location =
    reading?.location ||
    (reading
      ? '已选 ' + reading.text.length + ' 字'
      : !doc && selected
        ? '已选 ' + selected.length + ' 字'
        : '')
  const label = [doc?.name || comparison || title, location, doc && editing ? '编辑 ' + editing : '']
    .filter(Boolean)
    .join(' · ')
  return {
    draft,
    cursor: editor,
    doc,
    source,
    reading,
    company,
    version,
    versionIndex: version ? release : undefined,
    label,
    setCursor,
    setReading,
    setRevision,
    clearSelection() {
      setCursor(undefined)
      setReading(undefined)
      window.getSelection()?.removeAllRanges()
    },
  }
}
