import { bookFor } from './personal.ts'
import { projectSources } from './filing.ts'
import { refs, revise } from './core.ts'
import type { Company } from './board.ts'
import { snapshotFor, models } from './companyModels.ts'
import { findExcerpt } from './workspace.ts'
import { latestWorkbook, priceLabel } from './importedModel.ts'
import type { Evidence, Project, State } from './types.ts'

export type Comparison = {
  title: string
  summary: string
  rows?: string[][]
  items: { title: string; detail: string; doc?: Evidence }[]
}

export function compareDocuments(docs: Evidence[], query: string): Comparison {
  const items = docs.map((doc) => ({ title: doc.name, detail: findExcerpt(doc, query), doc }))
  const summaries = items.map((item) => item.title + '：' + item.detail)
  return { title: '资料对照', summary: summaries.join('\n'), items }
}
export function compareCompanies(companies: Company[]): Comparison {
  const items = companies.map((c) => ({
    title: c.name,
    detail: c.summary,
    doc: bookFor(c.owner) ?? c.materials[0],
  }))
  const valuations = companies.map((c) => {
    const revised = bookFor(c.owner)
    if (revised) return revised.text
    const imported = latestWorkbook(c.primary)?.imported,
      snapshot = snapshotFor(c.primary)
    return imported
      ? '目标价 ' + priceLabel(imported)
      : snapshot
        ? '每股估值 ' + snapshot.after + ' ' + snapshot.unit
        : '缺少模型'
  })
  const rows = [
    ['指标', ...companies.map((c) => c.name)],
    [
      '收盘快照',
      ...companies.map((c) =>
        c.quote ? c.quote.price.toFixed(2) + ' ' + c.quote.currency + ' · ' + c.quote.date : '暂无快照',
      ),
    ],
    ['模型口径', ...valuations],
    ['最近判断', ...companies.map((c) => c.title)],
  ]
  return {
    title: '公司对比',
    summary: companies.map((c, i) => c.name + ' · ' + valuations[i]).join('。') + '。币种和口径分别保留。',
    rows,
    items,
  }
}
export function compareForecast(p: Project): Comparison | undefined {
  const model = snapshotFor(p)
  if (model !== models.cxmt) return
  const report = p.docs.find((doc) => doc.ref === 'cxmt-snapshot-0')
  if (!report) return
  const { value, threshold } = model.signal
  const margin = report.text.match(/毛利率为 ([\d.]+)%，原预测为 ([\d.]+)%/)
  const rows = [
    ['指标', '本季实际', '原预测', '差异'],
    ['归母净利（亿元）', value.toFixed(2), threshold.toFixed(2), (value - threshold).toFixed(2) + ' 亿元'],
  ]
  if (margin)
    rows.push([
      '毛利率',
      margin[1] + '%',
      margin[2] + '%',
      (Number(margin[1]) - Number(margin[2])).toFixed(2) + ' 个百分点',
    ])
  return {
    title: p.name + ' · 2026 年三季度预期差',
    rows,
    summary:
      '三季度归母净利 ' +
      value +
      ' 亿元，原预测 ' +
      threshold +
      ' 亿元，高出 ' +
      (value - threshold).toFixed(2) +
      ' 亿元。',
    items: [{ title: report.name, detail: report.text, doc: report }],
  }
}

export function compareRelease(p: Project, index: number): Comparison | undefined {
  const release = p.releases[index]
  if (!release) return
  const fields = [
    'title',
    'body',
    'risk',
    'analysis',
    'challenge',
    'scenario',
    'questions',
    'kind',
    'observation',
    'quote',
    'comparison',
  ] as const
  const labels = [
    '标题',
    '判断',
    '风险',
    '分析',
    '验证',
    '测算',
    '追问',
    '稿件类型',
    '跟踪复核',
    '管理层原话',
    '同期对比',
  ]
  const rows = fields.flatMap((key, i) =>
    release.draft[key] === p.draft[key]
      ? []
      : [[labels[i], release.draft[key] || '未填写', p.draft[key] || '未填写']],
  )
  const original = release.refs.join('\n'),
    current = refs(p).join('\n')
  if (original !== current) rows.push(['引用', original || '无', current || '无'])
  if (JSON.stringify(release.draft.checked ?? []) !== JSON.stringify(p.draft.checked ?? []))
    rows.push([
      '追问核实情况',
      String(release.draft.checked?.length ?? 0) + ' 项已核实',
      String(p.draft.checked?.length ?? 0) + ' 项已核实',
    ])
  return {
    title: p.name + ' · 版本对比',
    summary: rows.length
      ? '与 V' + (index + 1) + ' 相比，变动章节有' + rows.map((r) => r[0]).join('、') + '。'
      : '所核对的正文与该定稿一致。',
    rows: [['章节', 'V' + (index + 1), '当前稿件'], ...rows],
    items: [],
  }
}

// The evidence array is append-only. Undo detaches citations from the draft,
// without invalidating older versions or moving library originals.
export function writeComparison(state: State, p: Project, comparison: Comparison) {
  const content = comparison.title + '\n' + comparison.summary
  const docs = [...p.docs]
  const sources = new Set(p.draft.sources)
  for (const doc of projectSources(
    state,
    comparison.items.flatMap((item) => (item.doc ? [item.doc] : [])),
  )) {
    let index = docs.findIndex((other) => other === doc || (!!doc.ref && other.ref === doc.ref))
    if (index === -1) index = docs.push(doc) - 1
    sources.add(index)
  }
  const body = p.draft.body.includes(content)
    ? p.draft.body
    : [p.draft.body, content].filter(Boolean).join('\n\n')
  return revise(docs.length === p.docs.length ? p : { ...p, docs }, { body, sources: [...sources] })
}
