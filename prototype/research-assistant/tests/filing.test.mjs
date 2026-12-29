import { test } from 'node:test'
import assert from 'node:assert/strict'
import { modelState } from '../src/companyModels.ts'
import { companies } from '../src/board.ts'
import { newProject } from '../src/examples.ts'
import { catalog, prepare, respond, activeFinding, refsFor } from '../src/organize.ts'
import { refs } from '../src/core.ts'
import { fileGroups, moveFile, originalIssuer, setFiling } from '../src/filing.ts'

const a = '长鑫科技',
  b = '腾讯控股'
const note = {
  ref: 'call',
  name: '电话会.txt',
  type: 'local',
  local: true,
  text: '毛利率为 28%。',
  location: '第 1 页',
  takeaway: '',
}
function sample() {
  const state = modelState()
  state.projects.unshift(newProject(b, '估值', [], state.settings, 'tx'))
  state.loose = [note]
  return state
}
const material = (s, name) =>
  companies(s)
    .find((c) => c.name === name)
    .materials.map((d) => d.ref)
const groups = (s, filter = '全部', query = '') => fileGroups(s, filter, query)
const files = (s, name, filter, query) =>
  groups(s, filter, query)
    .find((g) => g.name === name)
    ?.docs.map((d) => d.ref)

test('unknown documents go to 未知 and empty companies remain drop targets', () => {
  const s = sample()
  assert.equal(groups(s)[0].name, '')
  assert.deepEqual(files(s, ''), ['call'])
  assert.deepEqual(files(s, b), [])
  assert.ok(files(s, a).includes('cxmt-snapshot-0'))
  assert.deepEqual(files(s, '', '我上传的', '未知'), ['call'])
  assert.deepEqual(files(s, '', '仅存档', '毛利率'), ['call'])
  assert.ok(groups(s, '全部', '不匹配').every((g) => !g.docs.length))
})

test('undo after asking restores the original archive classification, including after reload', () => {
  const s = respond(modelState(), { question: '只保存资料', files: [note] })
  assert.deepEqual(files(s, ''), ['call'])
  const moved = moveFile(s, 'call', '', a)
  const asked = respond(moved, {
    question: '毛利率是多少？',
    files: refsFor(moved, ['call']),
    selectedOnly: true,
  })
  assert.deepEqual(activeFinding(asked).used, ['call'])
  assert.ok(!asked.loose.some((d) => d.ref === 'call'))
  const undone = setFiling(asked, 'call', undefined)
  for (const state of [undone, prepare(JSON.parse(JSON.stringify(undone)))]) {
    assert.deepEqual(files(state, ''), ['call'])
    assert.ok(!material(state, a).includes('call'))
    assert.equal(refsFor(state, activeFinding(state).used)[0].text, note.text)
  }
})

test('moving an unknown note updates company materials, search and selected questions across reload', () => {
  const s = sample()
  const moved = moveFile(s, 'call', '', a, Date.now() + 1000)
  const loaded = prepare(JSON.parse(JSON.stringify(moved)))
  assert.deepEqual(files(loaded, ''), [])
  assert.deepEqual(files(loaded, a, '仅存档', a), ['call'])
  assert.ok(material(loaded, a).includes('call'))
  assert.deepEqual(refsFor(loaded, ['call'])[0].entities, [a])
  const next = respond(loaded, {
    question: '毛利率是多少？',
    files: refsFor(loaded, ['call']),
    selectedOnly: true,
  })
  assert.deepEqual(activeFinding(next).subjects, [a])
  assert.match(activeFinding(next).answer, /28%/)
  assert.equal(catalog(next).filter((d) => d.ref === 'call').length, 1)
  assert.deepEqual(files(s, ''), ['call'])
  assert.equal(companies(loaded).find((c) => c.name === a).activityAt, moved.fileGroups.call.at)
})

test('moving a shared file changes just that membership, deduplicates an existing destination and supports undo', () => {
  const s = sample()
  s.loose = [
    { ...note, entities: [a, b] },
    { ...note, ref: 'other', entities: ['星野科技'] },
  ]
  const moved = moveFile(s, 'call', a, '星野科技')
  const unassigned = moveFile(moved, 'call', b, '')
  assert.deepEqual(files(unassigned, ''), ['call'])
  assert.ok(!files(unassigned, '星野科技').includes('call'))
  assert.ok(!files(moved, a).includes('call'))
  assert.deepEqual(files(moved, b), ['call'])
  assert.ok(files(moved, '星野科技').includes('call'))
  const merged = moveFile(moved, 'call', '星野科技', b)
  assert.deepEqual(files(merged, b), ['call'])
  const cleared = moveFile(merged, 'call', b, '')
  assert.deepEqual(files(cleared, ''), ['call'])
  const restored = setFiling(cleared, 'call', moved.fileGroups.call)
  assert.deepEqual(groups(restored), groups(moved))
  assert.deepEqual(groups(setFiling(restored, 'call', undefined)), groups(s))
})

test('refiling a snapshot or workbook preserves issuer, source positions and the original working copy', () => {
  const s = sample()
  s.projects[0].docs = [
    { ...note, ref: 'model', entities: [b], imported: { name: b, code: '0700.HK', target: 752 } },
  ]
  const cx = s.projects[1]
  const before = refs(cx)
  const moved = moveFile(moveFile(s, 'cxmt-snapshot-0', a, b), 'model', b, a)
  assert.equal(moved.projects, s.projects)
  assert.deepEqual(refs(cx), before)
  const loaded = prepare(JSON.parse(JSON.stringify(moved)))
  assert.ok(files(loaded, b).includes('cxmt-snapshot-0'))
  assert.ok(material(loaded, a).includes('model'))
  assert.ok(!material(loaded, b).includes('model'))
  assert.deepEqual(
    refsFor(loaded, ['model', 'cxmt-snapshot-0']).map((d) => d.entities),
    [[b], [a]],
  )
  assert.equal(companies(loaded).find((c) => c.name === b).code, '0700.HK')
  assert.deepEqual(refs(loaded.projects[1]), before)
})

test('moving a recognized disclosure cannot attribute its figures to the destination company', () => {
  const issuer = '宁德时代'
  for (const ext of ['csv', 'xlsx']) {
    const report = {
      ...note,
      name: issuer + '-2025年业绩公告.' + ext,
      text:
        ext === 'csv'
          ? issuer + '\n期间,毛利率\n2025,28%'
          : 'A1 ' + issuer + '\nA2 期间 · B2 毛利率\nA3 2025 · B3 28%',
    }
    const s = respond(modelState(), { question: '只保存资料', files: [report] })
    const moved = moveFile(s, 'call', issuer, a)
    assert.ok(material(moved, a).includes('call'))
    const selected = refsFor(moved, ['call'])
    assert.equal(originalIssuer(selected[0], a), issuer)
    const result = respond(moved, { question: '毛利率是多少？', files: selected, selectedOnly: true })
    assert.deepEqual(activeFinding(result).subjects, [issuer])
    assert.match(activeFinding(result).answer, /宁德时代.*28%/)
    assert.ok(
      !companies(result)
        .find((c) => c.name === a)
        .docs.some((d) => d.ref === 'call'),
    )
  }
})

test('self drops, unknown references and stale origins cannot change the classification', () => {
  const s = sample()
  assert.equal(moveFile(s, 'call', '', ''), s)
  assert.equal(moveFile(s, 'missing', '', a), s)
  assert.equal(moveFile(s, 'call', b, a), s)
  assert.equal(moveFile(s, 'call', '', '不存在的公司'), s)
})
