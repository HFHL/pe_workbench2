import type { Notice } from '../api.ts'

// Canonical cells in the generated disclosure workbook, independent of the
// coordinates or column order of any valuation template supplied by a user.
export const accounts = {
  IS: [
    '营业收入',
    '营业成本',
    '毛利率',
    '税金及附加',
    '销售费用',
    '管理费用',
    '研发费用',
    '财务费用',
    '营业利润',
    '利润总额',
    '所得税费用',
    '归母净利润',
  ],
  BS: [
    '货币资金',
    '应收票据',
    '应收账款',
    '预付款项',
    '存货',
    '流动资产合计',
    '长期股权投资',
    '固定资产',
    '在建工程',
    '无形资产',
    '资产总计',
    '短期借款',
    '应付票据',
    '应付账款',
    '流动负债合计',
    '长期借款',
    '负债合计',
    '所有者权益合计',
  ],
  CF: [
    '销售商品、提供劳务收到的现金',
    '收到的税费返还',
    '经营活动现金流入小计',
    '经营活动现金流出小计',
    '经营现金流',
    '投资活动现金流入小计',
    '投资活动现金流出小计',
    '投资活动产生的现金流量净额',
    '资本开支',
    '筹资活动产生的现金流量净额',
    '现金及现金等价物净增加额',
    '期末现金及现金等价物余额',
  ],
}
export function entries(notice: Notice) {
  return Object.entries(accounts).flatMap(([sheet, labels], index) =>
    labels.flatMap((label, i) => {
      const fact = notice.facts.find(
        (f) => f.label === label && /^(财务报告|交易所公告) · /.test(f.source.label),
      )
      return fact ? [{ ...fact, index, row: i + 3, ref: sheet + '!B' + (i + 3) }] : []
    }),
  )
}
export function gap(notice: Notice) {
  const lines = entries(notice)
  const [assets, debt, equity] = ['资产总计', '负债合计', '所有者权益合计'].map(
    (key) => lines.find((f) => f.label === key)?.value,
  )
  if (assets === undefined || debt === undefined || equity === undefined) return
  return Number((assets - debt - equity).toFixed(8))
}
