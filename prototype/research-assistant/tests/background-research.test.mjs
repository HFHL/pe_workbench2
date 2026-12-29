import { test } from 'node:test'
import assert from 'node:assert/strict'
import { modelState } from '../src/companyModels.ts'
import {
  startJob,
  progressJob,
  pauseJob,
  resumeJob,
  cancelJob,
  revise,
  finalize,
  reviewFindings,
} from '../src/core.ts'
import { isPreparing } from '../src/workspace.ts'
import * as core from '../src/core.ts'
const example = () => modelState().projects[0]

test('a running task never hides or silently replaces an untouched manuscript, or moves the conversation', () => {
  const p = example()
  const running = startJob(p, '后台核对', 1000)
  assert.equal(isPreparing(running), false)
  assert.equal(running.last, p.last)
  assert.equal(startJob(running, '重复请求', 1010), running)
  const done = progressJob(running, 22000)
  assert.deepEqual(done.draft, p.draft)
  assert.deepEqual(done.past, p.past)
  assert.deepEqual(done.turns, p.turns)
  assert.equal(done.unread, true)
  assert.equal(done.last, p.last)
  assert.ok(done.job.result.body)
  assert.equal(progressJob(done, 23000), done)
  assert.equal(startJob(done, '不丢弃未处理结果', 24000), done)
})

test('the scope, result and attribution stay frozen through pause, reload, material additions and changes of opinion', () => {
  const p = example(),
    active = startJob(p, '整理现有材料', 1)
  const updated = {
    ...pauseJob(active, 2500),
    interpretation: '事后改变的观点',
    docs: [...p.docs, { ref: 'late', local: true, name: '新文件', text: '本轮不应纳入' }],
  }
  const done = progressJob(resumeJob(JSON.parse(JSON.stringify(updated)), 100000), 122000)
  assert.equal(done.job.result.body, reviewFindings(p))
  assert.deepEqual(
    done.job.result.sources,
    p.docs.map((_, i) => i),
  )
  assert.equal(done.job.binding.owner, p.id)
  assert.equal(done.docs.length, 7)
  assert.equal(cancelJob(done), done)
  assert.equal(progressJob(cancelJob(active), 30000).job.status, 'cancelled')
})

test('write only by explicit adoption, never replace overlapping edits or historical versions', () => {
  const p = finalize(revise(example(), { body: '作者的前版' }))
  const running = startJob(p, '核对', 10)
  const edited = revise(running, { body: '改写后的判断', risk: '新风险' })
  const ready = progressJob(edited, 30000)
  assert.equal(core.jobConflict(ready), 'draft')
  assert.equal(core.adoptJob(ready), ready)
  const appended = core.adoptJob(ready, true)
  assert.ok(appended.draft.body.startsWith('改写后的判断'))
  assert.ok(appended.draft.body.includes(ready.job.result.body))
  assert.equal(appended.draft.risk, '新风险')
  assert.equal(appended.releases[0].draft.body, '作者的前版')
  assert.equal(appended.unread, false)
  assert.equal(core.adoptJob(appended, true), appended)
  const foreign = { ...ready, id: 'a-different-owner' }
  assert.equal(core.adoptJob(foreign, true), foreign)
  const moved = { ...ready, docs: [...ready.docs].reverse() }
  assert.equal(core.jobConflict(moved), 'sources')
  assert.equal(core.adoptJob(moved, true), moved)
})
test('an uncited version never falls back to today’s documents or opinion', () => {
  const old = finalize(revise(example(), { body: '历史版本自写内容', sources: [] }))
  const now = revise(old, { body: '新稿的内容', sources: [0] })
  const ready = progressJob(startJob(now, '复核 V1', 0, { releaseIndex: 0, sources: [] }), 21000)
  assert.deepEqual(ready.job.result.sources, [])
  assert.doesNotMatch(ready.job.result.body, /544.35|新稿的内容/)
  assert.match(ready.job.result.body, /未引用|没有引用|没有可核对/)
  assert.equal(core.jobConflict(ready), 'draft')
  assert.equal(core.adoptJob(ready), ready)
})
test('changing only the citation set or a document also forces review', () => {
  const p = example(),
    running = startJob(p, '核对', 10)
  const without = progressJob(revise(running, { sources: p.draft.sources.slice(1) }), 30000)
  assert.equal(core.jobConflict(without), 'draft')
  assert.equal(core.adoptJob(without), without)
  const updated = progressJob(
    { ...running, docs: running.docs.map((d, i) => (i === 0 ? { ...d, text: '更新后的财报' } : d)) },
    30000,
  )
  assert.equal(core.jobConflict(updated), 'sources')
  assert.equal(core.adoptJob(updated, true), updated)
})
