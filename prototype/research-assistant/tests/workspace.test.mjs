import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initialState, sample } from '../src/examples.ts'
import { currentRelease, finalize, memoText, undo, redo, resumeJob, progressJob, revise } from '../src/core.ts'
import {
  workspaceStart,
  inboxRows,
  changeInline,
  setQuestion,
  checkQuestion,
  findExcerpt,
  pinProject,
  visibleProjects,
  scenarioChoices,
  sourceTurn,
} from '../src/workspace.ts'

const lead = () => initialState().projects[0]
test('the root opens actual work and remembers the last project without breaking old links', () => {
  const s = initialState()
  assert.deepEqual(workspaceStart(s, ''), { view: 'project', id: 'cheng', panel: 'draft' })
  assert.equal(workspaceStart(s, '#today').view, 'today')
  assert.equal(workspaceStart(s, '#project/cheng/notes').panel, 'notes')
  assert.equal(workspaceStart(s, '', 'lichuan').id, 'lichuan')
  assert.equal(workspaceStart(s, '', 'lichuan').panel, 'job')
  assert.equal(workspaceStart(s, '', 'missing').id, 'cheng')
  assert.equal(workspaceStart(s, '#project/cheng/wrong').panel, 'draft')
})
test('inbox merges real decisions and alerts without counting a running task as a decision', () => {
  const s = initialState()
  assert.deepEqual(
    inboxRows(s).map((item) => item.kind),
    ['decision', 'signal'],
  )
  s.projects[1] = resumeJob(s.projects[1], 1, '合同金额 · 93%')
  assert.deepEqual(
    inboxRows(s).map((item) => item.kind),
    ['signal'],
  )
  s.projects[1] = progressJob(s.projects[1], 40000)
  assert.deepEqual(
    inboxRows(s).map((item) => item.kind),
    ['result', 'signal'],
  )
  s.projects[2].watches[0].events[0].seen = true
  assert.equal(inboxRows(s).length, 1)
})
test('several keystrokes in a single field are one undoable transaction, independently of navigation', () => {
  const p = finalize(lead(), 10)
  const a = changeInline(p, { body: 'A' })
  const b = changeInline(a, { body: 'AB' }, a.draft)
  const c = changeInline(b, { body: 'ABC' }, b.draft)
  assert.equal(currentRelease(c), false)
  assert.equal(c.past.length, 1)
  assert.deepEqual(undo(c).draft, p.draft)
  assert.deepEqual(redo(undo(c)).draft, c.draft)
  assert.deepEqual(c.releases, p.releases)
  const concurrent = revise(c, { comparison: '来自助理的补充' })
  const result = changeInline(concurrent, { body: '下一轮' }, c.draft)
  assert.equal(undo(result).draft.body, 'ABC')
  assert.equal(result.draft.comparison, '来自助理的补充')
})
test('question edits, completion and deletion survive versions without changing the old manuscript', () => {
  const p = finalize(lead(), 1)
  const q = setQuestion(p, 2, '新订单的定价是否有变化？')
  const done = checkQuestion(q, 2)
  assert.ok(memoText(done).includes('已核实'))
  assert.ok(memoText(done).includes('新订单的定价'))
  assert.equal(currentRelease(done), false)
  assert.ok(!p.releases[0].draft.questions.includes('定价'))
  const renamed = setQuestion(done, 2, '合约价有没有变化？')
  assert.ok(!memoText(renamed).includes('已核实'))
  assert.equal(setQuestion(renamed, 2, '').draft.questions, p.draft.questions)
  assert.deepEqual(undo(done).draft, q.draft)
})
test('pins affect ordering only and can be reversed', () => {
  const s = initialState()
  s.projects[2] = pinProject(s.projects[2])
  assert.equal(visibleProjects(s)[0].id, 'qihai')
  assert.equal(s.projects[0].id, 'cheng')
  s.projects[2] = pinProject(s.projects[2])
  assert.equal(visibleProjects(s)[0].id, 'cheng')
})
test('a question attached to a source stays grounded in that source and never mutates the draft', () => {
  const p = lead(),
    d = {
      name: '补充材料',
      type: 'local',
      local: true,
      location: '第二页',
      text: '第一段。\n客户预付比例增加到 40%，同比多了 3 个百分点。\n原材料暂无变化。',
      takeaway: '请核实',
    }
  p.docs.push(d)
  const q = sourceTurn(p, 4, '客户预付有变化吗？')
  assert.match(q.turns.at(-1).answer, /40%/)
  assert.equal(q.turns.at(-1).evidence, 4)
  assert.equal(q.draft, p.draft)
  assert.equal(sourceTurn(p, 400, '试试'), p)
  assert.match(findExcerpt(d, '客户预付'), /^客户预付/)
  assert.ok(!q.turns.at(-1).answer.includes('29%'))
})
test('scenario choices respect the editable model and remain within the valid domain', () => {
  assert.deepEqual(scenarioChoices(lead().model), [29, 30, 32])
  assert.deepEqual(scenarioChoices(null), [])
  const near = scenarioChoices({ ...lead().model, costs: 31.9, base: 32 })
  assert.equal(new Set(near).size, near.length)
  assert.ok(near.every((x) => x > 31.9 && x <= 100))
  assert.equal(sample().draft.kind, '研究报告')
})

