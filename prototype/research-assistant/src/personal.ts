import { defaults, newProject } from './examples.ts'
import { newsEntries } from './personalEvidence.ts'
import type { Dialogue, Evidence, PersonalWork, Project, State } from './types.ts'

// Reference keys resolve through the private local catalog. No workbook or
// generated report is embedded in the application.
const files: Record<string, [string, string, string]> = {
  'cx-base': [
    '长鑫科技.xlsx',
    '11 月 23 日上传 · Discount PE!H29',
    '原模型每股 129 元，按 2030 年预测收益折现。',
  ],
  'cx-share': [
    '长鑫科技 · 超额配售选择权实施结果公告.pdf',
    '2026-08-29 · 公告 2026-004',
    '超额配售后登记股本 678.84 亿股。',
  ],
  'cx-q3': [
    '长鑫科技 · 2026 年第三季度报告.pdf',
    '2026-10-31 · 合并报表',
    '第三季度基本每股收益 0.8376 元。按合并数据测算，少数股东损益占税前利润 34.88%。',
  ],
  'cx-h1': [
    '长鑫科技 · 2026 年半年度报告.pdf',
    '2026-08-29 · 附注 62',
    'DDR 和 LPDDR 收入分别为 694.72 亿、781.91 亿元。',
  ],
  'cx-book': [
    '长鑫科技估值模型-20261228.xlsx',
    '2026-12-28 · 三表复核版',
    '2027 年末每股价值 51.22 元，Discount PE!H29 取整为 51 元。',
  ],
  'cx-framework': [
    '长鑫科技投资框架.pdf',
    '2026-12-28 · 投资框架',
    '跟踪存储售价、HBM 商业化进度和上市公司股东的利润份额。',
  ],
  'tx-q1': ['腾讯控股 · 2026 年一季度业绩.pdf', '2026-05-13 · 港交所', '一季度分业务收入及经营利润。'],
  'tx-h1': ['腾讯控股 · 2026 年中期业绩.pdf', '2026-08-12 · 第 17 页', '二季度自由现金流为负 138 亿元。'],
  'tx-q3': [
    '腾讯控股 · 2026 年三季度业绩.pdf',
    '2026-11-18 · 第 17 页',
    '三季度自由现金流为负 691 亿元，剔除算力预付后约为正 169 亿元。',
  ],
  'tx-debt': [
    '腾讯控股 · 发行优先票据.pdf',
    '2026-10-22 · 港交所',
    '发行 18 亿美元、260 亿元人民币优先票据。',
  ],
  'tx-shares': [
    '腾讯控股 · 11 月证券变动月报.pdf',
    '2026-12-04 · 港交所',
    '11 月末股本为 9,090,558,139 股。',
  ],
  'tx-framework': [
    '腾讯控股投资框架.pdf',
    '2026-12-28 · 投资框架',
    '以游戏、营销服务、AI 投入及现金流为研究主线，按分部估值。',
  ],
  'tx-book': [
    '腾讯控股估值模型-20261228.xlsx',
    '2026-12-28 · 三表复核版',
    '2027 年分部估值为每股 484.23 港元，封面向上取整为 485 港元。',
  ],
  'verified-checks': [
    '三表验收.pdf',
    '2026-12-28 · 三表及附表验收',
    '验收范围包含基准、重开和改参复算。历史辅助区域的遗留问题见报告。',
  ],
}
export function material(ref: string): Evidence {
  const [name, location, text] = files[ref]
  return {
    name,
    filename: name,
    location,
    ref,
    text,
    takeaway: text,
    type: name.endsWith('.xlsx') ? 'sheet' : 'report',
    entities: ref.startsWith('tx-') ? ['腾讯控股'] : ['长鑫科技'],
  }
}
export function bookFor(p: Project) {
  return p.personal ? p.docs.find((d) => d.ref === p.id + '-book') : undefined
}
export function frameworkFor(p: Project) {
  return p.personal ? p.docs.find((d) => d.ref === p.id + '-framework') : undefined
}
export const personalNotices = (s: State) => (s.dialogue ?? []).filter((m) => m.notice).reverse()
export const pendingWork = (s: State) =>
  s.projects.flatMap((p) => p.personal?.jobs ?? []).sort((a, b) => a.due - b.due)
