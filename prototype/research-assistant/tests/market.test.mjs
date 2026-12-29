import { test } from 'node:test'
import assert from 'node:assert/strict'
import { quoteFor } from '../src/market.ts'
import { workbookAnswer } from '../src/importedModel.ts'

test('the A-share preview ends at the closing print and shows its one-day move', () => {
  const quote = quoteFor('长鑫科技', '688825.SH')
  assert.ok(quote, '长鑫科技应有收盘行情')
  assert.equal(quote.currency, '元')
  assert.equal(quote.date, '2026-12-21')
  assert.equal(quote.price, 40.5)
  assert.equal(quote.dayMove, '-2.13%')
  assert.equal(quote.preview.length, 20)
  assert.equal(quote.preview[0], 36.26)
  assert.deepEqual(quote.preview.slice(-2), [41.38, 40.5])
  assert.equal(quote.history.length, 60)
})

test('both Tencent ticker spellings show HKD closes independently of any workbook target', () => {
  for (const code of ['0700.HK', '00700.HK']) {
    const quote = quoteFor('腾讯控股', code)
    assert.ok(quote, '腾讯控股应有收盘行情')
    assert.equal(quote.currency, '港元')
    assert.equal(quote.date, '2026-12-21')
    assert.equal(quote.price, 349.4)
    assert.equal(quote.dayMove, '+2.46%')
    assert.equal(quote.preview.length, 20)
    assert.equal(quote.preview[0], 341.6)
    assert.deepEqual(quote.preview.slice(-2), [341, 349.4])
    assert.deepEqual(quote.history.at(-1), ['2026-12-21', 349.4])
  }
})

test('unknown or inconsistent securities never inherit another company’s price series', () => {
  assert.equal(quoteFor('腾讯控股', '688825.SH'), undefined)
  assert.equal(quoteFor('其他公司', '0700.HK'), undefined)
  assert.equal(quoteFor('长鑫科技', undefined), undefined)
  assert.equal(quoteFor('未知', '000001.SZ'), undefined)
})

test('the workbook response distinguishes the price chart from the model target', () => {
  const imported = { name: '腾讯控股', code: '0700.HK', target: 752, currency: '港元' }
  const { answer } = workbookAnswer({ ref: 'model', imported }, '腾讯股价是多少？')
  assert.match(answer, /收盘快照/)
  assert.match(answer, /实时/)
  assert.match(answer, /752 港元.*目标价/)
  assert.doesNotMatch(answer, /349\.40/)
})
