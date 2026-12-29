import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import {
  latest,
  answer,
  openReview,
  preview,
  decide,
  compare,
  restored,
  batchStatus,
} from '../src/season/review/history.ts'

const store = new Map()
const storage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, raw) => store.set(key, raw),
}
beforeEach(() => {
  store.clear()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { ...storage } })
})

function example() {
  return {
    id: 'book-a',
    name: '样本公司',
    code: '123',
    period: '2026Q3',
    demo: true,
    title: '底稿',
    currency: '元',
    initial: { C24: 0.342, G9: 0.025 },
    changes: [
      {
        ref: 'C24',
        label: '2026E 毛利率',
        before: 0.342,
        after: 0.368,
        unit: '%',
        sources: [
          { kind: 'fact', label: '三季报', location: 'P.42', excerpt: '高端产品收入占比 38%' },
          { kind: 'assumption', label: '预测', location: '2027E', excerpt: '利用率保持 90%+' },
        ],
      },
      {
        ref: 'G9',
        label: '永续增长率',
        before: 0.025,
        after: 0.03,
        unit: '%',
        sources: [{ kind: 'assumption', label: '长期预测', location: '表 2', excerpt: '销量增长 3%' }],
      },
    ],
    calculate: ({ C24, G9 }) => ({
      valid: true,
      target: C24 * 100 + G9 * 100,
      balance: 0,
      outputs: [{ label: '收入', ref: 'F1', value: C24 * G9 }],
    }),
  }
}
const approve = (model, refs = ['C24']) => decide(model, openReview(model), { accept: refs })

test('selected combination recalculates all formula outputs without changing original or current version', () => {
  const m = example()
  const draft = openReview(m)
  const one = preview(m, draft, ['C24'])
  assert.equal(one.result.target, 39.3)
  assert.equal(one.result.outputs[0].value, 0.368 * 0.025)
  assert.deepEqual(one.inputs, { C24: 0.368, G9: 0.025 })
  assert.equal(preview(m, draft, ['C24', 'G9']).result.target, 39.8)
  assert.deepEqual(latest(m), { version: 'v1.0', inputs: { C24: 0.342, G9: 0.025 } })
  assert.equal(store.size, 0)
  assert.doesNotMatch(answer(m, '毛利率依据'), /高端产品|36.8%/)
})

test('only accepted changes become historical evidence, including after a new session', async () => {
  const m = example()
  await approve(m)
  m.changes[0].sources[0].excerpt = '修改过的摘录'
  const reopened = { ...example(), changes: [] }
  assert.deepEqual(latest(reopened), { version: 'v1.1', inputs: { C24: 0.368, G9: 0.025 } })
  const reply = answer(reopened, '毛利率超预期的依据？')
  for (const part of [
    '样本公司',
    '2026Q3',
    'v1.1',
    '核心判断',
    '34.2%',
    '36.8%',
    '39.3',
    '依据',
    '高端产品收入占比 38%',
    '三季报',
    'P.42',
    'C24',
    '待验证假设',
    '利用率保持 90%+',
    '风险',
    '36.7',
  ])
    assert.ok(reply.includes(part), part)
  assert.doesNotMatch(reply, /修改过的摘录|销量增长/)
  assert.doesNotMatch(answer(example(), '永续增长率的依据'), /高端产品|销量增长/)
  assert.equal(batchStatus(example(), openReview(example())), 'approved')
})

test('rejection leaves no version or evidence, allows explicit re-review and invalidates another pending decision', async () => {
  const m = example()
  const draft = openReview(m)
  await decide(m, draft, { reject: true })
  assert.equal(latest(m).version, 'v1.0')
  assert.equal(batchStatus(m, openReview(m)), 'rejected')
  assert.doesNotMatch(answer(m, '依据'), /高端产品|销量增长/)
  await assert.rejects(decide(m, draft, { accept: ['C24'] }), /过期/)
  await approve(m)
  assert.equal(latest(m).version, 'v1.1')
})