export const workName = { framework: '整理投资框架', model: '更新估值模型' }
export const modelDelay = 90_000

// Insert only the dated rehearsal items into a previous rehearsal. Keep the
// original ids, read marks, live questions, project order and running jobs.
function restoreTimeline(s: State) {
  const turns = s.dialogue ?? []
  const hasOriginal = turns.some(
    (m) => m.owner === 'cx' && m.title === '上传原模型' && m.at === cxTime('11-23T09:12'),
  )
  if (!hasOriginal || !s.projects.some((p) => p.id === 'cx') || turns.some((m) => m.notice === 'news'))
    return turns
  const history = startPersonal().dialogue!
  const old = turns.map((m) => {
    if (m.owner !== 'cx') return m
    const seeded = history.find((item) => item.at === m.at && item.question === m.question)
    return seeded ? { ...m, answer: seeded.answer, ...(seeded.refs ? { refs: seeded.refs } : {}) } : m
  })
  return [...old, ...history.filter((m) => m.event)].sort((a, b) => a.at - b.at)
}

// Earlier rehearsals stored either a short timer or no deadline, and could
// schedule a separate cash-flow alert. Keep the original commission time.
export function restorePersonal(s: State): State {
  if (!s.personal) return s
  return {
    ...s,
    dialogue: restoreTimeline(s)
      .filter(
        (m) =>
          !(
            m.owner === 'tx' &&
            (m.notice === 'risk' || (m.notice === 'error' && m.title === '复核跟踪信号未完成'))
          ),
      )
      .map((m) => {
        if (m.notice !== 'model' || m.basis || m.title !== '估值模型已更新') return m
        if (m.owner === 'cx' && m.refs?.includes('cx-book')) return { ...m, basis: 'cx-20261228' as const }
        if (m.owner === 'tx' && m.refs?.includes('tx-book')) return { ...m, basis: 'tx-20261228' as const }
        return m
      }),
    projects: s.projects.map((p) => {
      if (p.id !== 'tx' || !p.personal) return p
      const jobs = p.personal.jobs
        .filter((job) => job.kind === 'framework' || (job.kind === 'model' && !bookFor(p)))
        .map((job) => (job.kind === 'model' ? { ...job, due: job.start + modelDelay } : job))
      return { ...p, personal: { ...p.personal, jobs } }
    }),
  }
}

