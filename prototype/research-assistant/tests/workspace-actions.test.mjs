import { test } from 'node:test'
import assert from 'node:assert/strict'
import { modelState, models } from '../src/companyModels.ts'
import { companies } from '../src/board.ts'
import { finalize, revise } from '../src/core.ts'
import { filedUnder, setFiling } from '../src/filing.ts'
import { adjustSnapshot, baseline, calculate, writeSnapshot } from '../src/sensitivity.ts'
import { compareForecast, compareRelease } from '../src/comparison.ts'
import {
  subjectsIn,
  lookup,
  ordinal,
  fileSelection,
  undoFiling,
  watchRequest,
} from '../src/workspaceIntents.ts'

test('workspace verbs do not become tickers, library order and an unknown company remain explicit', () => {
  const firms = companies(modelState())
  for (const text of [
    '打开估值模型',
    '每天收盘价低于 39 元提醒我',
    '回到刚才的稿子',
    '确认跟踪',
    '把三季报实际值和预测对比一下',
  ]) {
    assert.deepEqual(subjectsIn(text, firms).unknown, [])
  }
  assert.deepEqual(subjectsIn('打开腾讯的工作稿', firms).unknown, ['腾讯控股'])
  assert.equal(subjectsIn('打开长鑫的投资框架', firms).matches[0].name, '长鑫科技')
  assert.equal(lookup('帮我在资料库查找“超额配售”的资料'), '超额配售')
  assert.equal(ordinal('第二份资料'), 1)
})
test('sensitivity follows slider increments, bounds and units, preserving the saved model', () => {
  const p = modelState().projects[0]
  const up = adjustSnapshot('折现率提高一个百分点', baseline)
  assert.equal(calculate(models.cxmt, up).assumption, '13.685%')
  const down = adjustSnapshot('折现率再降低0.5个百分点', up)
  assert.equal(down.change, 5)
  assert.equal(adjustSnapshot('把市盈率上调 2 倍', down).peChange, 20)
  assert.equal(adjustSnapshot('净利润降低 10%', down).profitChange, -10)
  for (const invalid of [
    '折现率提高1%',
    '折现率提高4个点',
    '净利润降低1倍',
    '市盈率下降11倍',
    '折现率提高一倍',
    '净利润上调5%，折现率下调1个百分点',
    '折现率上调 0 个百分点',
  ]) {
    assert.equal(adjustSnapshot(invalid, down), undefined, invalid)
  }
  const saved = writeSnapshot(p, models.cxmt, down)
  assert.equal(p.docs, saved.docs)
  assert.equal(p.draft.body, saved.draft.body)
  assert.match(saved.draft.scenario, /13\.185%/)
  assert.equal(p.draft.scenario, '')
})
test('reversible filing never overwrites a later manual move or breaks a shared record', () => {
  const state = modelState(),
    docs = state.projects[0].docs.slice(0, 2)
  const group = fileSelection(state, docs, '')
  assert.deepEqual(filedUnder(group.next, docs[0]), [])
  assert.deepEqual(filedUnder(undoFiling(group.next, group.changes), docs[1]), ['长鑫科技'])
  const personal = setFiling(group.next, docs[0].ref, { companies: ['甲公司', '乙公司'], at: 10 })
  assert.equal(undoFiling(personal, group.changes), personal)
  assert.equal(fileSelection(personal, docs, '长鑫科技'), undefined)
  assert.equal(group.next.projects, state.projects)
})
test('watch preview does not silently change units, include two rules or infer unsupported periods', () => {
  const p = modelState().projects[0]
  assert.equal(watchRequest(p, '每周检查毛利率低于 85% 提醒').frequency, '每周')
  assert.equal(watchRequest(p, '每天收盘价低于 39 元提醒').threshold, 39)
  for (const text of [
    '股价提醒',
    '毛利率低于 20 元提醒',
    '连续两季度毛利率低于 30% 提醒',
    '收盘价低于 30 元或高于 40 元提醒',
    '毛利率和收盘价低于 20 元提醒',
  ])
    assert.equal(watchRequest(p, text), undefined, text)
})
test('comparisons retain the benchmark and show format and citation changes as well as text', () => {
  const p = finalize(modelState().projects[0])
  const forecast = compareForecast(p)
  assert.deepEqual(forecast.rows[1].slice(1), ['544.35', '462.08', '82.27 亿元'])
  assert.equal(forecast.items[0].doc.ref, 'cxmt-snapshot-0')
  const updated = revise(p, { kind: '研究报告', risk: '新增风险', sources: [] })
  const comparison = compareRelease(updated, 0)
  assert.match(comparison.summary, /风险/)
  assert.match(comparison.summary, /稿件类型/)
  assert.match(comparison.summary, /引用/)
  assert.equal(compareRelease(updated, 2), undefined)
})

test('explicit units may not silently fall back to yuan or percent', () => {
  const p = modelState().projects[0]
  for (const bad of [
    '收盘价低于 39 美元',
    '收盘价低于 39 港元',
    '现价高于 300 USD',
    '股价高于 2万',
    '股价低于100美元',
    '毛利率高于20个百分点',
    '净利率低于20元',
  ])
    assert.equal(watchRequest(p, bad), undefined, bad)
  assert.equal(watchRequest(p, '现价高于 42.5 元时提醒我').threshold, 42.5)
})
