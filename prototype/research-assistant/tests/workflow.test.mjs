import test from 'node:test'
import assert from 'node:assert/strict'
import { initialState, sample, newProject } from '../src/examples.ts'
import {
  runCommand,
  valueOf,
  memoText,
  revise,
  undo,
  redo,
  finalize,
  startJob,
  progressJob,
  pauseJob,
  resumeJob,
  addWatch,
  previewWatch,
  addNote,
  scenarioLine,
  restore,
  adopt,
  changeSettings,
  update,
  validateModel,
  makeModel,
  cancelJob,
} from '../src/domain.ts'

const fresh = () => initialState().projects[0]
const ask = (p, q) => runCommand(p, q, initialState().settings).project

test('the morning question refers back to the prior thesis and stays out of private notes', () => {
  let p = ask(fresh(), '这 3 个百分点会推翻我上次的判断吗？还缺什么证据？')
  assert.match(p.turns.at(-1).answer, /需求/)
  assert.match(p.turns.at(-1).answer, /良率/)
  assert.equal(p.notes.length, 0)
  assert.deepEqual(p.draft, fresh().draft)
})
test('scenario recalculates the copy at different assumptions without touching actuals or original model', () => {
  let p = fresh()
  assert.equal(valueOf(p.model, 32), 36)
  p = ask(p, '如果明年毛利率只有 30%，估值会怎样？')
  assert.equal(p.assumption, 30)
  assert.equal(valueOf(p.model, p.assumption), 30)
  assert.equal(p.model.base, 32)
  assert.deepEqual(p.docs, fresh().docs)
  assert.equal(p.draft.scenario, '')
  p = adopt(p)
  assert.match(p.draft.scenario, /30%/)
  assert.ok(scenarioLine(p).includes('36.00'))
  assert.equal(validateModel({ ...p.model, shares: 0 }), false)
})
test('only public content travels to a finalized release, including a chosen scenario and quote', () => {
  let p = addNote(fresh(), '不可对外的想法')
  p = ask(p, '请加上管理层原话')
  p = ask(p, '把追问放在前面')
  const v1 = finalize(p, 10)
  assert.equal(v1.releases.length, 1)
  assert.equal(finalize(v1, 15).releases.length, 1)
  const txt = memoText(v1)
  assert.ok(!txt.includes('不可对外'))
  assert.match(txt, /单位成本回落/)
  assert.ok(txt.indexOf('晨会追问') < txt.indexOf(p.draft.body))
  const v2 = finalize(revise(v1, { title: '需要复核的新标题' }), 20)
  assert.equal(v2.releases.at(-1).draft.title, '需要复核的新标题')
  assert.notEqual(v2.releases[0].draft.title, v2.draft.title)
  assert.deepEqual(restore(v2, 0).draft, v1.draft)
})
test('undo, redo and saving without differences preserve the right revision', () => {
  const p = fresh(),
    q = revise(p, { title: '新的判断' }),
    old = undo(q)
  assert.equal(redo(revise(old, { ...old.draft })).draft.title, q.draft.title)
  assert.equal(redo(revise(old, { title: '再修订' })).draft.title, '再修订')
})
test('a freeform or negative instruction cannot corrupt a draft or notes', () => {
  for (const command of ['不要加上管理层原话', '你觉得怎么样？', '清空数据', '先不要把测算写入晨会稿']) {
    const p = ask(fresh(), command)
    assert.deepEqual(p.draft, fresh().draft)
    assert.deepEqual(p.notes, [])
    assert.ok(p.turns.at(-1).answer)
  }
})
test('projects, memory and human decisions stay scoped', () => {
  const s = initialState(),
    next = changeSettings(s, { focus: '核对经营现金流' })
  const p = newProject('同舟数据', '按上次框架研究', [], next.settings, 'local1')
  assert.match(p.framework, /经营现金流/)
  const x = update(s, addNote(s.projects[0], '私人的想法'))
  assert.equal(x.projects[1], s.projects[1])
  assert.equal(s.projects[0].notes.length, 0)
  assert.equal(p.docs.length, 0)
  assert.equal(p.model, null)
})
test('background tasks resume across navigation and reload only when enough time has elapsed', () => {
  const p = startJob(sample(), '研究商业模式', 1000)
  const halfway = progressJob(p, 5500)
  assert.equal(halfway.job.status, 'running')
  const paused = pauseJob(halfway, 6000)
  assert.deepEqual(progressJob(paused, 40000), paused)
  const resumed = resumeJob(paused, 40000)
  const done = progressJob(JSON.parse(JSON.stringify(resumed)), 90000)
  assert.equal(done.job.status, 'done')
  assert.equal(progressJob(done, 100000), done)
  assert.equal(progressJob(cancelJob(p), 90000).job.status, 'cancelled')
})
test('watch thresholds, pause and simulation respect the original evidence and draft', () => {
  const orig = fresh()
  const p = addWatch(
    orig,
    { metric: '新产线良率', direction: 'lt', threshold: 90, weeks: 8, frequency: '每周' },
    90000,
  )
  const w = p.watches.at(-1)
  let r = previewWatch(p, w.id, 91, 100000)
  assert.equal(r.watches.at(-1).events[0].triggered, false)
  r = previewWatch(r, w.id, 89, 110000)
  assert.equal(r.watches.at(-1).events[0].triggered, true)
  assert.deepEqual(r.draft, orig.draft)
  assert.deepEqual(r.docs, orig.docs)
  r.watches.at(-1).enabled = false
  assert.equal(previewWatch(r, w.id, 84, 120000), r)
})

