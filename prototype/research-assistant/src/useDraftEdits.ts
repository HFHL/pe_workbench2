import { useRef } from 'react'
import { acceptEdit, applyEdit, proposeEdit, undoEdit, undoRequest, type Edit } from './draftEdit'
import type { Project } from './types'
import type { useWorkFocus } from './useWorkFocus'

type Work = ReturnType<typeof useWorkFocus>
type Callbacks = {
  save: (project: Project) => void
  reply: (question: string, answer: string, scope?: string, ref?: string) => void
  closeSource: () => void
  highlight: (field: string) => void
  returnToDraft: () => void
}

export function useDraftEdits(
  focus: Work,
  { save, reply, closeSource, highlight, returnToDraft }: Callbacks,
) {
  const previews = useRef(new Map<string, Edit>())
  const previous = useRef(new Map<string, Edit>())
  function remember(before: Project, after: Project) {
    if (before.draft === after.draft) return
    previews.current.delete(before.id)
    previous.current.set(before.id, {
      owner: before.id,
      before: before.draft,
      after: after.draft,
      field: 'body',
      start: 0,
      end: after.draft.body.length,
      structured: true,
    })
  }
  function editDraft(text: string) {
    const p = focus.draft
    if (!p) {
      if ((focus.version || focus.source) && /(?:精简|改成|润色|修改|替换|删掉|缩短)/.test(text)) {
        reply(
          text,
          focus.version
            ? '历史定稿只读。请先回到工作稿修改，定稿会保留。'
            : '资料原文只读。打开工作稿后可选取原文作为引用。',
        )
        return true
      }
      return false
    }
    const commit = (edit: Edit, message: string) => {
      const next = applyEdit(p, edit)
      if (next === p) {
        reply(text, '稿件或资料已经变化。请按最新内容重新发出修改要求。')
        return
      }
      previous.current.set(next.id, edit)
      save(next)
      closeSource()
      focus.setCursor({
        field: edit.field,
        start: edit.start,
        end: edit.end,
        value: edit.after[edit.field] ?? '',
      })
      focus.setReading(undefined)
      highlight(edit.field)
      returnToDraft()
      reply(text, message, undefined, edit.source?.ref)
    }
    if (undoRequest.test(text) && text !== '取消') {
      const edit = previous.current.get(p.id)
      if (!edit) {
        reply(text, '当前稿件没有可撤回的助理修改。手动编辑可用工具栏撤销。')
        return true
      }
      const next = undoEdit(p, edit)
      if (next === p) {
        reply(text, '这段内容已再次编辑，无法安全撤回，保留了你的修改。')
        return true
      }
      save(next)
      previous.current.delete(p.id)
      focus.clearSelection()
      highlight(edit.field)
      reply(text, '已撤回上一次助理修改，保留了你的手动编辑。')
      return true
    }
    const proposal = previews.current.get(p.id)
    if (proposal && acceptEdit.test(text)) {
      previews.current.delete(p.id)
      commit(proposal, '已采用预览内容，原定稿保留。可以说“撤销”。')
      return true
    }
    if (proposal && /^(?:算了|不用了|不要了|取消预览|不采用|保留原稿|取消)$/.test(text)) {
      previews.current.delete(p.id)
      reply(text, '已放弃预览，原稿不变。')
      return true
    }
    const result = proposeEdit(p, text, focus)
    if (!result) return false
    if (result.edit && !result.preview) {
      previews.current.delete(p.id)
      commit(result.edit, result.answer)
    } else {
      if (result.edit) previews.current.set(p.id, result.edit)
      reply(text, result.answer)
    }
    return true
  }
  return {
    editDraft,
    remember,
    resetEdits() {
      previews.current.clear()
      previous.current.clear()
    },
  }
}