test('linked quarter survives a source question and an excerpt without changing an older version', async () => {
  const { marginContext, insertMetric } = await import('../src/workspace.ts')
  const p = finalize(lead(), 1)
  assert.equal(marginContext(p, 0, 4).label, '今年 Q3 实际毛利率')
  assert.equal(marginContext(p, 1, 2).value, '31.5%')
  assert.equal(marginContext(p, 1, 4).location, '盈利预测 · H29')
  assert.equal(marginContext(initialState().projects[1], 1, 1), undefined)
  const a = sourceTurn(p, 1, '这个季度原来预估多少？', 2)
  assert.match(a.turns.at(-1).answer, /今年 Q1 模型预期毛利率为 31.5%/)
  assert.equal(a.turns.at(-1).quarter, 2)
  const b = insertMetric(a, 1, 2)
  assert.match(b.draft.body, /今年 Q1 模型预期毛利率为 31.5%/)
  assert.equal(insertMetric(b, 1, 2), b)
  assert.equal(b.releases[0].draft.body, p.draft.body)
  assert.equal(undo(b).draft.body, p.draft.body)
})

test('search matches file contents and the citation toggle changes the reference list only', async () => {
  const { filterDocs, toggleCitation } = await import('../src/workspace.ts')
  const p = finalize(lead(), 1)
  assert.deepEqual(
    filterDocs(p, '  H29 ', false).map((e) => e.i),
    [1],
  )
  assert.deepEqual(
    filterDocs(p, '新产线', true).map((e) => e.i),
    [2],
  )
  const q = toggleCitation(p, 2)
  assert.equal(filterDocs(q, '新产线', true).length, 0)
  assert.equal(q.draft.body, p.draft.body)
  assert.deepEqual(q.releases[0].refs, p.releases[0].refs)
  assert.equal(q.docs, p.docs)
  assert.ok(!memoText(q).includes('三季度业绩会纪要'))
  assert.equal(undo(q).draft, p.draft)
  assert.equal(currentRelease(toggleCitation(q, 2)), true)
  assert.equal(toggleCitation(q, 900), q)
})
test('a question on a single spreadsheet cell gives the requested period without a different forecast', () => {
  const q = sourceTurn(lead(), 1, '原来预估多少？', 2)
  const turn = q.turns.at(-1)
  assert.match(turn.answer, /F29/)
  assert.match(turn.answer, /31.5%/)
  assert.doesNotMatch(turn.answer, /H29|32%/)
})

