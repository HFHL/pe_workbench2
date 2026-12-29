import { test } from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
import { sample, initial, requestEdit } from '../src/season/dcf.ts'
import { forecastFile } from '../src/season/forecastFile.ts'
test('four-sheet Excel preserves formulas, units and read-only actuals', () => {
  const input = requestEdit('把利用率调整为91%', initial)
  const files = unzipSync(forecastFile(sample, input, 'v1.1'))
  const sheet = (i) => strFromU8(files['xl/worksheets/sheet' + i + '.xml'])
  assert.match(sheet(1), /2025A/)
  assert.match(sheet(1), /r="C12"[^>]*><v>0.91</)
  assert.match(sheet(2), /CF!C42/)
  assert.match(sheet(3), /IS!C/)
  assert.match(sheet(4), /CF!C42/)
  assert.match(sheet(4), /56\.40/)
})
test('the same local example is byte stable so review survives different days', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 1, 1) })
  const start = forecastFile(sample, initial, 'v1.0')
  t.mock.timers.tick(86400000)
  assert.deepEqual(forecastFile(sample, initial, 'v1.0'), start)
})
