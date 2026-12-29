import {
  before,
  after,
  originalModel,
  historicalEPS,
  profit,
  issuedShares,
  originalShares,
  epsExplanation,
  adjustment,
  allotment,
  sourceLinks,
} from './cxmtImpact.ts'
import { outsideMarket } from './intent.ts'
import { marketDoc, asksPrice, premium, requestedClose, quoteDate } from './market.ts'
import { defaults, newProject } from './examples.ts'
import { addWatch, previewWatch } from './core.ts'
import type { Evidence, Project, State } from './types.ts'

// Read-only extracts from out/model-update-acceptance-20261123/{长鑫科技,地平线}.xlsx
// and its acceptance report. Keep model outputs distinct from editable margin scenarios.
export const snapshotDate = '2026-11-23'
export const sourceLabel = (doc: Evidence) =>
  doc.original
    ? '本机原件'
    : doc.ref && sourceLinks[doc.ref]
      ? '公司公告'
      : doc.ref === adjustment.ref
        ? '股本调整测算'
        : doc.ref === marketDoc.ref
          ? '行情快照'
          : doc.snapshot
            ? '模型快照'
            : doc.local
              ? '本机摘录'
              : '资料摘录'

export type Snapshot = {
  name: string
  code: string
  sector: string
  method: string
  margin: number
  unit: string
  before: string
  after: string
  series: { scope: string; label: string; periods: string[]; values: number[]; unit: string }
  headline: string
  framework: string
  question: string
  challenge: string
  signal: { metric: string; threshold: number; value: number }
  result: Evidence
  valuation: Evidence
  detail: Evidence
}

