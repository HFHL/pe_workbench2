import { test } from 'node:test'
import assert from 'node:assert/strict'
import { modelState } from '../src/companyModels.ts'
import { applyEdit, proposeEdit, undoEdit } from '../src/draftEdit.ts'
import { revise, finalize, memoText } from '../src/core.ts'

const example = (body) => revise(modelState().projects[0], { body })
function cursor(p, select) {
  const value = p.draft.body
  const start = value.indexOf(select)
  return { cursor: { field: 'body', value, start, end: start + select.length } }
}
test('exact range, safe rejection on stale selection, duplicate and unrelated target', () => {
  const p = example('阶段一。待核实。待核实。')
  const { edit } = proposeEdit(p, '改成“已核实”', cursor(p, '待核实'))
  const next = applyEdit(p, edit)
  assert.equal(next.draft.body, '阶段一。已核实。待核实。')
  assert.equal(applyEdit(next, edit), next)
  assert.equal(proposeEdit(p, '把“待核实”替换为“安全”', {}).edit, undefined)
  assert.equal(proposeEdit(next, '改成“旧内容”', cursor(p, '阶段一')).edit, undefined)
  assert.equal(proposeEdit(p, '不要把正文改成这样', {}).edit, undefined)
  assert.equal(proposeEdit(p, '如果把正文改成这样会更好吗', {}).edit, undefined)
  assert.equal(proposeEdit(p, '标题改成“完全替换”', cursor(p, '待核实')).edit.after.body, p.draft.body)
})

test('keep selected manual sentences or the last two, preserve numeric and negative language', () => {
  const p = example('总体而言，收入未增长 12%。总体而言，我的第一句。我的第二句。')
  const kept = '总体而言，我的第一句。我的第二句。'
  const a = proposeEdit(p, '保持选中内容不变，其他部分精简', cursor(p, kept))
  const b = proposeEdit(p, '精简全文，保留最后两句', {})
  assert.equal(a.edit?.after.body, '收入未增长 12%。' + kept)
  assert.equal(b.edit?.after.body, a.edit?.after.body)
  assert.equal(proposeEdit(p, '这段如何润色？', cursor(p, kept)).preview, true)
})

test('undo maps a local change across edits elsewhere and refuses overlapping rewrites', () => {
  const p = example('我写的开头。待讨论。最后一句。')
  const { edit } = proposeEdit(p, '改成“已确认”', cursor(p, '待讨论'))
  const next = applyEdit(p, edit)
  const manual = revise(next, { body: '我手改的开头。已确认。最后一句。' })
  assert.equal(undoEdit(manual, edit).draft.body, '我手改的开头。待讨论。最后一句。')
  const overlap = revise(next, { body: '原话。由我另外确认。最后一句。' })
  assert.equal(undoEdit(overlap, edit), overlap)
})

test('a foreign quotation requires explicit comparison and leaves prior source and release intact', () => {
  const p = finalize(example('我的分析。'))
  const doc = {
    name: '另一家公司访谈',
    entities: ['南辰精密'],
    location: '第 3 页',
    text: '去年新增订单',
    ref: 'other-doc',
    type: 'report',
  }
  assert.equal(proposeEdit(p, '引用到当前稿件', { doc }).edit, undefined)
  const { edit } = proposeEdit(p, '作为对比写进当前稿件的风险提示', { doc })
  const changed = applyEdit(p, edit)
  assert.equal(changed.docs.at(-1).ref, doc.ref)
  assert.ok(memoText(changed).includes(doc.text))
  assert.deepEqual(changed.releases, p.releases)
  assert.deepEqual(changed.docs.at(-1), doc)
  assert.deepEqual(undoEdit(changed, edit).draft, p.draft)
})

test('scoped replacement locates a sentence, paragraph or quote, and ambiguous scope never replaces everything', () => {
  const p = example('保留开头。待修改。保留尾部。\n另段。\n还有一段。')
  for (const [text, expected] of [
    ['把正文第二句改成‘只改中间。’', '保留开头。只改中间。保留尾部。\n另段。\n还有一段。'],
    ['请把正文中‘待修改’改成‘已修改’', '保留开头。已修改。保留尾部。\n另段。\n还有一段。'],
    ['把正文第2段改为“另一段。”', '保留开头。待修改。保留尾部。\n另一段。\n还有一段。'],
    ["把正文的'另段'替换成'第二段'", '保留开头。待修改。保留尾部。\n第二段。\n还有一段。'],
  ]) {
    assert.equal(proposeEdit(p, text)?.edit?.after.body, expected, text)
  }
  for (const instruction of [
    '把正文第十句改成‘新的’',
    '把正文第二行前半句改成‘新的’',
    '将正文开头一小部分改成“新的”',
    '把正文中「没写过」改成“新的”',
    '把正文中的这句话改成‘新的’',
    '把正文里待修改改为已修改',
  ]) {
    assert.equal(proposeEdit(p, instruction)?.edit, undefined, instruction)
  }
})
test('quoted text containing verbs stays literal and cannot trigger another instruction', () => {
  const p = example('保留原文。')
  for (const replacement of [
    '追加风险',
    '补一句说明',
    '精简这段',
    '更专业',
    '请帮我写入风险提示',
    '改为“增持”',
    '未来会不会更好？',
  ]) {
    const edit = proposeEdit(p, '标题改成‘' + replacement + '’').edit
    assert.equal(edit?.after.title, replacement)
    assert.equal(edit?.after.body, p.draft.body)
  }
  const same = example('开篇。追加风险。末尾。')
  assert.equal(
    proposeEdit(same, '把正文中的“追加风险”改成“请继续核对”').edit?.after.body,
    '开篇。请继续核对。末尾。',
  )
})
