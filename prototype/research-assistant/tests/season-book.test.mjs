import { test } from 'node:test'
import assert from 'node:assert/strict'
import { evaluateBook, address, rectangle } from '../src/season/book/formula.ts'
import { period, editValue, matchingFacts } from '../src/season/book/edits.ts'

test('Excel addresses, reversed rectangle and bounds', () => {
  assert.equal(address(23, 30), 'AD23')
  assert.deepEqual(rectangle('AA2', 'Z1'), ['Z1', 'AA1', 'Z2', 'AA2'])
  assert.throws(() => rectangle('A1', 'XFD1048576'))
  assert.throws(() => rectangle('A1', 'XFE1'))
})

test('cross-sheet links, quoted names, ranges, precedence, percentage and repeatable independent recalculation', () => {
  const cells = new Map([
    ["前提's 表!A1", { value: 0.84 }],
    ["前提's 表!B1", { value: 0.88 }],
    ['IS!C2', { formula: "SUM('前提''s 表'!$A1:B$1) * 100" }],
    ['IS!D2', { formula: 'ROUND(C2/2*(1-10%),2)' }],
    ['DCF!B1', { formula: 'is!$D$2 + 2^3' }],
    ['DCF!B2', { formula: 'ROUND(-1.25,1)' }],
    ['DCF!B3', { formula: 'AVERAGE(1,MAX(2,3),MIN(5,6))' }],
  ])
  const engine = evaluateBook(cells)
  assert.deepEqual(engine.reads.get('IS!C2'), ["前提's 表!A1", "前提's 表!B1"])
  assert.deepEqual(engine.feeds.get('IS!D2'), ['DCF!B1'])
  const base = engine.run({})
  assert.equal(base.values.get('DCF!B1'), 85.4)
  assert.equal(base.values.get('DCF!B2'), -1.3)
  assert.equal(base.values.get('DCF!B3'), 3)
  const trial = engine.run({ "前提's 表!A1": 0.91, "前提's 表!B1": 0.91, 'IS!C2': 1 })
  assert.equal(trial.values.get('DCF!B1'), 89.9)
  assert.equal(base.values.get('DCF!B1'), 85.4)
  assert.equal(engine.run({}).values.get('DCF!B1'), 85.4)
})

test('never reuse a cache for unsupported, missing, circular, invalid, or unsafe expressions', () => {
  const formulas = [
    'VLOOKUP(B1,B1:C1,2)',
    'A1+1',
    'A4',
    'A3',
    '1/0',
    'Missing!B4+2',
    '1+Z99',
    '1+2x',
    'alert(1)',
    '1e300^2',
    'SUM(A1:A1000000)',
    'ROUND(1,1,2)',
    '1+',
  ]
  const run = evaluateBook(
    new Map(formulas.map((formula, i) => ['IS!A' + (i + 1), { formula, value: 33 }])),
  ).run({})
  assert.equal(run.values.size, 0)
  assert.equal(run.errors.size, formulas.length)
  assert.match(run.errors.get('IS!A1'), /VLOOKUP/)
  assert.match(run.errors.get('IS!A3'), /循环/)
  assert.match(run.errors.get('IS!A5'), /零/)
})

test('only explicit forecasts and inputs qualify, historical periods stay protected', () => {
  for (const text of [
    '2025A',
    'FY2025A',
    '2025年实际',
    '2025',
    '2025Q1',
    '4Q25A',
    '历史期',
    'Actual',
    '2025 实际值',
  ])
    assert.equal(period(text), 'actual', text)
  for (const text of ['2026E', 'FY26E', '2026年预测', '1Q26E', '预测期', '假设', 'Assumptions'])
    assert.equal(period(text), 'estimate', text)
  for (const text of ['营业收入', '股本', 'A', 'E']) assert.equal(period(text), undefined)
})

test('edit command accepts only one intentional, scoped assignment in Excel units', () => {
  assert.equal(editValue('把二期产能利用率上调至 91%，重算估值', ['二期产能利用率']), 0.91)
  assert.equal(editValue('把选中内容改成 -4.5', ['金额']), -4.5)
  assert.equal(editValue('0', ['金额']), 0)
  for (const text of [
    '不要改成91%',
    '改成91%吗？',
    '改成91%会怎样',
    '下调5%',
    '110%和80%',
    '改成2或3',
    '把收入上调至91%',
    '改成1e999',
    '把2025年利润改为1',
  ]) {
    assert.throws(() => editValue(text, ['利润']), undefined, text)
  }
})

test('automatic preview only accepts a unique exact period, metric, explicit units, unlocked input and unambiguous fact', () => {
  const f = { label: '利用率', value: 0.92, unit: '%', source: { kind: 'fact' } }
  const n = { period: '2026Q3', facts: [f] }
  const input = { label: '利用率', period: '2026Q3E', value: 0.84, percent: true }
  const cells = new Map([
    ['IS!C10', input],
    ['IS!D10', { ...input, period: '2026E' }],
  ])
  assert.deepEqual(
    matchingFacts(cells, n).map((x) => x.ref),
    ['IS!C10'],
  )
  for (const bad of [
    { period: '2026E' },
    { period: '2026Q2E' },
    { period: '2026Q3A', lock: '实际期' },
    { lock: '公式' },
    { lock: '期间未识别' },
    { label: '毛利率' },
    { percent: false },
  ]) {
    assert.deepEqual(matchingFacts(new Map([['IS!C10', { ...input, ...bad }]]), n), [])
  }
  assert.deepEqual(matchingFacts(cells, { ...n, facts: [f, f] }), [])
  cells.set('IS!E3', input)
  assert.deepEqual(matchingFacts(cells, n), [])
  const prices = new Map([
    ['IS!A5', { label: '营业收入（亿元）', period: '2026E', percent: false, value: 123 }],
  ])
  const revenue = { ...f, label: '营业收入', unit: '亿元', value: 234 }
  assert.deepEqual(
    matchingFacts(prices, { period: '2026', facts: [revenue] }).map((x) => x.ref),
    ['IS!A5'],
  )
  assert.deepEqual(matchingFacts(prices, { period: '2026', facts: [{ ...revenue, unit: '万元' }] }), [])
})

test('errors attach to formulas only and no implicit array arithmetic is guessed', () => {
  const cells = new Map([
    ['IS!A1', { value: '文本' }],
    ['IS!B1', { formula: 'A1+1' }],
    ['IS!B2', { formula: 'B1+1' }],
    ['IS!C1', { value: 5 }],
    ['IS!C2', { value: 1 }],
    ['IS!D1', { formula: 'ROUND(C1:C2)' }],
    ['IS!D2', { formula: '0^0' }],
    ['IS!D3', { formula: 'NPV(0,C1:C2)' }],
  ])
  const run = evaluateBook(cells).run({})
  assert.equal(run.errors.has('IS!A1'), false)
  assert.equal(run.errors.size, 4)
  assert.equal(run.values.get('IS!D3'), 6)
})
test('historical fiscal dates and reporting labels are not forecasts', () => {
  for (const h of ['2025年末', '2025年报', '2025年12月31日', '2025/12/31', '2025-12-31', '2025.12.31'])
    assert.equal(period(h), 'actual', h)
})
