import { asksWorkbook, latestWorkbook, workbookAnswer } from './importedModel.ts'
import { catalog, projectSources } from './filing.ts'
import { adjustment, allotment } from './cxmtImpact.ts'
import { marketDoc, asksPrice } from './market.ts'
import { snapshotAnswer, snapshotDate, refreshDisclosures } from './companyModels.ts'
import type { Evidence, State, Project, Finding, Lens } from './types.ts'
import { uid, update, record, revise } from './core.ts'
import { newProject, sample } from './examples.ts'
import { workspaceStart, type Route } from './workspace.ts'
import {
  detectTopic,
  requestedTopics,
  identify,
  outsideMarket,
  lenses,
  unique,
  documentSubjects,
  wantsStorage,
} from './intent.ts'
import { inferTopic, synthesize } from './insights.ts'

export { catalog }
export const pair = ['澄岳科技', '南辰精密']
export function example(kind: 'reports' | 'channel' | 'software'): Evidence[] {
  if (kind === 'software')
    return sample().docs.map((d, i) => ({
      ...d,
      sample: true,
      ref: 'example-bozhou-' + i,
      entities: ['泊舟软件'],
    }))
  if (kind === 'channel')
    return [
      {
        name: '渠道走访纪要 · 11 月',
        type: 'call',
        location: '经销商访谈 · 第 2 段',
        sample: true,
        ref: 'example-channel',
        entities: pair,
        text: '样本覆盖 36 家经销商。澄岳科技在渠道样本中的销售份额由 14.4% 升至 15.1%。南辰精密在渠道样本中的销售份额由 15.3% 降至 15.0%。受访门店提到，澄岳的新品铺货和返利力度同时增加。',
        takeaway: '这是 36 家经销商的走访样本。可与三季报互相印证，但不能直接和全国市场份额相减。',
      },
    ]
  return [
    {
      name: '澄岳科技三季报.pdf',
      location: '第 12 页 · 经营回顾',
      type: 'report',
      sample: true,
      ref: 'example-cheng',
      entities: [pair[0]],
      text: '澄岳科技三季度毛利率由 31% 降至 29%。新增订单同比增长，管理层提到新产线仍在爬坡。全国工业传感器市场份额由去年同期的 12% 升至 14.4%。应收账款周转天数从 48 天延长至 61 天。',
      takeaway: '毛利率与去年同期比较。份额按国内工业传感器出货量统计。',
    },
    {
      name: '南辰精密三季报.pdf',
      location: '第 8 页 · 主营业务',
      type: 'report',
      sample: true,
      ref: 'example-nanchen',
      entities: [pair[1]],
      text: '南辰精密三季度毛利率由 26.2% 降至 25.8%。全国工业传感器市场份额从 15.8% 降至 15.3%。应收账款周转天数从 52 天降至 50 天。',
      takeaway: '毛利率与去年同期比较。份额按国内工业传感器出货量统计。',
    },
  ]
}

export function activeFinding(s: State) {
  return s.entries?.at(-1)
}
export function begin(s: State, hash: string, lastId?: string): Route {
  const r = workspaceStart(s, hash, lastId)
  if (!hash || hash === '#' || hash === '#assistant' || hash === '#files') {
    const p = s.projects.find((x) => x.id === activeFinding(s)?.owner)
    return {
      ...r,
      view: hash === '#files' ? 'files' : 'assistant',
      id: p?.id ?? r.id,
      panel: p?.last ?? r.panel,
    }
  }
  return r
}
// Retain previously edited documents and source positions, including old v4 browser data.
export function prepare(s: State): State {
  const state = {
    ...s,
    projects: s.projects.map(refreshDisclosures).map((p) => ({
      ...p,
      docs: p.docs.map((d, i) =>
        d.ref === marketDoc.ref
          ? marketDoc
          : {
              ...d,
              ref: d.ref ?? p.id + '-' + i,
              entities: d.entities ?? p.subjects ?? [p.name],
            },
      ),
    })),
  }
  if (s.entries || !s.projects.some((p) => p.id === 'cheng')) return state
  return respond(state, { question: '', files: example('reports'), demo: true })
}
const same = (a: string[], b: string[]) => a.length === b.length && a.every((name) => b.includes(name))
const intersects = (a: string[], b: string[]) => a.some((name) => b.includes(name))
export const subjectsOf = (p: Project) => p.subjects ?? [p.name]
const owns = (p: Project, xs: string[]) => same(subjectsOf(p), xs)
export function latest(s: State, subjects: string[], topic?: Lens) {
  return s.entries
    ?.slice()
    .reverse()
    .find((e) => e.kind === 'study' && same(e.subjects, subjects) && (!topic || topic === e.topic))
}
export function addEntry(s: State, entry: Finding) {
  return { ...s, entries: [...(s.entries ?? []).slice(-79), entry] }
}
export function refsFor(s: State, refs: string[]) {
  const map = new Map(catalog(s).map((d) => [d.ref, d]))
  return refs.flatMap((id) => map.get(id) ?? [])
}