import { startsProject, inferName, watchFromText } from '../src/routing.ts'
test('existing context stays on the daily lead, new company requests open a new assignment', () => {
  assert.equal(startsProject('帮我看看估值影响', true), false)
  assert.equal(startsProject('帮我研究一下青山科技', true), true)
  assert.equal(inferName('帮我研究一下青山科技的收入'), '青山科技')
  assert.equal(startsProject('看看他们的口径', false), false)
})
test('spoken monitoring instructions yield a proposal, no auto-activation', () => {
  const p = fresh()
  const phrase = '接下来两个月每天跟踪新产线良率，低于 92.5% 就提醒我。'
  const result = runCommand(p, phrase, initialState().settings)
  assert.equal(result.panel, 'follow')
  assert.deepEqual(result.project.watches, [])
  assert.deepEqual(watchFromText(p, phrase), {
    metric: '新产线良率',
    unit: '%',
    threshold: 92.5,
    direction: 'lt',
    frequency: '每天',
    weeks: 8,
  })
})
test('the in-depth report adds analysis and contrary evidence, retained when switching to short form', () => {
  const p = sample()
  assert.match(memoText(p), /前五大客户占收入/)
  assert.match(memoText(p), /反面证据/)
  const short = revise(p, { kind: '晨会稿' })
  assert.doesNotMatch(memoText(short), /前五大客户占收入/)
  assert.equal(memoText(undo(short)), memoText(p))
})
test('a finished background task keeps an edited document and an earlier release intact', () => {
  const p = startJob(sample(), '研究商业模式', 1)
  const edited = finalize(revise(p, { body: '这是用户自己修改的研究结论' }), 2)
  const updated = progressJob(edited, 22000)
  assert.equal(updated.job.status, 'done')
  assert.deepEqual(updated.draft, edited.draft)
  assert.deepEqual(updated.releases, edited.releases)
})