export const models: Record<string, Snapshot> = {
  cxmt: {
    name: '长鑫科技',
    code: '688825.SH',
    sector: 'DRAM 存储',
    method: '折现市盈率',
    margin: 89.53,
    unit: '元/股',
    before: String(before),
    after: String(after),
    series: {
      scope: '单季口径',
      label: '季度营收',
      periods: ['2026 Q1', '2026 Q2', '2026 Q3'],
      values: [508, 995.1, 1187.14],
      unit: '亿元',
    },
    headline: '三季度超预期，四季度归母净利预测下调',
    framework: '拆分 DRAM 价格、出货量和成本对毛利率的影响，评估少数股东损益对盈利预测的影响。',
    question: '三季度收入超预期，为什么四季度归母净利预测反而下调？',
    challenge: '若少数股东损益占比上升，收入增长可能无法带来同等幅度的归母净利增长。',
    signal: { metric: '三季度归母净利', threshold: 462.08, value: 544.35 },
    result: {
      name: '长鑫科技 · 2026 年三季度业绩',
      type: 'report',
      location: '2026-10-31 · 三季报第 1–2 页及模型 PL!Y4、Y25、Y43',
      text:
        '2026 年第三季度营收 1,187.14 亿元，比原预测高 31.49%。归母净利 544.35 亿元，比原预测高 17.80%。毛利率为 89.53%，原预测为 83.32%。' +
        historicalEPS,
      takeaway: '下表金额单位为亿元。实际每股收益采用三季报披露值，原预测和毛利率来自模型。',
      rows: [
        ['单季指标', '2026 Q1', '2026 Q2', '2026 Q3'],
        ['营业收入', '508.00', '995.10', '1,187.14'],
        ['归母净利', '247.62', '528.43', '544.35'],
      ],
    },
    valuation: adjustment,
    detail: {
      name: '长鑫科技 · 盈利预测与每股收益口径',
      type: 'sheet',
      location: '长鑫科技.xlsx · PL!Z25、BA4、BA25、Y26、BF26',
      text: '四季度归母净利预测从 600.20 亿元降至 451.18 亿元，全年归母净利预测下调 3.63%。' + historicalEPS,
      takeaway: epsExplanation + '以下预测的金额单位为人民币亿元。',
      rows: [
        ['2026 年预测', '更新前', '更新后'],
        ['四季度归母净利', '600.20', '451.18'],
        ['全年营业收入', '3,548.59', '3,832.92'],
        ['全年归母净利', '1,838.33', '1,771.58'],
      ],
    },
  },
  horizon: {
    name: '地平线',
    code: '09660.HK',
    sector: '智能驾驶芯片',
    method: '现金流折现',
    margin: 65.99,
    unit: '港元/股',
    before: '11.17',
    after: '9.40',
    series: {
      scope: '持续经营口径',
      label: '半年营收',
      periods: ['2025 H1', '2026 H1'],
      values: [15.46, 20.55],
      unit: '亿元',
    },
    headline: '上半年收入增长，经营亏损仍在扩大',
    framework: '跟踪持续经营业务的收入、毛利与研发开支，判断新增毛利能否覆盖费用增长。',
    question: '下半年研发开支是否需要重估？',
    challenge: '持续经营与合并口径的税后利润差异较大，需单独核对持续经营业务的盈利能力。',
    signal: { metric: '上半年经营亏损', threshold: 15.04, value: 16.72 },
    result: {
      name: '地平线 · 2026 年中期业绩',
      type: 'report',
      location: '地平线.xlsx · IS!R2、R4、R5、R11、R18、S18',
      text: '2026 年上半年持续经营收入由上年同期的 15.46 亿元增至 20.55 亿元，毛利率为 65.99%。同期经营亏损从 15.04 亿元扩大至 16.72 亿元，研发开支为 27.55 亿元。',
      takeaway: '持续经营税后利润 16.15 亿元，合并税后利润 37.84 亿元。表中金额单位为人民币亿元。',
      rows: [
        ['持续经营业务', '2025 H1', '2026 H1'],
        ['营业收入', '15.46', '20.55'],
        ['经营亏损', '15.04', '16.72'],
      ],
    },
    valuation: {
      name: '地平线 · 现金流折现模型',
      type: 'sheet',
      location: '地平线.xlsx · DCF!D37',
      text: '更新 2025 年销售、行政和研发费用后，DCF 每股估值由 11.17 港元降至 9.40 港元。2026 年中期数据单列披露，未改变年度模型的估值。',
      takeaway: '原表用港元股权价值除以股数。中期业绩缺少同口径的半年度预测列，未直接写入年度预测。',
      rows: [
        ['估值参数', '模型值', 'DCF'],
        ['股权价值', '1,247.60 亿港元', 'D35'],
        ['股数', '132.73 亿股', 'D36'],
        ['每股价值', '9.40 港元', 'D37'],
      ],
    },
    detail: {
      name: '地平线 · 2025 年全年业绩',
      type: 'report',
      location: '地平线.xlsx · IS!Q2、Q4、Q11、F87',
      text: '2025 年合并收入为 37.58 亿元，毛利为 24.26 亿元，经营亏损为 33.39 亿元。研发开支 51.54 亿元，比原预测的 30.00 亿元高 71.79%。',
      takeaway: '研发开支高于原预测。下表为全年合并口径，金额单位为人民币亿元。',
      rows: [
        ['全年指标', '2025 年实际'],
        ['营业收入', '37.58'],
        ['毛利', '24.26'],
        ['经营亏损', '33.39'],
        ['研发开支', '51.54'],
      ],
    },
  },
}

function fromModel(id: string): Project {
  const m = models[id]
  const docs = [m.result, id === 'cxmt' ? originalModel : m.valuation, m.detail].map((doc, i) => ({
    ...doc,
    ref: id + '-snapshot-' + i,
    entities: [m.name],
    snapshot: true,
  }))
  const p = newProject(m.name, m.question, docs, defaults, id)
  p.sector = m.sector
  p.framework = m.framework
  p.previous = m.detail.text
  p.headline = m.headline
  p.interpretation = m.result.text + m.valuation.text
  p.trigger = m.result.name
  p.gap = m.question
  p.last = 'draft'
  p.draft = {
    ...p.draft,
    title: p.headline,
    body: p.interpretation,
    analysis: m.detail.text,
    challenge: m.challenge,
    questions:
      m.question +
      '\n' +
      (id === 'cxmt' ? '当前市盈率能否反映 DRAM 行业的周期风险？' : '新增毛利能否覆盖研发开支的增长？'),
  }
  const { metric, threshold, value } = m.signal
  const at = Date.parse(snapshotDate + 'T12:00:00+08:00')
  const tracked = addWatch(
    p,
    { metric, threshold, direction: 'gt', frequency: '每月', weeks: 52, unit: '亿元' },
    at,
  )
  const project = previewWatch(tracked, tracked.watches[0].id, value, at)
  if (id === 'cxmt') {
    project.docs = [...project.docs, marketDoc, allotment, adjustment]
    project.draft.sources = [0, 1, 2, 4, 5]
  }
  return project
}

