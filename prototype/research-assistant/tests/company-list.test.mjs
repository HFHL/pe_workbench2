import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as board from '../src/board.ts'
import { modelState } from '../src/companyModels.ts'
import { newProject } from '../src/examples.ts'
import { revise, update, finalize } from '../src/core.ts'
import { prepare } from '../src/organize.ts'

const names = (s) => board.companyLists(s).listedFirms.map((c) => c.name)
const cx = '长鑫科技'
const tx = '腾讯控股'
function sample() {
  const s = modelState()
  const p = s.projects[0]
  p.created = 100
  p.watches = []
  const model = { name: tx, code: '0700.HK', target: 752, currency: '港元' }
  const file = { name: '腾讯.xlsx', entities: [tx], imported: model, ref: 'tencent' }
  const q = newProject(tx, '估值', [file], s.settings, 'tx')
  q.created = 200
  s.projects.push(q)
  return s
}

test('the latest study, saved material, watch, release or conversation moves the company up', () => {
  const s = sample()
  assert.deepEqual(names(s), [tx, cx])
  s.entries = [{ kind: 'study', subjects: [cx], at: 300, owner: 'cxmt' }]
  assert.deepEqual(names(s), [cx, tx])
  s.entries.push({ kind: 'saved', subjects: [tx], at: 400, files: ['tencent'] })
  assert.deepEqual(names(s), [tx, cx])
  s.projects[0].watches.push({ created: 100, events: [{ at: 500 }] })
  assert.deepEqual(names(s), [cx, tx])
  s.projects[1] = finalize(s.projects[1], 600)
  assert.deepEqual(names(s), [tx, cx])
  s.projects[0].turns.push({ at: 700 })
  assert.deepEqual(names(s), [cx, tx])
  assert.deepEqual(
    s.projects.map((p) => p.name),
    [cx, tx],
  )
})

test('editing a draft or model changes activity, switching panels and reading do not', () => {
  const s = sample()
  const opened = update(s, { ...s.projects[0], last: 'model', unread: false }, 300)
  assert.deepEqual(names(opened), [tx, cx])
  const edited = update(opened, revise(opened.projects[0], { body: '更新判断' }), 400)
  assert.deepEqual(names(edited), [cx, tx])
  const model = update(edited, { ...edited.projects[1], assumption: 22 }, 500)
  assert.deepEqual(names(prepare(JSON.parse(JSON.stringify(model)))), [tx, cx])
  assert.equal(board.companyLists(model).listedFirms[0].activityAt, 500)
})

test('alternative orders put missing quotes last and do not change the recent activity order', () => {
  const s = sample()
  const extra = newProject('安达', '研究', [], s.settings, 'a')
  extra.created = 300
  s.projects.unshift(extra)
  s.projects[1].turns = [{ at: 400 }]
  assert.deepEqual(names(s), [cx, '安达', tx])
  assert.deepEqual(names({ ...s, companySort: 'added' }), ['安达', tx, cx])
  assert.deepEqual(names({ ...s, companySort: 'name' }), ['安达', cx, tx])
  assert.deepEqual(names({ ...s, companySort: 'gainers' }), [tx, cx, '安达'])
  assert.deepEqual(names({ ...s, companySort: 'decliners' }), [cx, tx, '安达'])
  assert.deepEqual(names({ ...s, companySort: 'unknown' }), names(s))
})

test('deleting a comparison member preserves all its evidence, links, work and the other member', () => {
  const s = sample()
  const pair = newProject('对比', '差异', [], s.settings, 'pair')
  pair.created = 300
  pair.subjects = [tx, cx]
  s.projects.push(pair)
  s.companySort = 'added'
  const removed = board.setCompanyRemoved(s, tx, true)
  assert.deepEqual(names(removed), [cx])
  assert.equal(removed.projects, s.projects)
  assert.equal(removed.entries, s.entries)
  assert.deepEqual(names(s), [tx, cx])
  const saved = prepare(JSON.parse(JSON.stringify(removed)))
  assert.deepEqual(names(saved), [cx])
  assert.deepEqual(
    board.companyLists(saved).removedFirms.map((c) => c.name),
    [tx],
  )
  assert.equal(board.deskRoute(saved, '#company/' + encodeURIComponent(tx)).company, tx)
  const empty = board.setCompanyRemoved(saved, cx, true)
  assert.deepEqual(names(empty), [])
  const restored = board.setCompanyRemoved(board.setCompanyRemoved(empty, tx, false), cx, false)
  assert.deepEqual(names(restored), [tx, cx])
  assert.equal(board.companyLists(restored).listedFirms[0].primary.docs[0].imported.target, 752)
})

test('a confirmed multi-model upload restores every matched company, never stored-only files or old references', () => {
  const s = board.setCompanyRemoved(board.setCompanyRemoved(sample(), tx, true), cx, true)
  const uploaded = [{ imported: { name: tx } }, { imported: { name: cx } }]
  const comparison = { kind: 'study', subjects: [tx, cx] }
  assert.deepEqual(names(board.restoreUploads(s, uploaded, comparison)), [tx, cx])
  assert.deepEqual(names(board.restoreUploads(s, uploaded, { ...comparison, kind: 'saved' })), [])
  assert.deepEqual(names(board.restoreUploads(s, [], comparison)), [])
  assert.deepEqual(names(board.restoreUploads(s, uploaded, { kind: 'study', subjects: [cx] })), [cx])
  assert.deepEqual(names(board.restoreUploads(s, [uploaded[0]], comparison)), [tx])
  assert.deepEqual(names(s), [])
})