export type Input = {
  followUpTopic?: string
  question: string
  files?: Evidence[]
  context?: string
  previousId?: string
  demo?: boolean
  selectedOnly?: boolean
  freshThread?: boolean
  company?: string
  excluded?: string[]
}
function incoming(corpus: Evidence[], files: Evidence[], known: string[]) {
  const delivered: Evidence[] = []
  for (const f of files) {
    const copy = [...corpus, ...delivered].find((d) =>
      f.ref ? d.ref === f.ref : f.name === d.name && f.text === d.text && d.local === f.local,
    )
    if (copy && delivered.includes(copy)) continue
    delivered.push(copy ?? { ...f, ref: f.ref || uid(), entities: documentSubjects(f, known) })
  }
  return delivered
}

// A specific, declarative remark can be a user note. Do not turn assumptions,
// attempted checks or forecast inputs into observations.
function observation(q: string, names: string[]): Evidence | undefined {
  if (
    !names.length ||
    !detectTopic(q) ||
    /如果|假设|预测|预计|预期|假如|会不会|可能|目标|传闻|能否|有没有|是不是|是否|吗|对吗|测算|估算/.test(q)
  )
    return
  const first = q.split(/[，,。；]/)[0]
  if (/[？?]/.test(first) || !/(\d+\.?\d*)\s*(%|％|天|亿|万|元|个点|个百分点)/.test(first)) return
  return {
    name: names.join('、') + ' · 对话摘录',
    local: true,
    type: 'local',
    entities: names,
    text: q,
    location: '对话 · 用户陈述',
    takeaway: '这是你在对话里提到的情况，还需要与原始披露核实。',
  }
}

// Pre-thread records remain readable without rewriting their saved snapshots.
export const threadOf = (f: Finding) => f.thread ?? f.id

