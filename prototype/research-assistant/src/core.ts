import type {
  Project,
  Settings,
  State,
  Draft,
  Model,
  Panel,
  WatchRule,
  Watch,
  EventRef,
  Turn,
  WatchEvent,
} from './types.ts'
export const money = (price: number) => '¥' + price.toFixed(2)
export const uid = () => crypto.randomUUID()
export const dateLabel = (stamp: number) =>
  new Date(stamp).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
export const numberLabel = (value: number) => Number(value.toFixed(2)).toString()
export const update = (s: State, p: Project, at = Date.now()): State => ({
  ...s,
  projects: s.projects.map((old) => {
    if (old.id !== p.id) return old
    // Opening a panel or clearing its unread flag is not a research edit.
    const edited =
      old.draft !== p.draft ||
      old.assumption !== p.assumption ||
      old.model !== p.model ||
      old.job?.status !== p.job?.status
    return edited ? { ...p, editedAt: at } : p
  }),
})
export const changeSettings = (s: State, patch: Partial<Settings>): State => ({
  ...s,
  settings: { ...s.settings, ...patch },
})
export const addNote = (p: Project, text: string) =>
  text.trim() ? { ...p, notes: [text.trim(), ...p.notes] } : p

export function makeModel(): Model {
  return { revenue: 0, costs: 0, tax: 25, pe: 0, shares: 0, base: 0 }
}
export function validateModel(m: Model) {
  return (
    Object.values(m).every((n) => Number.isFinite(n) && n >= 0 && n <= 1e6) &&
    m.revenue > 0 &&
    m.costs < m.base &&
    m.tax < 100 &&
    m.base <= 100 &&
    m.pe > 0 &&
    m.shares > 0
  )
}
export function valueOf(m: Model, assumption: number) {
  return +((((m.revenue * (assumption - m.costs)) / 100) * (1 - m.tax / 100) * m.pe) / m.shares).toFixed(2)
}
export function scenarioLine(p: Project) {
  if (!p.model) return ''
  const m = p.model
  const from = valueOf(m, m.base),
    to = valueOf(m, p.assumption)
  const delta =
    from === to
      ? '与基准持平'
      : from > 0
        ? '较基准' + (to < from ? '下降 ' : '上升 ') + numberLabel(Math.abs((to / from - 1) * 100)) + '%'
        : '基准接近零'
  return (
    '若次年毛利率为 ' +
    p.assumption +
    '%（基准 ' +
    m.base +
    '%），每股估值为 ' +
    money(to) +
    '，基准为 ' +
    money(from) +
    '，' +
    delta +
    '。'
  )
}
export const modelBasis = (m: Model) =>
  '收入 ' +
  m.revenue +
  ' 亿元，费用率 ' +
  m.costs +
  '%，税率 ' +
  m.tax +
  '%，市盈率 ' +
  m.pe +
  ' 倍，股本 ' +
  m.shares +
  ' 亿股。'
export const adopt = (p: Project) =>
  p.model ? revise(p, { scenario: scenarioLine(p) + '\n' + modelBasis(p.model) }) : p

export function revise(p: Project, patch: Partial<Draft>): Project {
  return replaceDraft(p, { ...p.draft, ...patch })
}
function replaceDraft(p: Project, draft: Draft): Project {
  if (JSON.stringify(p.draft) === JSON.stringify(draft)) return p
  return { ...p, draft, past: [...p.past.slice(-29), p.draft], future: [] }
}
export const undo = (p: Project): Project =>
  p.past.length
    ? { ...p, draft: p.past[p.past.length - 1], past: p.past.slice(0, -1), future: [p.draft, ...p.future] }
    : p
export const redo = (p: Project): Project =>
  p.future.length ? { ...p, draft: p.future[0], past: [...p.past, p.draft], future: p.future.slice(1) } : p
