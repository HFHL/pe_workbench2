import type { Evidence } from './types.ts'

// 长鑫科技.xlsx 2026-11-23 — PL!BE25 (百万元), Discount PE!H27/H36/K2.
// Preserve H29 as a historical result. Only the forward share count changes here.
export const originalShares = 66880.88608 / 100
export const issuedShares = 67884099077 / 1e8
export const profit = 743643.554890282 / 100
export const multiple = 16.6422151905471
export const discount = 0.12685
const years = 3
export const presentValue = (earnings = profit, pe = multiple, rate = discount, shares = issuedShares) =>
  ((earnings / shares) * pe) / (1 + rate) ** years
const original = presentValue(profit, multiple, discount, originalShares)
const calculated = presentValue()
export const before = Math.round(original)
export const after = Math.round(calculated)
export const decline = ((1 - after / before) * 100).toFixed(2) + '%'
const changeSummary =
  '按超额配售后的总股本测算，每股估值由 ' +
  before +
  ' 元下调至 ' +
  after +
  ' 元，本次股本调整未改变盈利预测。'
export const historicalEPS = '2026 年三季度基本及稀释每股收益均为 0.8376 元，采用三季报披露值。'
export const epsExplanation =
  '公告基本每股收益使用季度加权平均股数。原表用固定股数算出的 0.8139 元仅用于解释差异，不计入历史业绩。'
export const sourceLinks: Record<string, string> = {
  'cxmt-snapshot-0': 'https://static.cninfo.com.cn/finalpage/2026-10-31/1225649723.PDF#page=2',
  'cxmt-allotment': 'https://static.cninfo.com.cn/finalpage/2026-08-29/1225529556.PDF#page=1',
}
export const allotment: Evidence = {
  ref: 'cxmt-allotment',
  snapshot: true,
  entities: ['长鑫科技'],
  name: '长鑫科技 · 超额配售结果',
  type: 'report',
  location: '2026-08-29 · 公告 2026-004 · 第 1 页',
  text: '公司于 2026 年 8 月 25 日全额行使超额配售选择权，新增发行 1,003,213,000 股，总股本由 66,880,886,077 股增至 67,884,099,077 股。',
  takeaway: '本次测算将最新披露的总股本用于未来每股收益。历史每股收益按各期公告列示。',
}
export const originalModel: Evidence = {
  name: '长鑫科技 · 折现市盈率模型',
  type: 'sheet',
  location: '长鑫科技.xlsx · Discount PE!H29',
  text:
    '原工作簿以 ' +
    originalShares.toFixed(2) +
    ' 亿股测算，折现后取整为 ' +
    before +
    ' 元/股。该值保留作股本调整前的对照。',
  takeaway: '2026-11-23 原模型快照。调整后的测算单独列示，原表保持不变。',
  rows: [
    ['项目', '原模型', '单元格'],
    ['2030 年归母净利', profit.toFixed(2) + ' 亿元', 'PL!BE25'],
    ['2030 年稀释每股收益', (profit / originalShares).toFixed(4) + ' 元', 'PL!BE27'],
    ['市盈率', multiple.toFixed(4) + ' 倍', 'H27'],
    ['折现前每股价值', ((profit / originalShares) * multiple).toFixed(2) + ' 元', 'H28'],
    ['折现率', '12.685%', 'H36'],
    ['折现年数', '3 年', 'K2'],
    ['折现后每股价值', before + ' 元', 'H29'],
  ],
}
export const adjustment: Evidence = {
  ref: 'cxmt-adjusted-pe',
  snapshot: true,
  entities: ['长鑫科技'],
  name: '长鑫科技 · 股本调整测算',
  type: 'sheet',
  location: '本地测算 · 2026-11-23 模型与超额配售公告',
  text:
    changeSummary +
    '按取整后估值计算，下调 ' +
    decline +
    '。本次仅将预测股数由 ' +
    originalShares.toFixed(2) +
    ' 亿股更新至 ' +
    issuedShares.toFixed(2) +
    ' 亿股。',
  takeaway:
    '2030 年归母净利预测 ' +
    profit.toFixed(2) +
    ' 亿元、市盈率 ' +
    multiple.toFixed(4) +
    ' 倍、折现率 12.685% 和折现期 3 年均沿用原表。每股收益乘以市盈率，折现后按原表规则取整到元。',
  rows: [
    ['项目', '原模型', '按公告股本测算'],
    ['预测股数（亿股）', originalShares.toFixed(2), issuedShares.toFixed(2)],
    ['2030 年每股收益（元）', (profit / originalShares).toFixed(4), (profit / issuedShares).toFixed(4)],
    [
      '折现前每股价值（元）',
      ((profit / originalShares) * multiple).toFixed(2),
      ((profit / issuedShares) * multiple).toFixed(2),
    ],
    ['折现后每股价值（元）', original.toFixed(2), calculated.toFixed(2)],
    ['每股估值（元）', String(before), String(after)],
  ],
}
