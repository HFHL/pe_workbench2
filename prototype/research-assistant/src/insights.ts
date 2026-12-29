import type { Detail, Evidence, Lens } from './types.ts'
import { readTable } from './tabular.ts'
import { identify, lenses, topics, unique } from './intent.ts'

export function inferTopic(files: Evidence[], prior?: Lens, preference?: string): Lens {
  const matches = topics.map((topic) => ({
    topic,
    count: files.filter((d) => lenses[topic].pattern.test(d.name + ' ' + d.text)).length,
    title: files.some((d) => lenses[topic].pattern.test(d.name)),
  }))
  const pref = preference && detectPreference(preference)
  const found = matches.filter((m) => m.count > 0)
  if (!found.length) return prior ?? 'overview'
  const named = found.find((m) => m.title)
  if (named) return named.topic
  return found.sort(
    (a, b) =>
      b.count - a.count ||
      Number(b.topic === prior) - Number(a.topic === prior) ||
      Number(b.topic === pref) - Number(a.topic === pref),
  )[0].topic
}
function detectPreference(text: string) {
  // Only give one explicit preference extra weight, not the default multi-factor research framework.
  const selected = topics.filter((topic) => lenses[topic].pattern.test(text))
  return selected.length === 1 ? selected[0] : undefined
}
function metrics(text: string, topic: Lens) {
  const metric =
    topic === 'margin'
      ? /毛利率|净利率|gross margin/i
      : topic === 'share'
        ? /市场占有率|市场份额|市占率|销售份额|market share/i
        : topic === 'retention'
          ? /(?:金额|客户数|合同)?续费率|订阅收入占比|续约率/
          : undefined
  const label = metric?.exec(text)
  if (!label) return {}
  const str = text.slice(label.index + label[0].length).replaceAll('％', '%')
  // A price assumption, growth rate and actual level are different observations.
  if (
    /预期|预计|目标|假设|预测|如果|希望|增速|同比[增长下降]|增幅|降幅/.test(
      text.slice(Math.max(0, label.index - 9), label.index + label[0].length + 4),
    )
  )
    return {}
  const match = str.match(
    /^[\s:：,，=]*?(?:(?:由去年同期的|从去年同期的|由上年同期的|从上年同期的|从|由|为|是|达到|升至|降至|回升至|恢复至|增至|跌至|约为|约|达|录得|已达|本期为|本季为|本季度为|上年同期为|上年为|去年为|今年为|本年为)\s*)?(\d{1,3}(?:\.\d+)?)\s*%/,
  )
  if (!match || Number(match[1]) > 100) return {}
  const first = Number(match[1])
  const next = str.slice(match[0].length).trim()
  const prior = next.match(
    /^[，,、]?\s*(?:上年同期|去年同期|上年|去年|同期|上期|上季|前期)(?:为|是)?\s*(\d+(?:\.\d+)?)\s*%/,
  )
  const trend = next.match(
    /^[，,、]?\s*(?:(?:本季|今年|本期|同比|本年)?(?:(?:涨|上涨|上升|升|降|下降|下跌|跌|下滑|提高|达|增|回落|恢复|回升|增长|提升|减少|下调|扩大|收窄)(?:到|至)|变为|达到|到|→)|本期为|今年为)\s*(\d+(?:\.\d+)?)\s*%/,
  )
  if ((/(?:从|由|去年为|上年为|上年同期为)/.test(match[0]) && !trend) || (trend && Number(trend[1]) > 100))
    return {}
  return {
    metric: /gross margin/i.test(label[0]) ? '毛利率' : /market share/i.test(label[0]) ? '市场份额' : label[0],
    value: trend && Number(trend[1]) <= 100 ? Number(trend[1]) : first,
    before:
      prior && Number(prior[1]) <= 100 ? Number(prior[1]) : trend && Number(trend[1]) <= 100 ? first : undefined,
  }
}

const detailedTerms =
  /回款周期|应收账款周转天数|周转天数|应收账款|账期|账龄|经营现金流|现金流|回款|逾期|净利率|毛利率|单位成本|净利润|销售费用|净利润率|营业收入|营收|订单|销量|续费率/g