export function referenceRows(p: Project): Array<{ source: number; quarter?: number; location: string }> {
  return p.draft.sources.flatMap<{ source: number; quarter?: number; location: string }>((source) => {
    const cited = p.draft.citations?.filter((c) => c.source === source)
    return cited?.length ? cited : [{ source, location: p.docs[source].location }]
  })
}
export const refs = (p: Project) =>
  referenceRows(p).map(({ source, location }) => p.docs[source].name + ' · ' + location)
export function includeFragment(
  p: Project,
  i: number,
  fragment: string,
  point?: { quarter: number; location: string },
) {
  const d = p.draft
  const patch: Partial<Draft> = {}
  if (!d.body.includes(fragment)) patch.body = d.body + '\n\n' + fragment
  if (!d.sources.includes(i)) patch.sources = [...d.sources, i].sort((a, b) => a - b)
  if (point && !d.citations?.some((c) => c.source === i && c.quarter === point.quarter))
    patch.citations = [...(d.citations ?? []), { source: i, ...point }].sort(
      (a, b) => a.source - b.source || a.quarter - b.quarter,
    )
  return Object.keys(patch).length ? revise(p, patch) : p
}
export function includeExcerpt(p: Project, i: number): Project {
  const doc = p.docs[i]
  if (!doc) return p
  const fragment = doc.text.slice(0, 320) + '\n（' + doc.name + '）'
  return includeFragment(p, i, fragment)
}
export const currentRelease = (p: Project) =>
  JSON.stringify(p.draft) === JSON.stringify(p.releases.at(-1)?.draft) &&
  JSON.stringify(refs(p)) === JSON.stringify(p.releases.at(-1)?.refs)
export const finalize = (p: Project, at = Date.now()): Project =>
  currentRelease(p) ? p : { ...p, releases: [...p.releases, { at, draft: p.draft, refs: refs(p) }] }
export const restore = (p: Project, index: number) =>
  p.releases[index] ? replaceDraft(p, p.releases[index].draft) : p
// A historical manuscript has no current valuation workbook attached.
export function versionForExport(p: Project, index: number): Project {
  const release = p.releases[index]
  if (!release) throw new Error('所选版本不存在')
  return { ...p, draft: release.draft, releases: p.releases.slice(0, index + 1), notes: [], model: null }
}

export function memoSections(d: Draft) {
  const questions = {
    title: d.kind === '晨会稿' ? '晨会追问' : '待核实问题',
    text: d.questions
      .split('\n')
      .filter((q) => q.trim())
      .map((q, i) => i + 1 + '. ' + (d.checked?.includes(i) ? '已核实 · ' : '') + q.trim())
      .join('\n'),
  }
  const list = [
    { title: '当前判断', text: d.body },
    { title: '风险提示', text: d.risk ?? '' },
    { title: '同期对比', text: d.comparison },
    { title: '管理层原话', text: d.quote },
    { title: '情景测算', text: d.scenario },
    { title: '跟踪复核', text: d.observation },
  ]
  if (d.kind === '研究报告')
    list.splice(
      1,
      0,
      { title: '研究分析', text: d.analysis },
      { title: '反面证据与验证条件', text: d.challenge },
    )
  if (d.first) list.unshift(questions)
  else list.push(questions)
  return list.filter((s) => s.text.trim())
}
export function memoText(p: Project) {
  return [
    p.name + ' · ' + p.draft.kind,
    p.draft.title,
    ...memoSections(p.draft).map((s) => s.title + '\n' + s.text),
    ...(p.draft.sources.length ? ['资料来源\n' + refs(p).join('\n')] : []),
    '原型演示 · 请核对原文及假设后使用',
  ].join('\n\n')
}
export function record(
  p: Project,
  question: string,
  answer: string,
  action?: Panel,
  evidence?: number,
  probe?: string,
  findingId?: string,
): Project {
  const reply: Turn = { findingId, question, answer, action, evidence, probe, at: Date.now() }
  return { ...p, turns: [...p.turns.slice(-39), reply] }
}