export function enqueue(p: Project, kind: PersonalWork['kind'], now: number) {
  const r = p.personal!
  if (r.jobs.some((j) => j.kind === kind)) return p
  const job: PersonalWork = {
    id: crypto.randomUUID(),
    owner: p.id,
    start: now,
    kind,
    due: now + (kind === 'model' ? modelDelay : 50_000),
  }
  return { ...p, personal: { ...r, jobs: [...r.jobs, job] } }
}
export function note(
  s: State,
  p: Project,
  at: number,
  question: string,
  answer: string,
  extra: Partial<Dialogue> = {},
): State {
  const m: Dialogue = { id: crypto.randomUUID(), owner: p.id, scope: p.name, at, question, answer, ...extra }
  return {
    ...s,
    projects: s.projects.map((item) => (item.id === p.id ? { ...p, editedAt: at } : item)),
    dialogue: [...(s.dialogue ?? []), m],
  }
}
const cxTime = (d: string) => Date.parse('2026-' + d + ':00+08:00')
export function startPersonal(): State {
  const title = '扩产带来的利润，有多少归上市公司股东？'
  const docs = ['cx-base', 'cx-share', 'cx-h1', 'cx-q3', 'cx-framework', 'cx-book'].map(material)
  const p = newProject('长鑫科技', title, docs, defaults, 'cx')
  p.created = cxTime('11-23T09:12')
  p.sector = 'DRAM 存储'
  p.framework = '存储价格、HBM 交付与归母利润分配'
  p.personal = { base: 'cx-base', matched: true, tracking: true, jobs: [] }
  p.draft = {
    ...p.draft,
    title,
    kind: '研究报告',
    body: '三季度合并税前利润环比增长约 21%，归母净利润只增约 3%。2027 年末每股估值 51.22 元，关键在生产利润落在哪些工厂。',
    analysis: docs[3].text,
    questions: '下一季度的少数股东损益占比会回落吗？',
    challenge: '若存储价格下行、归母分配同时恶化，需重算估值。',
  }
  const s: State = {
    schema: 1,
    personal: true,
    discussing: p.id,
    settings: { ...defaults },
    projects: [p],
    entries: [],
  }
  const timeline: Dialogue[] = []
  function add(date: string, question: string, answer: string, extra: Partial<Dialogue> = {}) {
    timeline.push({
      id: crypto.randomUUID(),
      owner: p.id,
      scope: p.name,
      at: cxTime(date),
      question,
      answer,
      ...extra,
    })
  }
  for (const [event, item] of newsEntries) {
    add(item.time, '', item.impact, { title: item.title, notice: 'news', event, read: true })
    const follow = item.followed
    if (follow) add(follow.time, follow.question, follow.answer, { event })
  }
  add(
    '11-23T09:12',
    '这是我做的长鑫模型，先帮我读一下，保留我的估值方法。',
    '收到了。你用 2030 年每股收益和退出市盈率折现到 2027 年末，原表取整是 129 元。我会保留底稿，遇到可能影响假设的消息再发给你。',
    { title: '上传原模型', refs: ['cx-base'] },
  )
  add(
    '11-23T09:19',
    '按超额配售后的股本算，差多少？',
    '股本从 668.81 亿股增至 678.84 亿股。只改股数，原表的 129 元降到 127 元。',
    { refs: ['cx-share'] },
  )
  add(
    '11-26T14:27',
    '最近利润涨了这么多，为什么归母没跟上？',
    '三季度税前利润环比增长约 21%，归母只增约 3%。增量集中在上市公司持股较低的工厂，少数股东分走了更多利润。',
    { refs: ['cx-q3'] },
  )
  add(
    '12-03T16:42',
    '以后帮我盯着利润归属和 HBM 交付，有风险主动告诉我。',
    '好，利润分配我会按季核对。HBM 重点看客户验证和量产进度。遇到值得看的消息，我会附上原文和可能的影响。',
    { title: '开始长期跟踪' },
  )
  add(
    '12-04T09:10',
    '',
    '三季度少数股东损益占税前利润 34.88%，高于原模型的 18%。连续两季超过 30% 才需要重估，目前只有一期。',
    { title: '利润归属偏离原假设', notice: 'risk', read: true, refs: ['cx-q3'] },
  )
  add(
    '12-15T10:35',
    'HBM 这块你怎么看？',
    '你原表里，2027 年 HBM 收入估了 683.07 亿元。三季报提到的是 DRAM 工程样片验证。离客户验收和批量交付还有距离，我建议先把放量节奏调慢。',
    { refs: ['cx-base', 'cx-q3'] },
  )
  add(
    '12-28T09:32',
    '按最新的财报和公告更新估值模型，保留原来的格式，三表和附表也要检查。',
    '好，我在后台核对。原文件保留，完成后发你新版。',
  )
  add(
    '12-28T10:06',
    '',
    '新版已归档。2027 年末每股估值 51.22 元，工作簿取整为 51 元。主要变化来自存储价格、HBM 放量和利润归属。',
    {
      title: '估值模型已更新',
      notice: 'model',
      basis: 'cx-20261228',
      refs: ['cx-book', 'cx-framework', 'verified-checks'],
    },
  )
  add(
    '12-28T16:18',
    '',
    '你让我跟踪的 HBM 交付仍缺客户验收证据。下一份财报重点看分厂利润和少数股东损益，先保留谨慎假设。',
    { title: '长期跟踪 · HBM 交付待验证', notice: 'risk', refs: ['cx-framework'] },
  )
  s.dialogue = timeline.sort((a, b) => a.at - b.at)
  p.editedAt = timeline.at(-1)!.at
  return s
}
export function uploadTencent(s: State, doc: Evidence, now: number, matched: boolean): State {
  const prev = s.projects.find((p) => p.id === 'tx')
  const name = '腾讯控股'
  const next = { ...s, discussing: 'tx', removedCompanies: s.removedCompanies?.filter((n) => n !== name) }
  const base = doc.ref!
  if (prev?.personal) {
    if (prev.docs.some((d) => d.ref === base))
      return note(next, prev, now, '', '这份底稿已经收过了。我保留了现有版本、研究和跟踪记录。', {
        refs: [base],
      })
    const updated = { ...prev, docs: [...prev.docs, doc] }
    // A different version may be archived, but cannot replace a running job's input.
    if (prev.personal.matched || !matched)
      return note(next, updated, now, '', '已把另一份底稿存入腾讯资料。当前研究版本保持不变。', {
        refs: [base],
      })
    updated.personal = { ...prev.personal, matched: true, base }
    return note(next, updated, now, '', '已核对到对应的腾讯原模型，可以继续更新估值了。', { refs: [base] })
  }
  const p = newProject(
    name,
    '腾讯最近的经营情况有哪些变化？',
    [doc, ...['tx-q1', 'tx-h1', 'tx-q3', 'tx-debt', 'tx-shares'].map(material)],
    s.settings,
    'tx',
  )
  p.created = now
  p.sector = '互联网服务'
  p.framework = '游戏、广告与 AI 投入对现金流的影响'
  p.personal = { base, matched, tracking: true, jobs: [] }
  p.draft = {
    ...p.draft,
    kind: '研究报告',
    title: p.goal,
    body: '已识别分部估值模型，正在独立整理投资框架。',
    questions: p.goal,
    analysis: '对照季度业绩、算力预付及经营利润。',
  }
  const pending = enqueue(p, 'framework', now)
  return note(
    { ...next, projects: [pending, ...s.projects] },
    pending,
    now,
    '',
    '这是腾讯控股（00700.HK）的分部估值模型。原表已保留，我会单独整理投资框架。\n这次研究腾讯，你想先看什么？',
    { title: '已加入腾讯控股', refs: [base], confirmed: true },
  )
}
export function finishWork(s: State, job: PersonalWork, now: number, ok: boolean): State {
  const current = s.projects.find((p) => p.id === job.owner)
  const active = current?.personal?.jobs.find((j) => j.id === job.id && j.kind === job.kind)
  if (!current?.personal || !active || current.id !== 'tx') return s
  if (active.kind !== 'framework' && active.kind !== 'model') return s
  if (now < (active.kind === 'model' ? active.start + modelDelay : active.due)) return s
  const r = { ...current.personal, jobs: current.personal.jobs.filter((j) => j.id !== job.id) }
  const p: Project = { ...current, personal: r }
  const send = (answer: string, extra: Partial<Dialogue>) => note(s, p, now, '', answer, extra)
  if (!ok || (job.kind === 'model' && !r.matched))
    return send('本机未能读取对应原件。原有资料已保留，可以稍后再试。', {
      title: workName[job.kind] + '未完成',
      notice: 'error',
    })
  if (job.kind === 'model') {
    p.docs = [...p.docs, material('tx-book')]
    return send('腾讯的新模型已归档，原表也保留了。', {
      title: '估值模型已更新',
      notice: 'model',
      basis: 'tx-20261228',
      refs: ['tx-book', 'verified-checks'],
    })
  }
  p.docs = [...p.docs, material('tx-framework')]
  if (!p.past.length && !p.releases.length)
    p.draft = {
      ...p.draft,
      body: '游戏和广告仍在增长，但算力预付款占用了现金。二、三季度自由现金流连续为负，先看预付款消化和新增收入质量。',
      questions: '预付款能否转化为可持续的经营现金流？',
      analysis: '三季度营销服务同比增长约 19%，毛利率为 52.4%。经营投入和预付款要分开看。',
      challenge: '如果现金流持续为负，需复核盈利倍数。',
    }
  return send(
    '腾讯的投资框架已整理好。' +
      (r.focus ? '我记下了你关心的 ' + r.focus + '。' : '') +
      '游戏和广告仍在增长，算力预付却占用了现金。',
    { title: '投资框架已更新', notice: 'framework', refs: ['tx-framework', 'tx-q3'] },
  )
}