function excerpts(doc: Evidence, topic: Lens, name: string, terms: string[]) {
  const table = readTable(doc, topic, name)
  if (table || /\.(?:csv|tsv|xlsx)$/i.test(doc.name)) return table
  // The issuer in the filename is not necessarily the company mentioned in every sentence.
  const mentioned = unique([...(doc.entities ?? []), ...identify(doc.text, [], 'document')])
  const others = mentioned.filter((n) => n !== name)
  const pieces = doc.text
    .split(/[\r\n]+|(?<=[。；;！？])/)
    .flatMap((sentence) => {
      // A comma can delimit two firms or just two periods of the same metric.
      // Split it only when it leads into a company name.
      if (!others.length) return [sentence]
      const chunks: string[] = []
      let start = 0
      for (const mark of sentence.matchAll(/[,，]/g)) {
        const after = mark.index + 1
        if (mentioned.some((n) => sentence.slice(after).trimStart().startsWith(n))) {
          chunks.push(sentence.slice(start, mark.index))
          start = after
        }
      }
      chunks.push(sentence.slice(start))
      return chunks
    })
    .map((s) => s.trim())
    .filter(Boolean)
  const related = pieces.filter((s) => topic === 'overview' || lenses[topic].pattern.test(s))
  const attributable = related.filter((s) => !others.some((n) => s.includes(n)))
  const direct = attributable.filter((s) => s.includes(name))
  const eligible = others.length ? direct : attributable
  const precise = terms.length ? eligible.filter((s) => terms.some((t) => s.includes(t))) : []
  const matches = precise.length ? precise : direct.length ? direct : eligible
  if (!matches.length) return
  const rows = matches.map((piece) => {
    const at = topic === 'overview' ? 0 : Math.max(0, piece.search(lenses[topic].pattern))
    const start = Math.max(0, at - 55)
    const excerpt = (start ? '…' : '') + piece.slice(start, start + 190) + (piece.length > start + 190 ? '…' : '')
    return { name, ref: doc.ref!, excerpt, ...metrics(piece, topic) }
  })
  return rows.find((r) => r.value != null) ?? rows.find((r) => /\d/.test(r.excerpt)) ?? rows[0]
}
const fmt = (v: number) => String(+v.toFixed(3))
export const shift = (row: Detail) =>
  row.before == null || row.value == null ? null : +(row.value - row.before).toFixed(3)
const diff = (n: number) => (n === 0 ? '持平' : (n > 0 ? '上升 ' : '下降 ') + fmt(Math.abs(n)) + ' 个百分点')
export const point = (r: Detail) =>
  r.value == null
    ? r.excerpt
    : r.before == null
      ? '为 ' + r.value + '%'
      : '从 ' + r.before + '% 变为 ' + r.value + '%'