export function includeQuestion(p: Project, turn: Turn): Project {
  const question = turn.probe
  if (!question || p.draft.questions.split('\n').some((x) => x.trim() === question)) return p
  const i = turn.evidence
  const sources = i != null && p.docs[i] ? [...new Set([...p.draft.sources, i])] : p.draft.sources
  return revise(p, { questions: [p.draft.questions, question].filter(Boolean).join('\n'), sources })
}

export const jobStages = ['阅读资料', '核对指标', '寻找反面证据', '整理研究成果']
export const durationMs = 20000
export function elapsed(p: Project, now = Date.now()) {
  if (!p.job) return 0
  return Math.min(
    durationMs,
    p.job.elapsed + (p.job.status === 'running' ? Math.max(0, now - p.job.since) : 0),
  )
}
export const jobStep = (p: Project, now = Date.now()) =>
  Math.floor((jobStages.length * elapsed(p, now)) / durationMs)
type JobScope = { scope?: string; releaseIndex?: number; sources?: number[]; summary?: string }
// References are immutable in the normal editor. A small change detector also
// catches a refreshed disclosure using the same id, without copying every file.
function sourceKey(doc: Project['docs'][number]) {
  let stamp = 0
  for (let i = 0; i < doc.text.length; i++) stamp = (Math.imul(stamp, 31) + doc.text.charCodeAt(i)) | 0
  return JSON.stringify([doc.ref, doc.name, doc.location, doc.text.length, stamp])
}

function jobBinding(p: Project, context: JobScope = {}) {
  const index = context.releaseIndex
  const historical = index == null ? undefined : p.releases[index]
  const draft = historical?.draft ?? p.draft
  const sources = context.sources ?? historical?.draft.sources ?? p.docs.map((_, i) => i)
  const version =
    index != null
      ? '定稿 V' + (index + 1)
      : currentRelease(p)
        ? 'V' + p.releases.length
        : p.releases.length
          ? 'V' + p.releases.length + ' 后的草稿'
          : '草稿'
  const summary =
    sources.length === 0 && (historical || context.sources)
      ? '所选版本没有引用资料，无法核对原文。'
      : (context.summary ??
        (historical
          ? sources.map((i) => p.docs[i].name + ' · ' + p.docs[i].text.slice(0, 320)).join('\n\n')
          : reviewFindings(p)))
  return {
    owner: p.id,
    scope: context.scope ?? p.name + ' · ' + draft.kind,
    version,
    releases: index != null ? index + 1 : p.releases.length,
    draft,
    keys: sources.map((i) => sourceKey(p.docs[i])),
    sources,
    documentCount: p.docs.length,
    summary,
  }
}

export function startJob(p: Project, title: string, at = Date.now(), context: JobScope = {}): Project {
  if (p.job && ['running', 'waiting', 'paused'].includes(p.job.status)) return p
  if (p.unread && p.job?.status === 'done' && p.job.binding?.documentCount === p.docs.length) return p
  if (context.releaseIndex != null) {
    const release = p.releases[context.releaseIndex]
    if (
      !release ||
      context.sources?.some((i) => !release.draft.sources.includes(i)) ||
      release.draft.sources.some((i) => !p.docs[i])
    )
      return p
  }
  if (context.sources?.some((i) => !p.docs[i])) return p
  return {
    ...p,
    unread: false,
    job: {
      title,
      binding: jobBinding(p, context),
      decided: p.job?.decided,
      status: 'running',
      since: at,
      elapsed: 0,
      log: ['收到委托 · ' + title],
    },
  }
}
export function pauseJob(p: Project, at = Date.now()): Project {
  if (!p.job || p.job.status !== 'running') return p
  if (elapsed(p, at) >= durationMs) return progressJob(p, at)
  return { ...p, job: { ...p.job, status: 'paused', elapsed: elapsed(p, at), log: [...p.job.log, '已暂停'] } }
}
export function resumeJob(p: Project, at = Date.now(), decision?: string): Project {
  if (!p.job || (p.job.status !== 'paused' && !(p.job.status === 'waiting' && decision))) return p
  const decided = decision ?? p.job.decided
  return {
    ...p,
    job: {
      ...p.job,
      binding: p.job.binding ?? jobBinding({ ...p, job: { ...p.job, decided } }),
      status: 'running',
      since: at,
      decided,
      log: [...p.job.log, decision ? '你选择了' + decision : '继续研究'],
    },
  }
}
export const cancelJob = (p: Project): Project =>
  p.job && ['running', 'paused', 'waiting'].includes(p.job.status)
    ? {
        ...p,
        job: {
          ...p.job,
          status: 'cancelled',
          elapsed: elapsed(p),
          log: [...p.job.log, '已取消任务，保留已有资料'],
        },
      }
    : p