test('reviewing a signal preserves the observed rule and only explicit adoption changes a new draft', async () => {
  const { changeWatch, watchUpdate, adoptUpdate, currentRelease } = await import('../src/domain.ts')
  const p = finalize(
    addWatch(
      fresh(),
      { metric: '新产线良率', unit: '%', threshold: 90, direction: 'lt', frequency: '每周', weeks: 8 },
      5,
    ),
    6,
  )
  const w = p.watches[0]
  const a = previewWatch(p, w.id, 88, 10)
  const b = changeWatch(a, w.id, { metric: '成本', threshold: 3, unit: '万元', direction: 'gt' })
  const e = b.watches[0].events[0]
  assert.equal(currentRelease(b), true)
  assert.match(watchUpdate(e), /新产线良率.*88%/)
  assert.doesNotMatch(watchUpdate(e), /万元|成本高于/)
  const revised = adoptUpdate(b, w.id, e.at)
  assert.equal(currentRelease(revised), false)
  assert.deepEqual(revised.releases, p.releases)
  assert.match(memoText(revised), /跟踪复核.*\n.*模拟.*88%/)
  assert.equal(adoptUpdate(revised, w.id, e.at), revised)
  assert.deepEqual(undo(revised).draft, p.draft)
  assert.deepEqual(revised.model, p.model)
  assert.equal(revised.watches[0].events[0].seen, true)
})
test('a decision can be made in conversation and re-applied after a pause', () => {
  const p = initialState().projects[1]
  assert.equal(p.job.status, 'waiting')
  assert.equal(ask(p, '这次用合同金额，客户数作为对照').job.decided, '合同金额 · 93%')
  assert.equal(ask(p, '按客户数算').job.decided, '客户数 · 88%')
  assert.equal(ask(p, '按客户数还是合同金额？').job.status, 'waiting')
  assert.equal(ask(p, '先不要用合同金额').job.status, 'waiting')
  const paused = ask(ask(p, '用合同金额'), '请暂停任务')
  assert.equal(paused.job.status, 'paused')
  assert.equal(ask(paused, '继续研究').job.status, 'running')
})
test('only a clear target gross margin updates the model, never the source value or a different metric', () => {
  const p = fresh()
  const r = ask(p, '如果明年毛利率从32%降到29%，估值会怎样？')
  assert.equal(r.assumption, 29)
  assert.match(r.turns.at(-1).answer, /¥27.00/)
  assert.equal(ask(p, '毛利率从 29% 恢复至 31.5% 呢？').assumption, 31.5)
  assert.equal(ask(p, '毛利率比模型低 2 个百分点，估值多少？').assumption, 30)
  for (const q of [
    '如果订单增长 25% 会怎样？',
    '毛利率 29% 或者 32% 怎么选？',
    '如果收入增速是 25%，毛利率 31% 呢？',
    '毛利率为-25%，估值如何？',
    '如果毛利率下降 5% 呢？',
    '如果毛利率降到 25 个百分点呢？',
  ]) {
    const result = ask(p, q)
    assert.equal(result.assumption, p.assumption, q)
    assert.doesNotMatch(result.turns.at(-1).answer, /每股估值为/, q)
  }
})
const extraSource = {
  name: '新增调研纪要',
  type: 'local',
  local: true,
  location: '现场访谈',
  text: '新开三家直营店，新增渠道仍在磨合。',
  takeaway: '待核实',
}
test('adding source material to a project does not silently change a release or its exports', async () => {
  const { includeExcerpt, currentRelease } = await import('../src/core.ts')
  const first = finalize(fresh(), 10)
  const attached = { ...first, docs: [...first.docs, extraSource] }
  assert.ok(currentRelease(attached))
  assert.equal(memoText(first), memoText(attached))
  const changed = includeExcerpt(attached, attached.docs.length - 1)
  assert.equal(currentRelease(changed), false)
  assert.match(memoText(changed), /现场访谈/)
  assert.match(memoText(changed), /直营店/)
  assert.equal(includeExcerpt(changed, changed.docs.length - 1), changed)
  const original = restore(finalize(changed, 20), 0)
  assert.equal(memoText(original), memoText(first))
  assert.equal(original.docs.length, attached.docs.length)
  assert.equal(memoText(undo(original)), memoText(changed))
})
test('supplemental excerpts are included and completed research remains a snapshot', () => {
  const p = sample(),
    base = progressJob(startJob(p, '研究', 10), 22000)
  const more = { ...base, docs: [...p.docs, extraSource] }
  const rerun = progressJob(startJob(more, '整理', 25000), 55000)
  assert.match(rerun.job.result.body, /新开三家直营店/)
  assert.match(rerun.job.result.body, /订阅/)
  assert.doesNotMatch(base.job.result.body, /新开三家直营店/)
  assert.deepEqual(rerun.draft, base.draft)
  assert.deepEqual(rerun.job.result.sources, [0, 1, 2, 3])
})
test('bound commands remain in their project even if a different project name is embedded in an action', async () => {
  const { matchProject } = await import('../src/routing.ts')
  const [lead, secondary] = initialState().projects
  const common = { ...sample(), name: '估值' }
  const list = [common, lead, secondary]
  assert.equal(matchProject(list, '看看估值影响', true), undefined)
  assert.equal(matchProject(list, '看看估值影响', false), undefined)
  assert.equal(matchProject(list, '帮我看看砺川软件的估值', false), secondary)
  assert.equal(matchProject(list, '估值', false), common)
})
test('looking at a quote preserves edits unless an explicit replacement was requested', () => {
  const q = revise(fresh(), { quote: '已核实的编辑用语' })
  assert.equal(ask(q, '加上管理层原话').draft.quote, q.draft.quote)
  assert.notEqual(ask(q, '替换成管理层原话').draft.quote, q.draft.quote)
})
test('a specific question can move from evidence review to the working draft once, with undo', async () => {
  const { includeQuestion } = await import('../src/domain.ts')
  for (const [p, q, ix] of [
    [fresh(), '还缺什么证据？', 2],
    [sample(), '回款变慢会改变判断吗？', 2],
  ]) {
    const reviewed = ask(p, q)
    const turn = reviewed.turns.at(-1)
    assert.equal(turn.evidence, ix)
    assert.ok(turn.probe?.endsWith('？'))
    assert.equal(p.draft, reviewed.draft)
    const draft = includeQuestion(reviewed, turn)
    assert.ok(memoText(draft).includes(turn.probe))
    assert.equal(includeQuestion(draft, turn), draft)
    assert.equal(undo(draft).draft, p.draft)
    assert.ok(draft.draft.sources.includes(ix))
  }
})
test('explicit new assignments retain the company name while follow-up questions stay on the project', () => {
  assert.equal(inferName('帮我研究一下明川，重点看经营现金流'), '明川')
  assert.equal(inferName('请调研 ACME 的盈利能力'), 'ACME')
  assert.equal(startsProject('帮我研究明川的估值', true), true)
  for (const phrase of [
    '帮我看看估值影响',
    '研究框架是什么？',
    '分析一下毛利率',
    '分析一下竞争壁垒',
    '分析一下商业模式',
    '看看他们的口径',
    '这个项目的数据来源是什么？',
  ]) {
    assert.equal(startsProject(phrase, false), false)
  }
})
test('a follow-up compares the new reading against prior work and offers a concrete next question', async () => {
  const { reviewSignal, watchName } = await import('../src/core.ts')
  const p = initialState().projects[2]
  const event = p.watches[0].events[0]
  assert.equal(watchName(p.watches[0]), '渠道库存低于 7 周')
  const next = reviewSignal(p, event)
  assert.match(next.answer, /6.2 周/)
  assert.ok(next.answer.includes(p.previous))
  assert.match(next.probe, /终端/)
  assert.equal(p.releases.length, 0)
})