test('later batches are layered onto confirmed inputs, questions are focused and old versions can be restored without erasure', async () => {
  const m = example()
  await approve(m)
  m.changes = [m.changes[1]]
  await approve(m, ['G9'])
  assert.deepEqual(latest(m).inputs, { C24: 0.368, G9: 0.03 })
  const history = openReview(m)
  assert.deepEqual(
    compare(m, history, 1).map((x) => x.ref),
    ['G9'],
  )
  assert.deepEqual(
    compare(m, history, 0).map((x) => x.ref),
    ['C24', 'G9'],
  )
  assert.match(answer(m, 'G9'), /销量增长/)
  assert.doesNotMatch(answer(m, 'G9'), /高端产品/)
  assert.doesNotMatch(answer(m, '毛利率'), /销量增长/)
  const first = restored(m, history, 1)
  assert.equal(first.result.target, 39.3)
  await decide(m, history, { restore: 1 })
  assert.equal(latest(m).version, 'v1.3')
  assert.doesNotMatch(answer(m, '依据'), /销量增长/)
  await decide(m, openReview(m), { restore: 0 })
  assert.deepEqual(latest(m), { version: 'v1.4', inputs: m.initial })
  assert.doesNotMatch(answer(m, '依据'), /高端产品|销量增长/)
  await decide(m, openReview(m), { restore: 2 })
  assert.equal(latest(m).version, 'v1.5')
  assert.match(answer(m, '依据'), /销量增长/)
})

test('stale tabs, source changes, wrong company, period, workbook, demo and mismatched bases cannot commit', async () => {
  const m = example()
  const draft = openReview(m)
  for (const changed of [
    { id: 'book-b' },
    { period: '2025Q3' },
    { code: '321' },
    { demo: false },
    { changes: [m.changes[0]] },
  ]) {
    await assert.rejects(decide({ ...m, ...changed }, draft, { accept: ['C24'] }), /过期/)
  }
  await approve(m)
  for (const changed of [{ id: 'book-b' }, { period: '2025Q3' }, { code: '321' }, { demo: false }]) {
    assert.equal(latest({ ...m, ...changed }).version, 'v1.0')
  }
  await assert.rejects(decide(m, draft, { accept: ['G9'] }), /过期/)
  await assert.rejects(approve({ ...m, baseVersion: 'v1.0', changes: [m.changes[1]] }, ['G9']), /过期/)
  await assert.rejects(approve(m), /旧值/)
  await assert.rejects(decide(m, openReview(m), { restore: 77 }), /版本/)
})

test('invalid references, duplicated input, missing evidence, non-finite calculations and unbalanced combinations fail closed', async () => {
  const m = example()
  const c = m.changes[0]
  for (const changes of [
    [{ ...c, after: NaN }],
    [{ ...c, sources: [] }],
    [{ ...c, before: 5 }],
    [c, c],
    [{ ...c, ref: 'Z99' }],
  ]) {
    await assert.rejects(approve({ ...m, changes }, [changes[0].ref]))
  }
  for (const refs of [[], ['C24', 'C24'], ['missing']]) await assert.rejects(approve(m, refs))
  for (const result of [
    { valid: false, error: '公式错误' },
    { balance: 0.0001 },
    { balance: NaN },
    { target: Infinity },
    { outputs: [{ ref: 'A2', label: '现金流', value: NaN }] },
  ]) {
    await assert.rejects(approve({ ...m, calculate: (inputs) => ({ ...m.calculate(inputs), ...result }) }))
  }
  assert.equal(store.size, 0)
  const mixed = {
    ...m,
    calculate: (inputs) => ({
      ...m.calculate(inputs),
      balance: inputs.G9 === 0.03 && inputs.C24 === 0.368 ? 4 : 0,
    }),
  }
  await assert.rejects(approve(mixed, ['C24', 'G9']), /差额/)
  await approve(mixed)
  await assert.rejects(
    decide({ ...m, calculate: () => ({ valid: false, outputs: [] }) }, openReview(m), { restore: 0 }),
  )
  assert.equal(latest(m).version, 'v1.1')
})

test('unpriced workbook retains source and model cell without inventing a target or balance', async () => {
  const m = { ...example(), demo: false, calculate: () => ({ valid: true, outputs: [] }) }
  await approve(m)
  const reply = answer(m, 'C24')
  assert.match(reply, /P\.42/)
  assert.match(reply, /C24/)
  assert.doesNotMatch(reply, /目标价|已配平/)
})

test('storage corruption, changed original, and quota failure do not overwrite history', async () => {
  const m = example()
  await approve(m)
  const raw = [...store.values()][0]
  const modified = { ...m, initial: { ...m.initial, C24: 2 } }
  assert.ok(openReview(modified).error)
  localStorage.setItem = () => {
    throw Error('quota')
  }
  await assert.rejects(decide(m, openReview(m), { restore: 0 }), /保存/)
  assert.equal([...store.values()][0], raw)
  store.set([...store.keys()][0], '{')
  assert.ok(openReview(m).error)
  await assert.rejects(approve(m))
  assert.equal([...store.values()][0], '{')
})