export function reviewFindings(p: Project): string {
  const result = mainFindings(p)
  const local = p.docs.filter((d) => d.local)
  if (!local.length || local.length === p.docs.length) return result
  return (
    result +
    '\n\n补充材料摘录 · 待核实\n' +
    local.map((d) => d.name + '\n' + d.text.slice(0, 150) + (d.text.length > 150 ? '…' : '')).join('\n\n')
  )
}
function mainFindings(p: Project) {
  if (p.id === 'lichuan' && p.job?.decided)
    return (
      (p.job.decided.startsWith('合同')
        ? '按合同金额计算，续费率为 93%（930 万元 ÷ 1,000 万元）。按客户数计算为 88%，两者相差 5 个百分点。'
        : '按客户数计算，100 家到期客户中有 88 家续约。按金额计算为 93%，两者相差 5 个百分点。') +
      '\n' +
      p.gap
    )
  if (p.docs.length && p.docs.every((d) => d.local)) {
    return (
      '研究范围 · ' +
      p.goal +
      '\n核对方向 · ' +
      p.framework +
      '\n\n' +
      p.docs
        .map((d) => d.name + '\n' + d.text.slice(0, 150) + (d.text.length > 150 ? '…' : ''))
        .join('\n\n') +
      '\n\n以上为材料摘录，未验证原始口径，暂不形成结论。'
    )
  }
  if (!p.docs.length)
    return (
      '研究范围 · ' +
      p.goal +
      '\n核对方向 · ' +
      p.framework +
      '\n\n尚未提供原始材料。先收集财报、业务数据和访谈原文，再核对事实。'
    )
  return p.interpretation + '\n' + p.gap
}
export function progressJob(p: Project, at = Date.now()): Project {
  if (!p.job || p.job.status !== 'running' || elapsed(p, at) < durationMs) return p
  // Material added later belongs to a new run. Old saved jobs without a
  // binding get a read-only result from their available records on migration.
  const binding = p.job.binding ?? jobBinding(p)
  const result = { body: binding.summary, sources: binding.sources }
  const message = result.sources.length
    ? '已整理 ' + result.sources.length + ' 份材料摘录。'
    : '已列出需要补充的材料。'
  return {
    ...p,
    job: {
      ...p.job,
      binding,
      result,
      status: 'done',
      elapsed: durationMs,
      log: [...p.job.log, message, '等待审阅'],
    },
    unread: true,
  }
}

export function jobConflict(p: Project) {
  const binding = p.job?.binding
  if (!binding?.draft || binding.owner !== p.id) return 'owner'
  if (binding.sources.some((i, n) => !p.docs[i] || sourceKey(p.docs[i]) !== binding.keys[n])) return 'sources'
  if (JSON.stringify(binding.draft) !== JSON.stringify(p.draft) || binding.releases !== p.releases.length)
    return 'draft'
}

export function resolveJob(p: Project) {
  return p.job?.status === 'done' && p.unread ? { ...p, unread: false } : p
}

