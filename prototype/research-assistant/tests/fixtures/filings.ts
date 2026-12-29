import { extract, type Kind } from '../../src/season/pool/extract.ts'
import { assess, type Evaluate, type Report } from '../../src/season/pool/report.ts'

const examples = [
  ['澜起科技', '688008.SH', 4.2],
  ['天齐锂业', '002466.SZ', -8.4],
  ['立讯精密', '002475.SZ', 0.4],
  ['隆基绿能', '601012.SH', -5.1],
  ['宁德时代', '300750.SZ', -0.2],
] as const
export const roster = Array.from({ length: 52 }, (_, i) => {
  const [name, code, gap] = examples[i] ?? [
    '演示标的 ' + String(i + 1).padStart(2, '0'),
    'SIM' + (i + 1),
    i < 9 ? -3 - i / 5 : i < 29 ? 2 + i / 4 : ((i % 9) - 4) / 3,
  ]
  return { name, code, period: '2026Q3', demo: true, gap }
})

function samples(index: number) {
  const company = roster[index]
  const expected = 10 + index
  const actual = Number((expected * (1 + company.gap / 100)).toFixed(4))
  const margin = index === 0 ? 36.8 : index === 1 ? 31.2 : index === 3 ? 31.6 : 35 + ((index % 6) - 3) * 0.4
  const utilization = 91 - (index % 12)
  const money = (rate: number) => Number((actual * rate).toFixed(1)) + ' 亿元'
  const revenue = '营业收入 ' + actual + ' 亿元'
  const gross = '毛利率 ' + margin + '%'
  const capacity = '二期产能利用率 ' + utilization + '%'
  const packet = (kind: Kind, text: string, page = 0) =>
    extract(kind, '演示 · ' + company.name + ' ' + company.period, [{ number: page, text }])
  return [
    packet('交易所公告', revenue + '，' + gross + '。'),
    extract('财务报告', '演示 · ' + company.name + ' ' + company.period, [
      {
        number: 9,
        text:
          '资产总计 ' +
          (80 + index * 4) +
          ' 亿元，负债合计 ' +
          (30 + index) +
          ' 亿元，所有者权益合计 ' +
          (50 + index * 3) +
          ' 亿元，货币资金 ' +
          (11 + index) +
          ' 亿元。',
      },
      { number: 11, text: revenue + '，归母净利润 ' + money(0.23) + '。' },
      { number: 13, text: '经营现金流 ' + money(0.27) + '，资本开支 ' + money(0.06) + '。' },
      { number: 42, text: gross + '。高端产品收入占比 ' + (38 + (index % 7)) + '%。' },
    ]),
    packet('访谈转写', '[08:12] ' + capacity + '。'),
    packet('协作导出', '会议摘录核对，' + capacity + '。'),
    packet('行业研报', '行业预期毛利率 35%。', 6),
    packet('底稿说明', '营业收入 ' + expected + ' 亿元，毛利率 35%。'),
  ]
}

// Bounded asynchronous lanes keep other tasks moving while waiting for each read.
// The pause represents arrival of each local sample, not measured model performance.
export async function rehearse(
  batch: string,
  complete: (row: Report) => void,
  evaluate?: Evaluate,
  pause = () => new Promise<void>((resolve) => setTimeout(resolve, 115)),
  start?: (name: string) => void,
) {
  let next = 0
  async function worker() {
    while (next < roster.length) {
      const i = next++,
        { name, code, period, demo } = roster[i]
      const input = { name, code, period, demo, id: batch + '-' + i }
      start?.(name)
      const time = performance.now()
      let row: Report
      try {
        await pause()
        row = assess({ ...input, packets: samples(i) }, evaluate)
      } catch (error) {
        row = {
          ...assess({ ...input, packets: [] }),
          error: error instanceof Error ? error.message : '读取失败',
        }
      }
      complete({ ...row, elapsed: Math.round(performance.now() - time) })
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
}