export function modelState(): State {
  return { schema: 1, settings: { ...defaults }, projects: [fromModel('cxmt')], entries: [] }
}

// Keep the original workbook and all existing citation indices in browser drafts.
export function refreshDisclosures(p: Project): Project {
  if (snapshotFor(p) !== models.cxmt) return p
  const previous = p.docs.find((d) => d.ref === 'cxmt-snapshot-1')
  const originalDraft =
    !p.past.length &&
    !p.future.length &&
    !p.releases.length &&
    p.id === 'cxmt' &&
    previous &&
    p.draft.analysis === p.docs.find((d) => d.ref === 'cxmt-snapshot-2')?.text &&
    p.draft.body === (p.docs.find((d) => d.ref === 'cxmt-snapshot-0')?.text ?? '') + previous.text
  const sources = [models.cxmt.result, originalModel, models.cxmt.detail]
  const docs = p.docs.map((d) => {
    if (!d.snapshot) return d
    const i = sources.findIndex((_, i) => d.ref === 'cxmt-snapshot-' + i)
    if (i >= 0)
      return { ...d, ...sources[i], ...(p.releases.length ? { name: d.name, location: d.location } : {}) }
    return [marketDoc, allotment, adjustment].find((doc) => doc.ref === d.ref) ?? d
  })
  for (const doc of [marketDoc, allotment, adjustment])
    if (!docs.some((d) => d.ref === doc.ref)) docs.push(doc)
  if (!originalDraft) return { ...p, docs }
  const m = models.cxmt
  const interpretation = m.result.text + m.valuation.text
  return {
    ...p,
    docs,
    interpretation,
    previous: m.detail.text,
    framework: m.framework,
    draft: {
      ...p.draft,
      body: interpretation,
      analysis: m.detail.text,
      questions: p.draft.questions.replace(
        '公告与模型的每股收益为何不同？',
        '当前市盈率能否反映 DRAM 行业的周期风险？',
      ),
      sources: [
        ...new Set([
          ...p.draft.sources,
          ...docs.flatMap((d, i) => (d.ref === allotment.ref || d.ref === adjustment.ref ? [i] : [])),
        ]),
      ],
    },
  }
}

// The old browser store is left intact. Carry over the user's own work, never
// re-attribute the demo drafts, comparisons or annotations to a listed company.
const demo = new Set(['澄岳科技', '砺川软件', '栖海医疗', '南辰精密', '泊舟软件'])
export const isLegacyStudy = (p: Project) => (p.subjects ?? [p.name]).some((name) => demo.has(name))
export function migrateDesk(old: State): State {
  const state = modelState()
  const personal = old.projects.filter((p) => !isLegacyStudy(p)).map((p) => ({ ...p }))
  for (const seed of state.projects) {
    const prior = personal.find((p) => p.name === seed.name)
    if (prior) {
      // Append to preserve indices in the user's drafts and earlier revisions.
      prior.docs = [...prior.docs, ...seed.docs]
      prior.snapshotId = seed.id
    } else personal.push(seed)
  }
  const removed = old.projects.filter(isLegacyStudy)
  const loose = [...(old.loose ?? []), ...removed.flatMap((p) => p.docs.filter((d) => d.local))]
    .filter((d) => !d.sample)
    .map((d) => ({ ...d, entities: d.entities?.filter((name) => !demo.has(name)) }))
  const entries = (old.entries ?? []).filter(
    (e) => !e.demo && !e.subjects.some((name) => demo.has(name)) && !removed.some((p) => p.id === e.owner),
  )
  return { ...state, settings: old.settings, projects: personal, entries, loose }
}

// Scope the new browser workspace on import only. Leave the old store intact.
export function importAShares(old: State): State {
  const projects = old.projects
    .filter(
      (p) =>
        (p.snapshotId ?? p.id) !== 'horizon' && !outsideMarket(p.name) && !p.subjects?.some(outsideMarket),
    )
    .map((p) =>
      snapshotFor(p) === models.cxmt && !p.docs.some((d) => d.ref === marketDoc.ref)
        ? { ...p, docs: [...p.docs, marketDoc] }
        : p,
    )
  const owners = new Set(projects.map((p) => p.id))
  const entries = old.entries?.filter(
    (e) => (!e.owner || owners.has(e.owner)) && !e.subjects.some(outsideMarket),
  )
  const loose = old.loose?.filter((d) => !d.entities?.some(outsideMarket))
  if (!projects.length) projects.push(fromModel('cxmt'))
  return { ...old, projects, entries, loose }
}