export function compare(rows: Detail[], topic: Lens) {
  const [first, second] = rows
  const metric = first.metric
  if (!metric || rows.some((r) => r.value == null || r.metric !== metric)) return
  const list = rows.map((r) => r.name + point(r)).join('，')
  if (rows.length === 1) {
    const d = shift(first)
    return first.name + '的' + metric + point(first) + (d != null ? '，' + diff(d) : '') + '。'
  }
  if (rows.length !== 2 || shift(first) == null || shift(second) == null) return metric + '方面，' + list + '。'
  const [ahead, behind] = shift(first)! >= shift(second)! ? [first, second] : [second, first]
  const a = shift(ahead)!,
    b = shift(behind)!
  if (topic === 'share' && a > 0 && b <= 0)
    return (
      ahead.name +
      '的' +
      metric +
      diff(a) +
      '，达到 ' +
      ahead.value +
      '%。' +
      behind.name +
      diff(b) +
      '，本期为 ' +
      behind.value +
      '%。'
    )
  if (topic === 'margin' && a < 0 && b < a)
    return (
      ahead.name +
      '的' +
      metric +
      '更稳，只下降了 ' +
      fmt(-a) +
      ' 个百分点。' +
      behind.name +
      '下降了 ' +
      fmt(-b) +
      ' 个百分点，本期为 ' +
      behind.value +
      '%。'
    )
  if (a > 0 && b <= 0)
    return (
      ahead.name +
      '的' +
      metric +
      diff(a) +
      '至 ' +
      ahead.value +
      '%，' +
      behind.name +
      diff(b) +
      '至 ' +
      behind.value +
      '%。'
    )
  return metric + '方面，' + list + '。'
}
const investigation: Record<Lens, string> = {
  margin: '先把毛利率的变化拆成售价、产品组合和单位成本三部分，找出主要原因。',
  share: '先统一市场范围和销量口径，再比较公司出货量与行业增速，区分份额提升和市场整体增长。',
  cash: '先比较收入和应收账款的增速，再核对账龄和期后收款，区分账期放宽与逾期风险。',
  demand: '先把销量增长和价格变动分开，再核对订单能否转化成实际收入。',
  retention: '先区分按金额和按客户数的续费率，再看老客户扩单能否抵消流失。',
  inventory: '先对照公司发货、渠道库存和终端销售，核实增长来自补货还是实际需求。',
  moat: '先看客户为什么选它、换一家要付出什么代价，再核对提价和客户流失情况。',
  overview: '先弄清公司靠什么赚钱、收入从哪里增长，再核对利润有没有变成现金。',
}
function analyze(subjects: string[], topic: Lens, docs: Evidence[], question: string, batch: string[]) {
  const terms = (question.match(detailedTerms) ?? []).filter((t) => lenses[topic].pattern.test(t))
  const rows: Detail[] = []
  const lens = lenses[topic]
  for (const name of subjects) {
    const choices: Detail[] = []
    // Each explicitly supplied filing may tell a different part of the same story.
    for (const doc of docs) {
      if (!doc.entities?.includes(name)) continue
      const row = excerpts(doc, topic, name, terms)
      if (!row) continue
      choices.push(row)
      if (!terms.length && (batch.length <= 1 || choices.length >= 3)) break
    }
    const requested = terms.flatMap((t) => choices.find((r) => r.excerpt.includes(t)) ?? [])
    const supplied = choices.filter((r) => batch.includes(r.ref))
    const matches = requested.length ? unique(requested) : supplied.length ? supplied : choices.slice(0, 1)
    rows.push(...matches.slice(0, 3))
  }
  const covered = new Set(rows.map((r) => r.name))
  const repeated = covered.size !== rows.length
  const gap =
    covered.size === subjects.length
      ? lens.gap
      : '还缺' + subjects.filter((n) => !rows.some((r) => r.name === n)).join('、') + '的' + lens.need + '。'
  const title =
    topic === 'share' && subjects.length > 1
      ? '谁在扩大市场份额？'
      : topic === 'margin' && subjects.length > 1
        ? '谁的盈利能力更稳？'
        : subjects.slice(0, 2).join('与') + '的' + lens.label
  const channel = rows.filter((r) => /抽样|渠道样本|样本渠道|受访门店/.test(r.excerpt))
  const mixed = channel.length > 0 && channel.length !== rows.length
  const summary = rows.length && !mixed && !repeated ? compare(rows, topic) : undefined
  let answer =
    summary || unique(rows.map((r) => (r.excerpt.includes(r.name) ? '' : r.name + ' · ') + r.excerpt)).join('\n')
  if (!rows.length)
    answer = docs.length
      ? '目前的资料里没有找到能直接核对' + lens.label + '的披露。'
      : '关于' + subjects.join('、') + '的' + lens.label + '，' + investigation[topic]
  if (
    repeated &&
    topic === 'cash' &&
    rows.some((r) => r.excerpt.includes('账期')) &&
    rows.some((r) => r.excerpt.includes('回款周期'))
  ) {
    answer += '\n合同约定和实际收款是两种口径，需要按同一批客户和发票核对。'
  }
  if (mixed) {
    answer += '\n这些材料的统计口径不同，暂不据此比较表现。'
    for (const r of rows) delete r.metric
  } else if (channel.length) answer = '从渠道样本看，' + answer + ' 样本只覆盖受访渠道，不能直接代表全市场。'
  return { title, answer, gap, rows, used: unique(rows.map((r) => r.ref)) }
}
export function synthesize(
  subjects: string[],
  topic: Lens,
  docs: Evidence[],
  others: Lens[] = [],
  question = '',
  batch: string[] = [],
) {
  const primary = analyze(subjects, topic, docs, question, batch)
  if (!others.length) return primary
  const topics = unique([topic, ...others])
  const results = [primary, ...topics.slice(1).map((t) => analyze(subjects, t, docs, question, batch))]
  const missing = results.filter((r) => r.gap.startsWith('还缺'))
  const rows = results.flatMap((r) => r.rows)
  return {
    title: topics.map((t) => lenses[t].label).join('、'),
    answer: unique(results.map((r) => r.answer)).join('\n'),
    gap: unique((missing.length ? missing : results).map((r) => r.gap)).join('\n'),
    rows: rows.filter(
      (r, i) => rows.findIndex((m) => m.name === r.name && m.ref === r.ref && m.excerpt === r.excerpt) === i,
    ),
    used: unique(results.flatMap((r) => r.used)),
  }
}
