import { analysisCommand } from '../src/season/navigation.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sample, buildCase, runDCF, requestEdit, sensitivity } from '../src/season/dcf.ts'
import { deskRoute } from '../src/board.ts'
import { modelState } from '../src/companyModels.ts'
import { routeHash } from '../src/workspace.ts'
test('assistant keeps Excel commands and rejects discontinued batch actions', () => {
  assert.equal(analysisCommand('打开 Excel'), 'excel')
  for (const x of [
    '监测覆盖池新财报，自动更新估值模型，改动等我确认',
    '打开覆盖池',
    '查看覆盖池看板',
    '不要打开 Excel',
    '打开工作簿吗？',
    '打开财报季',
    '财报季看板',
    '不要监测覆盖池新财报',
    '监测覆盖池新财报吗？',
    '把标题改成“打开财报季”',
    '不要打开财报季',
    '帮我核对最新财报',
  ])
    assert.equal(analysisCommand(x), undefined)
})
test('deprecated URLs cannot start a batch and tools belong to their parent views', () => {
  const state = modelState()
  for (const hash of [
    '#season',
    '#season/run',
    '#season/excel',
    '#dashboard/excel',
    '#dashboard/pool',
    '#dashboard/run',
  ])
    assert.equal(routeHash(deskRoute(state, hash)), '#dashboard')
  for (const hash of ['#dashboard/model', '#dashboard/review', '#files/excel', '#files/book-review'])
    assert.equal(routeHash(deskRoute(state, hash)), hash)
  assert.equal(routeHash(deskRoute(state, '#files/run')), '#files')
})
test('model starts read-only, drives both forecast years, actuals unaffected', () => {
  const model = buildCase(sample),
    before = { ...model.initial }
  const res = model.calculate(before)
  assert.equal(res.target.toFixed(1), '49.2')
  const edit = requestEdit('把二期产能利用率上调至91%，重算估值', before)
  assert.ok(edit)
  const trial = runDCF(edit)
  assert.equal(trial.margin.toFixed(3), '0.368')
  assert.equal(trial.fcff.toFixed(1), '14.8')
  assert.equal(trial.target.toFixed(1), '56.4')
  assert.equal(trial.balance, 0)
  assert.deepEqual(before, model.initial)
  assert.equal(model.changes.length, 2)
  const other = buildCase({
    ...sample,
    code: 'X',
    id: 'x',
    name: '另一家',
    facts: sample.facts.map((f) => ({ ...f, value: f.label.includes('利用率') ? 0.86 : f.value })),
  })
  assert.notEqual(model.id, other.id)
  assert.notDeepEqual(other.changes, model.changes)
  assert.throws(() => buildCase({ ...sample, demo: false }))
})
test('DCF rejects invalid inputs, protects actuals, never treats questions as changes', () => {
  const { initial, calculate } = buildCase(sample)
  for (const text of [
    '不要把二期产能利用率调至91%',
    '如果利用率调至91%呢？',
    '把利用率调至110%',
    '把2025年实际利用率调至91%',
    '把标题改成“将利用率改为91%”',
    '把二期产能利用率调至91%和折现率改为3%',
  ])
    assert.equal(requestEdit(text, initial), undefined, text)
  for (const data of [
    { ...initial, 'DCF!C6': 0.098 },
    { ...initial, 'IS!C12': 1.1 },
    { ...initial, 'IS!D12': NaN },
    {},
  ])
    assert.equal(calculate(data).valid, false)
  const grid = sensitivity(initial)
  assert.equal(grid.length, 9)
  assert.ok(grid[0].target < grid[2].target)
  assert.ok(grid[0].target < grid[6].target)
})
test('forecast revenue responds to price and volume and keeps a balanced statement', () => {
  const m = buildCase(sample)
  assert.equal(m.initial['IS!C13'], 0.28)
  assert.equal(m.initial['IS!C14'], 0.042)
  const moved = runDCF({ ...m.initial, 'IS!C13': 0.2 })
  assert.ok(moved.target < runDCF(m.initial).target)
  assert.equal(moved.balance, 0)
  assert.notEqual(buildCase({ ...sample, id: 'new batch' }).id, m.id)
})