export function snapshotFor(p?: Project) {
  return p ? models[p.snapshotId ?? p.id] : undefined
}

// Use the exact extracts when only these snapshots are in scope. Once the user
// brings their own evidence, the normal document analysis handles that material.
export function snapshotAnswer(subjects: string[], docs: Evidence[], question: string) {
  const quote = docs.find((d) => d.ref === marketDoc.ref)
  if (quote && subjects.length === 1 && subjects[0] === models.cxmt.name && asksPrice(question)) {
    const name = subjects[0]
    const daily = requestedClose(question)
    if (!daily)
      return {
        title: '收盘行情',
        answer: '行情快照中没有该交易日的记录。请核对交易日期，或补充对应的行情资料。',
        rows: [],
        used: [],
        gap: '',
      }
    const [date, price] = daily
    const rows = [
      {
        name,
        ref: quote.ref!,
        excerpt: date === quoteDate ? quote.text : date + ' ' + name + '收盘价 ' + price.toFixed(2) + ' 元。',
      },
    ]
    const model = docs.find((d) => d.snapshot && d.name === models.cxmt.valuation.name)
    if (model && /估值|模型|差|目标价|偏离/.test(question)) {
      rows.push({
        name,
        ref: model.ref!,
        excerpt:
          snapshotDate +
          ' 模型按公告股本测算为 ' +
          models.cxmt.after +
          ' 元/股，较该收盘价 ' +
          premium(models.cxmt.after, price) +
          '。' +
          (date !== snapshotDate ? '两者日期不同。' : ''),
      })
    }
    return {
      title: rows.length > 1 ? '收盘价与模型估值' : '收盘行情',
      answer: rows.map((r) => r.excerpt).join('\n') + '\n行情为不复权收盘快照。',
      rows,
      used: rows.map((r) => r.ref),
      gap: '',
    }
  }
  const valuation = /估值|目标价|折现|DCF|市盈率|模型|H29|D37/i.test(question)
  const eps = /每股收益|EPS|加权股数|0[.]8376|0[.]8139/i.test(question)
  const capital = /股本|增发|配售|稀释|股数|129.*127|127.*129/.test(question)
  if (subjects.length === 1 && subjects[0] === models.cxmt.name && docs.length) {
    const name = subjects[0]
    const report = docs.find((d) => d.ref === 'cxmt-snapshot-0')
    const original = docs.find((d) => d.ref === 'cxmt-snapshot-1')
    const adjusted = docs.find((d) => d.ref === adjustment.ref)
    const shares = docs.find((d) => d.ref === allotment.ref)
    const detail = docs.find((d) => d.ref === 'cxmt-snapshot-2')
    const rows: { name: string; ref: string; excerpt: string }[] = []
    const cite = (doc: Evidence, excerpt = doc.text) => rows.push({ name, ref: doc.ref!, excerpt })
    const year = question.match(/20\d\d/)?.[0]
    const forward =
      eps && /2030|预测期|未来|预测|预计|远期/i.test(question) && !/三季|Q3|3Q|0[.]8376/i.test(question)
    const missingPeriod =
      eps &&
      ((year && year !== '2026' && year !== '2030') ||
        /一季|二季|四季|[124]Q|Q[124]|前三季|上半年|半年度|明年|后年/i.test(question) ||
        (year !== '2030' && /全年/.test(question)) ||
        (year === '2030' && /三季|3Q|Q3/i.test(question)) ||
        (year === '2026' && forward))
    if (eps && (adjusted || report || detail || original) && (missingPeriod || forward)) {
      if (missingPeriod || !adjusted)
        return {
          title: '每股收益',
          answer: !adjusted
            ? '当前选中的资料未提供该期间的预测每股收益。'
            : '当前摘录只有 2026 年第三季度的公告每股收益和 2030 年的预测值，未覆盖所问期间。',
          rows: [],
          used: [],
          gap: '',
        }
      cite(
        adjusted,
        '按公告股本测算，2030 年预测每股收益由 ' +
          (profit / originalShares).toFixed(4) +
          ' 元降至 ' +
          (profit / issuedShares).toFixed(4) +
          ' 元。2030 年归母净利预测维持 ' +
          profit.toFixed(2) +
          ' 亿元。',
      )
    } else if (eps && report && !forward && !missingPeriod) {
      cite(report, historicalEPS)
      if (detail && /差|口径|模型|为什么|股数|0[.]813|加权|怎么算|如何计算/.test(question))
        cite(detail, epsExplanation)
    }
    if (
      adjusted &&
      detail &&
      !eps &&
      /盈利预测|利润预测/.test(question) &&
      !/四季度|全年|三季报/.test(question)
    ) {
      cite(adjusted, '本次股本调整没有改变盈利预测，只改变了每股指标。')
      cite(detail, '此前更新三季报时，模型曾下调四季度和全年归母净利预测。')
    } else if ((valuation || capital) && (!eps || /估值|配售|股本/.test(question)) && !forward) {
      if (adjusted) {
        cite(
          adjusted,
          adjusted.text + (/怎么|计算|依据|假设|折现|市盈率|2030/.test(question) ? adjusted.takeaway : ''),
        )
        if (shares) cite(shares, shares.text)
        if (original) cite(original, original.text)
      } else if (shares && capital) cite(shares)
      else if (original) cite(original)
    }
    if (rows.length) {
      const value = rows.some((row) => row.ref === adjustment.ref)
      const answer = rows
        .filter((row) => !value || (row.ref !== original?.ref && row.ref !== shares?.ref))
        .map((row) => row.excerpt)
        .join('\n')
      return {
        title: forward
          ? '2030 年预测每股收益'
          : value
            ? '股本调整与估值变化'
            : eps
              ? '三季度每股收益'
              : '股本与估值依据',
        answer,
        rows,
        used: rows.map((r) => r.ref),
        gap: '',
      }
    }
  }
  if (!docs.length || !docs.every((d) => d.snapshot)) return
  const interim = /中期|上半年|半年报|中报|H1|1H/i.test(question)
  const annual = !interim && /四季度|全年|年报|2025\s*年|利润预测|盈利预测/i.test(question)
  const earnings = eps || annual || /股数|归母|研发/.test(question)
  if (
    !valuation &&
    !earnings &&
    /市占|市场份额|抢市场|现金流|回款|应收|续费|库存|壁垒|商业模式|竞争|订单|客户/.test(question)
  )
    return
  const rows = []
  const missing: string[] = []
  for (const name of subjects) {
    const m = Object.values(models).find((item) => item.name === name)
    if (!m) return
    const available = docs.filter((d) => d.entities?.includes(name))
    const wanted = eps
      ? m.detail
      : valuation || /股数/.test(question)
        ? m.valuation
        : annual || (/研发/.test(question) && !interim)
          ? m.detail
          : m.result
    const doc =
      available.find((d) => d.name === wanted.name) ??
      (available.length === 1 && !question ? available[0] : undefined)
    const metric = eps
      ? '每股收益'
      : /研发/.test(question)
        ? '研发开支'
        : /归母/.test(question)
          ? '归母净利'
          : ''
    if (!doc || (metric && !doc.text.includes(metric))) {
      missing.push(name + '的当前摘录没有提供' + (metric || '对应口径的数据') + '。')
      continue
    }
    const excerpt = doc.text
    rows.push({ name, ref: doc.ref!, excerpt })
  }
  const mixed = rows.length > 1
  const title = valuation ? '模型估值变化' : earnings ? '财务数据核对' : '收入与盈利变化'
  const note = !mixed
    ? ''
    : valuation
      ? '估值方法和币种不同，分别对照各自模型更新前后的数值。'
      : '两家公司披露期间不同，需按各自口径解读。'
  const answer = rows
    .map((r) => (subjects.length > 1 ? r.name + ' · ' : '') + r.excerpt)
    .concat(missing, note)
    .filter(Boolean)
    .join('\n')
  return {
    title,
    answer,
    rows,
    used: rows.map((r) => r.ref),
    gap: missing.length ? '还缺相关财报或模型明细，请补充后再核对。' : '',
  }
}