test('editing a valuation input recalculates the working copy, without changing a release or source data', async () => {
  const { updateAssumption } = await import('../src/workspace.ts')
  const { adopt } = await import('../src/core.ts')
  const p = finalize(adopt(lead()), 1)
  const q = updateAssumption(p, 'pe', 20)
  assert.equal(q.model.pe, 20)
  assert.equal(q.docs, p.docs)
  assert.ok(currentRelease(q))
  assert.match(adopt(q).draft.scenario, /¥24.00/)
  assert.match(q.draft.scenario, /¥30.00/)
  assert.equal(updateAssumption(q, 'shares', 0), null)
  assert.equal(updateAssumption(q, 'tax', 100), null)
  assert.equal(updateAssumption(q, 'costs', 32), null)
  assert.equal(updateAssumption(q, 'assumption', 1), null)
  assert.equal(updateAssumption(q, 'costs', 31).assumption, 32)
  assert.equal(updateAssumption(q, 'assumption', 30.5).assumption, 30.5)
})

test('restore replaces optional fields, including a missing check list after a storage round trip', async () => {
  const { restore } = await import('../src/core.ts')
  const initial = finalize(lead(), 1)
  const checked = checkQuestion(initial, 0)
  const p = JSON.parse(JSON.stringify(checked))
  const prior = restore(p, 0)
  assert.deepEqual(prior.draft, initial.draft)
  assert.doesNotMatch(memoText(prior), /已核实/)
  assert.ok(currentRelease(prior))
  assert.deepEqual(undo(prior).draft, checked.draft)
  assert.deepEqual(redo(undo(prior)).draft, prior.draft)
})
test('explicit version export uses the selected snapshot and excludes newer work and private content', async () => {
  const { versionForExport } = await import('../src/core.ts')
  const v1 = finalize(lead(), 1)
  const v2 = finalize(checkQuestion(revise(v1, { title: 'V2 title' }), 1), 2)
  const editing = revise(v2, { title: 'Work in progress' })
  const delivered = versionForExport(editing, 0)
  assert.equal(delivered.releases.length, 1)
  assert.equal(memoText(delivered), memoText(v1))
  assert.equal(delivered.model, null)
  assert.equal(currentRelease(delivered), true)
  assert.ok(memoText(versionForExport(editing, 1)).includes('V2 title'))
  assert.equal(editing.draft.title, 'Work in progress')
})
test('an excerpt and its citation are independently restored without duplicating any text', async () => {
  const { includeExcerpt } = await import('../src/core.ts')
  const { toggleCitation, insertMetric } = await import('../src/workspace.ts')
  for (const include of [(p) => includeExcerpt(p, 1), (p) => insertMetric(p, 1, 2)]) {
    const once = include(lead())
    const twice = include(toggleCitation(once, 1))
    assert.equal(twice.draft.body, once.draft.body)
    assert.equal(memoText(twice), memoText(once))
    assert.equal(include(twice), twice)
  }
})
test('citations follow all selected quarters in both manuscript and export', async () => {
  const { insertMetric } = await import('../src/workspace.ts')
  const { refs } = await import('../src/core.ts')
  const q = insertMetric(lead(), 1, 2)
  assert.ok(refs(q).some((t) => t.includes('F29')))
  assert.ok(!refs(q).some((t) => t.includes('H29')))
  const two = finalize(insertMetric(q, 1, 3))
  assert.equal(two.releases[0].refs.filter((t) => t.includes('估值模型')).length, 2)
  assert.match(memoText(two).split('资料来源').at(-1), /F29.*\n.*G29/)
})
test('a pending project still exposes redo if its first manuscript edit was undone', async () => {
  const { isPreparing, toggleCitation } = await import('../src/workspace.ts')
  const initial = initialState().projects[1]
  assert.ok(isPreparing(initial))
  const modified = toggleCitation(initial, 0)
  assert.equal(isPreparing(modified), false)
  assert.equal(isPreparing(undo(modified)), false)
})
test('a root history entry keeps its initial project even if the latest project changes', async () => {
  const { routeHash } = await import('../src/workspace.ts')
  const s = initialState()
  const entry = workspaceStart(s, '', 'cheng')
  assert.equal(routeHash(entry), '#project/cheng/draft')
  assert.deepEqual(workspaceStart(s, routeHash(entry), 'lichuan'), entry)
})
