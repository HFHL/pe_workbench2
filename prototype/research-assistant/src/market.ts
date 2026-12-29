import type { Evidence } from './types.ts'

// WeStock · sh688825 · 日线，不复权。静态演示，日期取自最后一个交易日。
export const closes: [string, number][] = [
  ['2026-09-21', 56.88],
  ['2026-09-22', 57.86],
  ['2026-09-23', 58.62],
  ['2026-09-24', 56.2],
  ['2026-09-28', 53.8],
  ['2026-09-29', 55.55],
  ['2026-09-30', 54.79],
  ['2026-10-08', 50.52],
  ['2026-10-09', 51.0],
  ['2026-10-12', 48.34],
  ['2026-10-13', 46.99],
  ['2026-10-14', 46.0],
  ['2026-10-15', 43.59],
  ['2026-10-16', 45.02],
  ['2026-10-19', 41.52],
  ['2026-10-20', 40.32],
  ['2026-10-21', 40.97],
  ['2026-10-22', 39.7],
  ['2026-10-23', 42.85],
  ['2026-10-26', 42.66],
  ['2026-10-27', 43.0],
  ['2026-10-28', 44.36],
  ['2026-10-29', 42.87],
  ['2026-10-30', 41.8],
  ['2026-11-02', 41.72],
  ['2026-11-03', 38.8],
  ['2026-11-04', 44.09],
  ['2026-11-05', 42.53],
  ['2026-11-06', 40.41],
  ['2026-11-09', 39.99],
  ['2026-11-10', 40.45],
  ['2026-11-11', 42.07],
  ['2026-11-12', 40.97],
  ['2026-11-13', 39.98],
  ['2026-11-16', 38.34],
  ['2026-11-17', 36.19],
  ['2026-11-18', 36.91],
  ['2026-11-19', 37.5],
  ['2026-11-20', 35.16],
  ['2026-11-23', 35.9],
  ['2026-11-24', 36.26],
  ['2026-11-25', 33.6],
  ['2026-11-26', 32.69],
  ['2026-11-27', 36.93],
  ['2026-11-30', 39.82],
  ['2026-12-01', 39.27],
  ['2026-12-02', 39.45],
  ['2026-12-03', 39.1],
  ['2026-12-04', 39.3],
  ['2026-12-07', 39.0],
  ['2026-12-08', 39.9],
  ['2026-12-09', 40.9],
  ['2026-12-10', 41.75],
  ['2026-12-11', 39.77],
  ['2026-12-14', 40.3],
  ['2026-12-15', 40.07],
  ['2026-12-16', 40.23],
  ['2026-12-17', 40.52],
  ['2026-12-18', 41.38],
  ['2026-12-21', 40.5],
]
// 腾讯证券 · hk00700 · 不复权日线，独立于用户上传的估值工作簿。
// https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=hk00700,day,2026-11-20,2026-12-21,23,
const tencentCloses: [string, number][] = [
  ['2026-11-24', 341.6],
  ['2026-11-25', 337.4],
  ['2026-11-26', 341],
  ['2026-11-27', 352],
  ['2026-11-30', 359.2],
  ['2026-12-01', 350],
  ['2026-12-02', 345],
  ['2026-12-03', 341.8],
  ['2026-12-04', 334.4],
  ['2026-12-07', 339.2],
  ['2026-12-08', 349.4],
  ['2026-12-09', 347.6],
  ['2026-12-10', 349.4],
  ['2026-12-11', 347.2],
  ['2026-12-14', 351.2],
  ['2026-12-15', 345.4],
  ['2026-12-16', 342.4],
  ['2026-12-17', 342],
  ['2026-12-18', 341],
  ['2026-12-21', 349.4],
]

export const signed = (value: number) => (value > 0 ? '+' : '') + value.toFixed(2)
function closingQuote(history: [string, number][], currency: string, source: string) {
  const [date, price] = history.at(-1)!
  const previous = history.at(-2)![1]
  const delta = price - previous
  const dayMove = signed((delta / previous) * 100) + '%'
  const preview = history.slice(-20).map(([, value]) => value)
  return { date, price, currency, source, previous, delta, dayMove, history, preview }
}
export type ClosingQuote = ReturnType<typeof closingQuote>
const cxmtQuote = closingQuote(closes, '元', 'WeStock')
const tencentQuote = closingQuote(tencentCloses, '港元', '腾讯证券')

export function quoteFor(name: string, code?: string) {
  if (name === '长鑫科技' && code === '688825.SH') return cxmtQuote
  if (name === '腾讯控股' && (code === '0700.HK' || code === '00700.HK')) return tencentQuote
}

// Retain only observations available in the two saved WeStock snapshots.
export function researchQuote(name: string) {
  if (name === '长鑫科技')
    return closingQuote([...closes, ['2026-12-25', 36.98], ['2026-12-28', 36.44]], '元', 'WeStock')
  if (name === '腾讯控股')
    return closingQuote(
      [...tencentCloses, ['2026-12-24', 359], ['2026-12-28', 351.8]],
      '港元',
      '腾讯证券 · WeStock',
    )
}
export const { date: quoteDate, price: closePrice, delta, dayMove } = cxmtQuote
const { previous } = cxmtQuote
export const premium = (value: string, price = closePrice) => signed((Number(value) / price - 1) * 100) + '%'
export const asksPrice = (q: string) => /股价|现价|收盘|行情|涨跌|价差|市价|多少钱一股/.test(q)
export function requestedClose(question: string) {
  const match = question.match(/(?:^|[^\d])(?:(20\d{2})[-/.年])?(\d{1,2})[-/.月](\d{1,2})(?!\d)/)
  if (!match) return closes.at(-1)
  const date = [match[1] ?? quoteDate.slice(0, 4), match[2].padStart(2, '0'), match[3].padStart(2, '0')].join(
    '-',
  )
  return closes.find(([day]) => day === date)
}

export const marketDoc: Evidence = {
  ref: 'cxmt-market-' + quoteDate,
  snapshot: true,
  entities: ['长鑫科技'],
  name: '长鑫科技 · 收盘行情',
  type: 'sheet',
  location: 'WeStock · 688825.SH · ' + quoteDate,
  text:
    quoteDate +
    ' 长鑫科技收盘价 ' +
    closePrice.toFixed(2) +
    ' 元，较前收盘价 ' +
    previous.toFixed(2) +
    ' 元变动 ' +
    signed(delta) +
    ' 元（' +
    dayMove +
    '）。',
  takeaway: 'WeStock 不复权日线，收盘快照，不代表实时价格。',
  rows: [
    ['交易日', '收盘价（元）'],
    ...closes
      .slice()
      .reverse()
      .map(([date, price]) => [date, price.toFixed(2)]),
  ],
}