test('formula questions identify model outputs and trace only inputs that move them', async () => {
  const m = example()
  m.changes[0].label = '产能利用率'
  m.calculate = ({ C24, G9 }) => ({
    valid: true,
    balance: 0,
    target: 5 + C24 + G9,
    outputs: [{ ref: 'IS!C42', label: '2026E 毛利率', value: C24 * 0.5, unit: '%' }],
  })
  await approve(m, ['C24', 'G9'])
  for (const text of ['毛利率超预期的依据？', 'IS!C42']) {
    const reply = answer(m, text)
    assert.match(reply, /IS!C42/)
    assert.match(reply, /17.1% → 18.4%/)
    assert.match(reply, /产能利用率/)
    assert.doesNotMatch(reply, /销量增长/)
  }
})

test('two simultaneous submissions create exactly one durable change and unmounted review cannot commit', async () => {
  const m = example()
  const review = openReview(m)
  await assert.rejects(
    decide(m, review, { accept: ['G9'] }, () => false),
    /过期/,
  )
  const result = await Promise.allSettled([approve(m), approve(m, ['G9'])])
  assert.equal(result.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(openReview(m).events.length, 1)
})

test('sheet-qualified references and dated questions exclude nearby and same-address cells', async () => {
  const m = example()
  m.initial = { 'IS!C24': 0.342, 'Other!C24': 0.025 }
  m.changes[0].ref = 'IS!C24'
  m.changes[1].ref = 'Other!C24'
  m.changes[1].label = '2027E 毛利率'
  m.calculate = () => ({ valid: true, outputs: [] })
  await approve(m, ['IS!C24', 'Other!C24'])
  assert.doesNotMatch(answer(m, 'IS!C24'), /销量增长/)
  assert.doesNotMatch(answer(m, '2027E 毛利率'), /高端产品/)
  assert.doesNotMatch(answer(m, 'IS!C2'), /高端产品|销量增长/)
})

test('malformed decisions cannot crash the history list or be silently overwritten', async () => {
  const m = example()
  await approve(m)
  const key = [...store.keys()][0]
  const events = JSON.parse(store.get(key))
  events[0].changes[1] = null
  store.set(key, JSON.stringify(events))
  assert.ok(openReview(m).error)
  await assert.rejects(decide(m, openReview(m), { restore: 0 }))
})

test('a later change to the same input supersedes old citations until rollback', async () => {
  const m = example()
  await approve(m)
  m.changes = [{ ...m.changes[0], before: 0.368, after: 0.39, sources: [m.changes[1].sources[0]] }]
  await approve(m)
  assert.match(answer(m, 'C24'), /36.8% → 39%/)
  assert.doesNotMatch(answer(m, 'C24'), /高端产品/)
  await decide(m, openReview(m), { restore: 1 })
  assert.match(answer(m, 'C24'), /高端产品/)
  assert.doesNotMatch(answer(m, 'C24'), /销量增长/)
})

test('real workbook formula goals with percentage units are never labeled share prices', async () => {
  const m = {
    ...example(),
    demo: false,
    currency: '%',
    calculate: ({ C24 }) => ({
      valid: true,
      target: C24 / 2,
      outputs: [{ ref: 'E90', label: '利润率', unit: '%', value: C24 / 2 }],
    }),
  }
  await approve(m)
  const reply = answer(m, '利润率')
  assert.match(reply, /目标公式 18.4%/)
  assert.match(reply, /17.1%/)
  assert.doesNotMatch(reply, /目标价/)
})

test('broken rejected records fail closed even when no accepted cell references them', async () => {
  const m = example()
  await decide(m, openReview(m), { reject: true })
  const key = [...store.keys()][0]
  const events = JSON.parse(store.get(key))
  events[0].changes[1].sources = null
  store.set(key, JSON.stringify(events))
  assert.ok(openReview(m).error)
})

test('mentions of the confirmed version do not mask the actual cell and its first approval', async () => {
  const m = example()
  await approve(m)
  m.changes = [m.changes[1]]
  await approve(m, ['G9'])
  const reply = answer(m, 'v1.2 毛利率依据是什么？')
  assert.match(reply, /v1\.2/)
  assert.match(reply, /v1\.1/)
  assert.match(reply, /高端产品/)
  assert.doesNotMatch(reply, /销量增长/)
})

test('stale cross-model reads cannot accidentally return foreign approved inputs', async () => {
  const m = example()
  await approve(m)
  const foreign = openReview(m)
  const other = { ...m, id: 'book-b' }
  assert.deepEqual(preview(other, foreign, ['G9']).inputs, other.initial)
  assert.throws(() => restored(other, foreign, 1), /过期/)
  assert.throws(() => compare(other, foreign, 1), /过期/)
})