export function adoptJob(p: Project, append = false): Project {
  if (p.job?.status !== 'done' || !p.job.result || !p.unread) return p
  const conflict = jobConflict(p)
  if (conflict && !(conflict === 'draft' && append)) return p
  const { body, sources } = p.job.result
  const next = revise(p, {
    body: p.draft.body.includes(body) ? p.draft.body : [p.draft.body, body].filter(Boolean).join('\n\n'),
    sources: [...new Set([...p.draft.sources, ...sources])],
  })
  return resolveJob(next)
}
export const quantity = (value: number, unit = '%') =>
  value + (!unit || unit === '%' || unit === '％' ? '' : ' ') + unit
export const watchName = (w: WatchRule) =>
  w.metric + (w.direction === 'lt' ? '低于 ' : '高于 ') + quantity(w.threshold, w.unit)
export const endDate = (w: Watch) => w.created + w.weeks * 7 * 86400000
export const activeWatch = (w: Watch, time = Date.now()) => w.enabled && time < endDate(w)
export function addWatch(p: Project, rule: WatchRule, at = Date.now()): Project {
  return { ...p, watches: [...p.watches, { ...rule, created: at, id: uid(), enabled: true, events: [] }] }
}
export function changeWatch(p: Project, id: string, patch: Partial<Watch>): Project {
  return { ...p, watches: p.watches.map((w) => (w.id === id ? { ...w, ...patch } : w)) }
}
export function previewWatch(p: Project, id: string, value: number, at = Date.now()): Project {
  const w = p.watches.find((w) => w.id === id)
  if (!w || !activeWatch(w, at) || !Number.isFinite(value)) return p
  const triggered = w.direction === 'lt' ? value < w.threshold : value > w.threshold
  return changeWatch(p, id, {
    events: [
      { at, value, triggered, seen: false, metric: w.metric, unit: w.unit ?? '%', condition: watchName(w) },
      ...w.events.slice(0, 29),
    ],
  })
}
export function notices(projects: Project[], quiet = true): EventRef[] {
  return projects
    .flatMap((p) => p.watches.flatMap((w) => w.events.map((event, index) => ({ p, w, event, index }))))
    .filter((r) => !r.event.seen && (!quiet || r.event.triggered))
    .sort((a, b) => b.event.at - a.event.at)
}

export function watchUpdate(e: WatchEvent) {
  return (
    dateLabel(e.at) +
    '模拟检查 · ' +
    e.metric +
    '为 ' +
    quantity(e.value, e.unit) +
    '，' +
    (e.triggered ? '达到' : '未达到') +
    '提醒条件（' +
    e.condition +
    '）。'
  )
}
export function adoptUpdate(p: Project, watchId: string, at: number): Project {
  const rule = p.watches.find((w) => w.id === watchId)
  const entry = rule?.events.find((e) => e.at === at)
  if (!rule || !entry) return p
  const line = watchUpdate(entry)
  if (p.draft.observation.includes(line)) return p
  const project = changeWatch(p, watchId, {
    events: rule.events.map((e) => (e === entry ? { ...e, seen: true } : e)),
  })
  return revise(project, { observation: [p.draft.observation, line].filter(Boolean).join('\n') })
}

export function reviewSignal(p: Project, e: WatchEvent) {
  const previous = p.releases.at(-1)?.draft.body || p.previous
  const prior = previous
    ? '上次判断 · ' + previous.slice(0, 140) + (previous.length > 140 ? '…' : '') + '\n\n'
    : ''
  const current =
    e.metric +
    '本次为 ' +
    quantity(e.value, e.unit) +
    '，' +
    (e.triggered ? '已达到提醒条件。' : '还没有达到提醒条件。')
  const explain =
    e.metric === '渠道库存'
      ? '库存下降也可能是厂家减少发货。要确定补库是否临近，还需要对照终端销量。'
      : e.metric === '新产线良率'
        ? '单次良率数据还不足以调整盈利假设。建议对照同期产量和单位成本。'
        : p.gap
  const probe =
    e.metric === '渠道库存'
      ? '终端销量和经销商补货量有没有同步回升？'
      : e.metric === '新产线良率'
        ? '新产线良率变化对本周单位成本的影响有多大？'
        : undefined
  return { answer: prior + current + explain, probe }
}