export function respond(state: State, input: Input): State {
  const q = input.question.trim()
  const recent = input.previousId
    ? state.entries?.find((e) => e.id === input.previousId)
    : input.freshThread
      ? undefined
      : activeFinding(state)
  const threadId = recent ? threadOf(recent) : undefined
  const allowed = (name: string) => !input.excluded?.includes(name)
  const context = state.projects.find((p) => p.id === input.context)
  const corpus = catalog(state)
  const known = unique([...state.projects.flatMap(subjectsOf), ...corpus.flatMap((d) => d.entities ?? [])])
  const clarify = recent?.kind === 'clarify'
  const fromWords = identify(q, known).filter(allowed)
  if (
    (clarify || input.selectedOnly) &&
    !fromWords.length &&
    !input.excluded?.length &&
    /^[\u4e00-\u9fa5A-Za-z0-9]{2,12}$/.test(q) &&
    !detectTopic(q) &&
    !wantsStorage(q) &&
    !/继续|先放|不清楚|不确定|不知道|都|他们|这家|两家|看看|问一下|你好/.test(q)
  ) {
    fromWords.push(...identify('研究' + q, known))
  }
  if (
    !input.files?.length &&
    /^(?:你好[啊呀]?|hi|hello|在吗|你(?:都)?[可会能]+以?做什么|你能帮我做什么|怎么用|如何使用)[吗？?！!。 ]*$/i.test(
      q,
    )
  ) {
    return addEntry(state, {
      id: uid(),
      at: Date.now(),
      kind: 'answer',
      thread: threadId,
      subjects: [],
      topic: 'overview',
      question: q,
      files: [],
      used: [],
      rows: [],
      why: '',
      gap: '',
      title: '开始研究',
      answer:
        '直接拖入财报、表格或访谈纪要，我会找出公司和值得看的变化。也可以先告诉我你关心什么，比如「长鑫科技的收盘价与模型估值相差多少」，之后再补资料。',
    })
  }
  const remark = !input.files?.length && !clarify ? observation(q, fromWords) : undefined
  const uploading = !!input.files?.length || !!remark
  const carrying = recent && !uploading && (clarify || (recent.kind === 'saved' && !fromWords.length))
  const fresh = incoming(
    corpus,
    remark ? [remark] : uploading ? input.files! : carrying ? refsFor(state, recent.files) : [],
    known,
  )
  // A file dropped on a company with no identifiable issuer belongs to that
  // company. Never reassign an already archived or identified document.
  if (input.company && uploading && !input.selectedOnly) {
    for (const d of fresh)
      if (d.original && !d.entities?.length && !corpus.includes(d)) d.entities = [input.company]
  }
  const fromFiles = unique(fresh.flatMap((d) => d.entities ?? [])).filter(allowed)
  const domestic = fromFiles.filter((name) => !outsideMarket(name))
  const cover = fresh.find((d) => d.imported)?.imported
  const singleModel = !!cover && fromFiles.length === 1
  const named =
    singleModel && !/对比|比较/.test(q)
      ? fromFiles
      : fromWords.length
        ? fromWords
        : domestic.length
          ? domestic
          : [...fromFiles]
  const storage = wantsStorage(q)
  const prev = !recent
    ? undefined
    : state.entries
        ?.slice()
        .reverse()
        .find((e) => e.kind === 'study' && threadOf(e) === threadId)
  const previousSubjects = recent?.subjects.length ? recent.subjects : (prev?.subjects ?? [])
  const priorContext = (
    input.company ? [input.company] : context ? subjectsOf(context) : previousSubjects
  ).filter(allowed)
  const position = /前者|第一家|第一间|首家/.test(q)
    ? 0
    : /后者|第二家|第二间/.test(q)
      ? 1
      : /第三家/.test(q)
        ? 2
        : -1
  const comparison = (recent?.comparison ?? priorContext).filter(allowed)
  if (
    !named.length &&
    comparison.length > 1 &&
    /两家|三家|都看|一起看|重新对比|再对比|放在一起|放一起|全部公司/.test(q)
  )
    named.push(...comparison)
  const positional = !named.length && !!comparison[position]
  if (positional) named.push(comparison[position])
  const explicit = !!named.length
  const awaiting = recent?.kind === 'study' && recent.subjects.length === 1 && !recent.used.length
  let subjects = explicit
    ? named
    : ((uploading && !context && !input.company && !awaiting) ||
          carrying ||
          input.selectedOnly ||
          !!input.excluded?.length) &&
        !/这两家|这家公司|上次|他们|接着|补充|继续/.test(q)
      ? []
      : priorContext
  const query = input.followUpTopic ?? q
  const fields = detectTopic(query)
  // A new observation about one side can update a comparison. An explicit request
  // about that company alone should stay scoped to that company.
  const thread = input.previousId ? recent : prev
  if (
    uploading &&
    !input.selectedOnly &&
    !input.excluded?.length &&
    !q &&
    subjects.length === 1 &&
    thread &&
    thread.subjects.length > 1 &&
    thread.subjects.includes(subjects[0]) &&
    fresh.some((d) => lenses[thread.topic].pattern.test(d.text)) &&
    !latest(state, subjects) &&
    !state.projects.some((p) => owns(p, subjects) && !p.automatic)
  ) {
    subjects = thread.subjects
  }
  const anchor =
    input.previousId && recent?.kind === 'study' && same(recent.subjects, subjects) ? recent : undefined
  const previous = anchor ?? latest(state, subjects)
  const refinesComparison =
    recent?.kind === 'study' &&
    comparison.length > 1 &&
    !uploading &&
    subjects.every((n) => comparison.includes(n))
  const typed =
    fields ??
    (refinesComparison ? recent.topic : undefined) ??
    (carrying || clarify ? detectTopic(recent?.question ?? '') : undefined) ??
    (!uploading ? anchor?.topic : undefined)
  const topic = typed ?? inferTopic(fresh, previous?.topic, state.settings.focus)
  const base: Finding = {
    kind: 'study',
    thread: threadId,
    id: uid(),
    at: Date.now(),
    question: q,
    files: fresh.map((d) => d.ref!),
    subjects,
    topic,
    why: '',
    title: '',
    answer: '',
    rows: [],
    used: [],
    gap: '',
    demo: input.demo,
  }
  // Overseas companies are opt-in through an identified workbook only.
  const outside = subjects.some(
    (n) =>
      outsideMarket(n) &&
      !fresh.some((d) => d.imported?.name === n) &&
      !state.projects.some((p) => p.name === n && latestWorkbook(p)),
  )
  if (storage || !subjects.length || outside) {
    const kept = [
      ...(state.loose ?? []),
      ...fresh.filter((d) => !corpus.some((other) => other.ref === d.ref)),
    ]
    if (outside && !storage)
      return addEntry(
        { ...state, loose: kept },
        {
          ...base,
          subjects: [],
          kind: fresh.length ? 'saved' : 'answer',
          title: 'A 股研究',
          answer: (fresh.length ? '已将资料保存在资料库。' : '') + '当前只跟踪 A 股，未将境外标的加入看板。',
        },
      )
    const answer = storage
      ? fresh.length
        ? '已收好 ' + fresh.length + ' 份资料。需要时可以直接问我。'
        : '现有内容已保留，先不继续分析。'
      : fresh.length
        ? '我先收好了资料。这次看的是哪家公司？'
        : '你想了解哪家公司，或比较哪几家？'
    return addEntry(
      { ...state, loose: kept },
      {
        ...base,
        kind: storage ? 'saved' : 'clarify',
        title: storage ? '已存入资料库' : '确认研究对象',
        answer,
      },
    )
  }
  const uncertain = fresh.filter((d) => !d.entities?.length && fromFiles.length && !fromWords.length)
  const files = fresh.map((d) =>
    d.entities?.length || uncertain.includes(d) ? d : { ...d, entities: subjects },
  )
  const freshRefs = new Set(files.map((d) => d.ref))
  const order = new Map<string, number>()
  for (const item of state.entries ?? []) for (const id of item.files) order.set(id, item.at)
  const pinned = anchor ? refsFor(state, anchor.used).filter((d) => !freshRefs.has(d.ref)) : []
  const candidates = [
    ...files,
    ...pinned,
    ...corpus
      .filter((d) => !freshRefs.has(d.ref) && !pinned.some((p) => p.ref === d.ref))
      .sort((a, b) => (order.get(b.ref!) ?? 0) - (order.get(a.ref!) ?? 0)),
  ]
  const restricted = input.selectedOnly && !/结合|合并|对照之前|加上之前|连同/.test(q)
  const available = (restricted ? files : candidates).filter((d) => intersects(d.entities ?? [], subjects))
  // A direct upload or a question about the user's material should not be answered
  // from the built-in example. Preserve explicit scope for mixed selections.
  const personal = available.filter((d) => !d.snapshot)
  const usePersonal =
    personal.length > 0 &&
    (files.some((d) => !d.snapshot) ||
      (!files.length && /上传|自有|我的文件|我的模型|这份材料|这份文件|刚才的资料|刚才的文件/.test(q)))
  const related = usePersonal && !restricted && !/结合|对照|比较|连同/.test(q) ? personal : available
  const existing = state.projects.find((p) => owns(p, subjects))
  const name = subjects.join('、')
  const finalTopic =
    typed ??
    (usePersonal && /估值|目标价|股本|每股收益|EPS/i.test(q) ? 'overview' : undefined) ??
    (previous && !fresh.length
      ? previous.topic
      : inferTopic(files.length ? files : related, previous?.topic, state.settings.focus))
  const priorQuestion = refinesComparison || clarify ? recent : previous
  const focusQuestion =
    fields || input.followUpTopic
      ? query
      : priorQuestion && (clarify || priorQuestion.topic === finalTopic)
        ? (priorQuestion.focusQuestion ?? priorQuestion.question)
        : ''
  const inferred =
    !focusQuestion && subjects.length === 1 && files.length > 1
      ? files
          .filter((d) => d.entities?.includes(subjects[0]) && !lenses[finalTopic].pattern.test(d.text))
          .map((d) => inferTopic([d]))
          .filter((t) => t !== 'overview')
      : []
  const secondary = unique([...requestedTopics(focusQuestion), ...inferred])
    .filter((t) => t !== finalTopic)
    .slice(0, 2)
  const modelDoc =
    subjects.length === 1
      ? (files.find((d) => d.imported?.name === name) ??
        (!files.length && asksWorkbook(query) ? latestWorkbook(existing) : undefined))
      : undefined
  const extracted = modelDoc
    ? workbookAnswer(modelDoc, query)
    : usePersonal
      ? undefined
      : snapshotAnswer(subjects, related, query || (files.some((d) => d.snapshot) ? '' : focusQuestion))
  if (!fresh.length && asksPrice(query) && (!related.length || (extracted && !extracted.used.length))) {
    return addEntry(state, {
      ...base,
      kind: 'answer',
      title: '收盘行情',
      answer: extracted?.answer ?? '当前没有' + name + '的行情快照。可以上传含交易日期与收盘价的行情表。',
    })
  }
  const synthesis =
    extracted ?? synthesize(subjects, finalTopic, related, secondary, focusQuestion, base.files)
  const earlier = latest(state, subjects, finalTopic)
  const changed = previous && previous.topic !== finalTopic
  const seen = state.projects.find((p) => p.id === 'cheng' && subjects.includes(p.name))
  const prior =
    existing?.releases.at(-1)?.draft.body ??
    (earlier?.used.length ? earlier?.answer : undefined) ??
    existing?.previous
  const why = modelDoc
    ? !existing
      ? '已加入研究标的 · 已归档模型'
      : !files.length
        ? '来自你上传的估值模型'
        : existing.docs.some((d) => d.ref === modelDoc.ref)
          ? '已归档过这份模型，沿用原记录'
          : '已归入现有标的，保留原工作稿'
    : extracted
      ? !extracted.used.length
        ? ''
        : extracted.used.includes(marketDoc.ref!)
          ? 'WeStock · 不复权日线快照'
          : extracted.used.includes(adjustment.ref!)
            ? '按公告股本测算 · ' + snapshotDate + ' 原模型'
            : extracted.used.includes('cxmt-snapshot-0') || extracted.used.includes(allotment.ref!)
              ? '公司公告与模型资料'
              : '来自 ' + snapshotDate + ' 模型快照'
      : restricted
        ? '只核对选中的 ' + files.length + ' 份资料。'
        : remark
          ? '这组数字来自对话，仍需核对原始材料。'
          : secondary.length
            ? '一起看' + name + '的' + synthesis.title + '。'
            : uncertain.length
              ? '另有 ' + uncertain.length + ' 份资料的公司待确认，已单独保存在资料库。'
              : changed
                ? '沿用' + name + '的资料，改看' + lenses[finalTopic].label + '。'
                : earlier && files.length
                  ? '这批材料和上次讨论的' + lenses[finalTopic].label + '有关。'
                  : input.demo && seen
                    ? '上次你在看澄岳科技的产线成本，我把两家公司的毛利率放在一起比较了。'
                    : !q && related.length
                      ? '从资料中识别到' + name + '，先看' + lenses[finalTopic].label + '。'
                      : related.length
                        ? '从已有资料中核对了' + name + '的' + lenses[finalTopic].label + '。'
                        : ''
  const entry: Finding = {
    ...base,
    topic: finalTopic,
    comparison: subjects.length > 1 ? subjects : refinesComparison ? comparison : undefined,
    focusQuestion,
    ...synthesis,
    why,
    previous: restricted ? undefined : prior?.slice(0, 370),
  }
  if (synthesis.used.some((id) => related.find((d) => d.ref === id)?.location === '对话 · 用户陈述')) {
    entry.answer = '按你提到的情况，' + entry.answer
  }
  if (!previous && input.demo && seen) entry.previous = seen.previous
  const options = {
    ...state.settings,
    format: /研究报告|深度报告/.test(q)
      ? ('研究报告' as const)
      : /晨会/.test(q)
        ? ('晨会稿' as const)
        : state.settings.format,
  }
  const needed = new Set([...entry.files, ...entry.used])
  const attach = related.filter((d) => needed.has(d.ref!) || (!existing && !entry.used.length))
  const additions = projectSources(
    state,
    attach.filter((d) => !existing?.docs.some((x) => x.ref === d.ref)),
  )
  let p = existing
    ? { ...existing, docs: [...existing.docs, ...additions] }
    : newProject(name, q || entry.title, additions, options, uid())
  entry.owner = p.id
  if (!existing) {
    p = {
      ...p,
      subjects,
      automatic: true,
      headline: entry.title,
      interpretation: entry.answer,
      gap: entry.gap,
      ...(modelDoc
        ? {
            sector: modelDoc.imported!.method,
            framework: '分开研究核心业务、投资组合和净现金，再看控股公司折价对每股价值的影响。',
          }
        : {}),
      trigger: files.length ? '从资料中发现' : '对话提问',
      last: 'draft',
      draft: {
        ...p.draft,
        title: entry.title,
        body: entry.answer,
        analysis: modelDoc ? modelDoc.takeaway : entry.rows.map((r) => r.excerpt).join('\n'),
        challenge: entry.gap,
        first: /追问放在前面|先列问题|先说问题/.test(options.preference),
        sources: usedIndices(p, entry),
        questions: modelDoc ? '核心业务和投资组合对每股价值各贡献多少？' : entry.gap,
      },
    }
  }
  const reply = entry.answer + (entry.gap ? '\n' + entry.gap : '')
  if (!input.demo || p.turns.at(-1)?.answer !== reply)
    p = record(p, q, reply, 'sources', usedIndices(p, entry)[0], undefined, entry.id)
  const next = existing ? update(state, p) : { ...state, projects: [p, ...state.projects] }
  const attached = new Set(attach.map((d) => d.ref))
  const left = [...(state.loose ?? []), ...files.filter((d) => !corpus.some((c) => c.ref === d.ref))].filter(
    (d) => !attached.has(d.ref),
  )
  return addEntry({ ...next, loose: left }, entry)
}
function usedIndices(p: Project, f: Finding) {
  return f.used.map((ref) => p.docs.findIndex((d) => d.ref === ref)).filter((i) => i >= 0)
}
export function findingAction(p: Project | undefined, f: Finding) {
  if (!p || f.owner !== p.id || f.kind !== 'study' || !f.used.length) return 'open'
  if (!p.draft.body.includes(f.answer)) return 'write'
  return usedIndices(p, f).some((i) => !p.draft.sources.includes(i)) ? 'cite' : 'open'
}
export function withFinding(p: Project, f: Finding): Project {
  const action = findingAction(p, f)
  if (action === 'open') return p
  const allSources = unique([...p.draft.sources, ...usedIndices(p, f)]).sort((a, b) => a - b)
  if (action === 'cite') return revise(p, { sources: allSources })
  // It is only safe to replace a pristine auto-generated draft. User-edited and
  // published work gets an append-only revision once the user chooses to write.
  if (
    p.automatic &&
    !p.past.length &&
    !p.future.length &&
    !p.releases.length &&
    p.draft.body === p.interpretation
  ) {
    return revise(p, {
      title: f.title,
      body: f.answer,
      analysis: f.rows.map((r) => r.excerpt).join('\n'),
      challenge: f.gap,
      questions: f.gap,
      sources: usedIndices(p, f),
    })
  }
  return revise(p, {
    body: [p.draft.body, f.answer].filter(Boolean).join('\n\n'),
    sources: allSources,
  })
}
