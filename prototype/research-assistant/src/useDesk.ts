import { queueReply } from './personalReply'
import { usePersonal } from './usePersonal'
import {
  frameworkFor,
  note,
  material,
  personalNotices,
  restorePersonal,
  startPersonal,
  uploadTencent,
} from './personal'
import { answerPersonal } from './personalChat'
import type { Dialogue } from './types'
import { clearOriginals, withCatalog, personalPreview, catalogId } from './viewer/originals'
import { analysisCommand, analysisTool } from './season/navigation'
import { useWorkspaceActions } from './useWorkspaceActions'
import type { Comparison } from './comparison'
import { useDraftEdits } from './useDraftEdits'
import { useWorkFocus } from './useWorkFocus'
import { readFocus } from './workFocus'
import { conversation, say } from './conversation.ts'
import { asksWorkbook, latestWorkbook } from './importedModel.ts'
import { asksPrice } from './market.ts'
import { projectSources, setFiling } from './filing.ts'
import { defaultPanel, sourceTurn, inboxRows, routeHash, type Route } from './workspace.ts'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type {
  Project,
  Settings,
  State,
  View,
  Panel,
  Evidence,
  Finding,
  CompanySort,
  ModelLink,
  Filing,
} from './types.ts'
import {
  companyLists,
  setCompanyRemoved,
  restoreUploads,
  deskRoute,
  reviewEvent,
  type Company,
} from './board.ts'
import {
  models,
  importAShares,
  modelState,
  migrateDesk,
  snapshotFor,
  isLegacyStudy,
} from './companyModels.ts'
import { newProject } from './examples.ts'
import {
  respond,
  activeFinding,
  prepare,
  refsFor,
  withFinding,
  findingAction,
  subjectsOf,
  latest,
} from './organize.ts'
import { detectTopic, identify, wantsStorage } from './intent.ts'
import { matchProject } from './routing.ts'
import {
  adopt,
  uid,
  undo,
  redo,
  progressJob,
  update,
  runCommand,
  notices,
  revise,
  changeSettings,
  record,
} from './domain.ts'

const LEGACY_KEY = 'workbench.research-assistant.v4'
const PREVIOUS_KEY = 'workbench.research-assistant.v5'
export const STORE_KEY = 'workbench.research-assistant.v6.ashare'
const storeKey = () => (personalPreview() ? 'workbench.personal.local.v1' : STORE_KEY)
type Modal =
  | 'search'
  | 'connections'
  | 'help'
  | 'confirm'
  | 'export'
  | 'model'
  | 'reset'
  | 'attach'
  | 'watch'
  | 'private'
  | 'deleteCompany'
export type Overlay = {
  type: Modal
  replay?: Evidence
  text?: string
  files?: File[]
  watchId?: string
  index?: number
  ref?: string
  owner?: string
  previousId?: string
  auto?: boolean
}
export type { Route } from './workspace.ts'

function lastProject() {
  try {
    return localStorage.getItem(storeKey() + '.last') ?? undefined
  } catch {
    return undefined
  }
}

export function legacyWork() {
  try {
    const prior = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null') as State | null
    return (
      prior?.projects.filter(
        (p) =>
          isLegacyStudy(p) &&
          (p.notes.length ||
            p.past.length ||
            p.future.length ||
            p.releases.length ||
            p.turns.some((turn) => turn.question)),
      ) ?? []
    )
  } catch {
    return []
  }
}

function read() {
  try {
    const current = JSON.parse(localStorage.getItem(storeKey()) || 'null') as State | null
    if (personalPreview()) {
      if (!current?.personal || !current.projects?.length) return startPersonal()
      // Refresh labels from previous rehearsals without rewriting user questions or research notes.
      const rename = (text: string) => text.replace(/(?:完整)?七节(?:投资)?框架/g, '投资框架')
      for (const m of current.dialogue ?? []) {
        if (m.owner !== 'cx' && m.owner !== 'tx') continue
        if (m.answer) m.answer = rename(m.answer)
        if (m.preparing) m.preparing = rename(m.preparing)
        if (m.title) m.title = rename(m.title)
      }
      for (const p of current.projects) {
        const report = frameworkFor(p)
        if (report?.location) report.location = rename(report.location)
      }
      return restorePersonal(current)
    }
    if (current?.schema === 1 && current.projects?.length)
      return prepare({ ...current, projects: current.projects.map((p) => progressJob(p)) })
    const previous = JSON.parse(localStorage.getItem(PREVIOUS_KEY) || 'null') as State | null
    if (previous?.schema === 1 && previous.projects?.length)
      return prepare(importAShares({ ...previous, projects: previous.projects.map((p) => progressJob(p)) }))
    const prior = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null') as State | null
    if (prior?.schema === 1 && prior.projects?.length) return prepare(importAShares(migrateDesk(prior)))
  } catch {
    /* Starts in memory if storage is not available. */
  }
  return personalPreview() ? startPersonal() : modelState()
}
function routeFromURL(state: State) {
  const route = deskRoute(state, location.hash, lastProject())
  if (/^#(?:season|dashboard\/(?:pool|run))(?:\/|$)/.test(location.hash))
    history.replaceState(history.state, '', '#dashboard')
  // Older assistant links open the side panel over the dashboard.
  if (route.view === 'chats' || route.view === 'assistant')
    return {
      ...deskRoute(state, '#dashboard', lastProject()),
      talking: route.view === 'assistant' && location.hash !== '#assistant/new',
    }
  return route
}
function desktopOpen() {
  if (window.matchMedia('(max-width: 939px)').matches) return false
  try {
    return localStorage.getItem(storeKey() + '.assistant') !== 'closed'
  } catch {
    return true
  }
}
function promptDraft() {
  try {
    return sessionStorage.getItem(storeKey() + '.prompt') ?? ''
  } catch {
    return ''
  }
}

function savedTheme() {
  try {
    return (
      (localStorage.getItem(storeKey() + '.theme') ??
        localStorage.getItem(PREVIOUS_KEY + '.theme') ??
        localStorage.getItem(LEGACY_KEY + '.theme')) === 'dark'
    )
  } catch {
    return false
  }
}
export const pageLabels: Record<View, string> = {
  dashboard: '综合看板',
  today: '通知中心',
  company: '公司研究',
  companies: '研究标的',
  chats: '综合看板',
  library: '研究成果',
  assistant: '投研助理',
  files: '资料库',
  tasks: '通知中心',
  tracking: '通知中心',
  memory: '偏好与记忆',
  project: '工作稿',
}

export const panelNames: Record<Panel, string> = {
  analysis: '判断',
  sources: '依据',
  model: '测算',
  draft: '稿件',
  follow: '跟踪',
  notes: '个人备注',
  versions: '定稿记录',
  job: '研究进度',
}
export const jobLabels = {
  waiting: '等你确认',
  running: '进行中',
  done: '已完成',
  paused: '已暂停',
  cancelled: '已取消',
}

export function useController() {
  const [state, setState] = useState<State>(() => withCatalog(read()))
  const [dark, setDark] = useState(savedTheme)
  const { firms, recentFirms, listedFirms, removedFirms } = useMemo(() => companyLists(state), [state])
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#101010' : '#ffffff')
    try {
      localStorage.setItem(storeKey() + '.theme', dark ? 'dark' : 'light')
    } catch {
      /* Session only */
    }
  }, [dark])
  const [route, setRoute] = useState<Route>(() => ({ talking: desktopOpen(), ...routeFromURL(state) }))
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const [toast, setToast] = useState('')
  const [storageFailed, setStorageFailed] = useState(false)
  const [tick, setTick] = useState(Date.now)
  const [inputText, setInputText] = useState(promptDraft)
  useEffect(() => {
    try {
      if (inputText) sessionStorage.setItem(storeKey() + '.prompt', inputText)
      else sessionStorage.removeItem(storeKey() + '.prompt')
    } catch {
      /* Available in memory for this page. */
    }
  }, [inputText])
  const [sideFinding, setSideFinding] = useState<string>()
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 939px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 939px)')
    const changed = () => {
      setCompact(media.matches)
      setRoute((r) => ({ ...r, talking: desktopOpen() }))
    }
    media.addEventListener('change', changed)
    return () => media.removeEventListener('change', changed)
  }, [])
  // Session-only positions keep long manuscripts and older discussion in place while checking evidence.
  const positions = useRef(new Map<string, { top: number; turn?: number }>())
  const [rail, setRail] = useState(false)
  const [drawer, setDrawer] = useState(false)
  type SourceLocation = { index: number; quarter?: number }
  const [locationRef, setLocationRef] = useState<SourceLocation>()
  const inspector = locationRef?.index
  const setInspector = (index?: number, quarter?: number) =>
    setLocationRef(index == null ? undefined : { index, quarter })
  const [comparison, setComparison] = useState<Comparison>()
  const [reference, setReference] = useState<{
    doc: Evidence
    quote?: string
    at?: number | string
    request?: number
  }>()
  const sourceRequest = useRef(0)
  const [link, setLink] = useState<SourceLocation>()
  function closeSource() {
    setReference(undefined)
    setInspector(undefined)
  }
  const toggleNav = () => {
    if (window.matchMedia('(max-width: 1110px)').matches) setDrawer((v) => !v)
    else setRail((v) => !v)
  }
  const [highlight, setHighlight] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [chosen, choose] = useState<string[]>([])
  const [anchored, anchor] = useState<string>()
  const [storeOnly, store] = useState(false)
  const [excluded, exclude] = useState<string[]>([])
  const company = route.view === 'company' ? firms.find((c) => c.name === route.company) : undefined
  const selected = refsFor(state, chosen)
  const panelOpen = !!route.talking
  const [pendingArrival, setArrival] = useState<{
    name: string
    kind: 'new' | 'same' | 'update' | 'replay'
  }>()
  // When a question keeps the mobile assistant on top, reveal the cards on return.
  const arrival = compact && panelOpen && route.view === 'dashboard' ? undefined : pendingArrival
  useEffect(() => {
    if (!arrival) return
    const end = window.setTimeout(() => setArrival(undefined), 2200)
    return () => window.clearTimeout(end)
  }, [arrival])
  const globalView = route.view !== 'project' || !!anchored || !!chosen.length
  const messages = useMemo(() => conversation(state), [state])
  // Display relevant findings from the same history without switching pages.
  const activity = (state.entries ?? []).filter((item, i) => {
    if (item.id === anchored || item.id === sideFinding) return true
    if (!i && item.demo) return false
    if (company) return item.subjects.includes(company.name)
    return route.view !== 'project' || item.owner === route.id
  })
  const active = activity.find((e) => e.id === anchored) ?? activity.at(-1)
  function pickFiles() {
    setDrawer(false)
    fileInput.current?.click()
  }
  const timer = useRef<number>(0)
  const [readAt, setReadAt] = useState(0)
  const p = state.projects.find((p) => p.id === route.id) ?? state.projects[0]
  const focus = useWorkFocus(
    route,
    p,
    reference?.doc ?? (inspector != null ? p.docs[inspector] : undefined),
    comparison?.title,
  )
  const [modelLink, setModelLink] = useState<ModelLink>()
  const tool = analysisTool(route)
  const [toolLabel, setToolLabel] = useState('')
  const toolAction = useRef<((text: string) => boolean) | null>(null)
  const [workbookFile, setWorkbookFile] = useState<File>()
  const pageLabel =
    focus.label ||
    (tool && toolLabel) ||
    (route.view === 'project' ? p.name + ' · ' + panelNames[route.panel] : pageLabels[route.view])
  function reply(question: string, answer: string, scope = pageLabel, ref?: string, sourceLink?: ModelLink) {
    setState((old) => say(old, question, answer, scope, ref, sourceLink))
  }
  const linkedSource = link?.index
  const linkedQuarter = link?.quarter
  const linkSource = (index?: number, quarter?: number) =>
    setLink(index == null ? undefined : { index, quarter })
  function rememberPanel(open: boolean) {
    if (!compact) {
      try {
        localStorage.setItem(storeKey() + '.assistant', open ? 'open' : 'closed')
      } catch {}
    }
  }
  function revealAgent() {
    setDrawer(false)
    rememberPanel(true)
    setRoute((r) => ({ ...r, listen: false, talking: true }))
    requestAnimationFrame(() => input.current?.focus({ preventScroll: true }))
  }
  function hideAgent() {
    rememberPanel(false)
    setRoute((r) => ({ ...r, listen: false, talking: false }))
    requestAnimationFrame(() =>
      document.querySelector<HTMLButtonElement>('.agent-launch')?.focus({ preventScroll: true }),
    )
  }
  function askSource(i: number, quarter?: number) {
    setSideFinding(undefined)
    anchor(undefined)
    choose([])
    revealAgent()
    linkSource(i, quarter)
  }
  function inspect(i: number, quarter?: number) {
    if (!p.docs[i]) return
    setDrawer(false)
    setReference(undefined)
    setInspector(i, quarter)
    close()
    setRoute((r) => ({ ...r, listen: false, talking: !compact && r.talking }))
  }
  const save = useCallback((next: Project) => setState((old) => update(old, next)), [])
  const { editDraft, resetEdits, remember } = useDraftEdits(focus, {
    save,
    reply,
    closeSource,
    highlight: setHighlight,
    returnToDraft() {
      if (compact) hideAgent()
    },
  })
  const settings = (patch: Partial<Settings>) => setState((old) => changeSettings(old, patch))
  const notify = useCallback((msg: string) => {
    window.clearTimeout(timer.current)
    setToast(msg)
    timer.current = window.setTimeout(() => setToast(''), 3200)
  }, [])
  const close = () => setOverlay(null)
  const show = (type: Modal, props: Omit<Overlay, 'type'> = {}) => {
    setDrawer(false)
    setOverlay({ type, ...props })
  }
  const inbox = inboxRows(state)
  const impactProject = state.projects.find((item) => snapshotFor(item) === models.cxmt)
  const newImpact = !!impactProject && !state.readCapitalChange
  const attentionCount =
    inbox.length + Number(newImpact) + personalNotices(state).filter((m) => !m.read).length
  useEffect(() => {
    if (!newImpact) return
    if (
      (route.company === impactProject?.name && route.section === 'valuation') ||
      (route.view === 'project' && route.panel === 'model' && route.id === impactProject?.id)
    )
      setState((old) => ({ ...old, readCapitalChange: true }))
  }, [newImpact, impactProject, route])
  const pending = state.projects.filter(
    (item) => item.job && ['running', 'paused', 'waiting'].includes(item.job.status),
  )
  const running = pending.filter((item) => item.job?.status === 'running')
  const previousJobs = useRef(state.projects)
  useEffect(() => {
    const finished = state.projects.filter(
      (project) =>
        project.job?.status === 'done' &&
        previousJobs.current.some((old) => old.id === project.id && old.job?.status === 'running'),
    )
    previousJobs.current = state.projects
    if (finished.length) notify(finished.map((p) => p.name).join('、') + ' 的模拟任务已完成，结果待审阅。')
  }, [state.projects, notify])
  const events = notices(state.projects, state.settings.quiet)
  const navigate = (next: Route, replace = false) => {
    const hash = routeHash(next)
    linkSource()
    if (!location.hash && !replace) history.replaceState({}, '', routeHash(route))
    if (location.hash !== hash) history[replace ? 'replaceState' : 'pushState']({}, '', hash)
    setDrawer(false)
    closeSource()
    setComparison(undefined)
    setSideFinding(undefined)
    setRoute({ talking: !compact && route.talking, ...next })
    close()
    setHighlight('')
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const go = (view: View, section?: string) => {
    navigate({ view, section, id: p.id, panel: p.last })
  }
  const [modelVisit, reopen] = useState(0)
  function openCompany(name: string, section = 'overview') {
    const item = firms.find((c) => c.name === name)
    if (!item) return
    if (item.owner.personal && section === 'valuation') reopen((v) => v + 1)
    navigate({ view: 'company', company: name, section, id: item.owner.id, panel: item.owner.last })
  }
  function changeMembership(name: string, removed: boolean) {
    setState((old) => setCompanyRemoved(old, name, removed))
    if (pendingArrival?.name === name) setArrival(undefined)
    close()
    notify(removed ? '已删除「' + name + '」，可在研究标的中恢复' : '已恢复「' + name + '」')
  }
  function seeSource(doc: Evidence, quote?: string, at?: number | string) {
    close()
    setInspector(undefined)
    // A second click on the same citation should also return to its original page or cell.
    setReference({ doc, quote, at, request: at == null ? undefined : ++sourceRequest.current })
    if (compact) setRoute((r) => ({ ...r, talking: false }))
  }
  function readMessage(id: string) {
    setState((s) => ({ ...s, dialogue: s.dialogue?.map((m) => (m.id === id ? { ...m, read: true } : m)) }))
  }
  function openMessage(message: Dialogue, ref = message.refs?.[0], at?: number | string) {
    const owner = state.projects.find((v) => v.id === message.owner)
    if (!owner) return
    if (message.notice && !message.read) readMessage(message.id)
    if (message.notice === 'news') return recallMessage(message.id)
    if (at !== undefined) {
      const doc = owner.docs.find((d) => d.ref === ref)
      if (doc) return seeSource(doc, undefined, at)
      return notify('这版资料暂时无法打开，原有记录已保留。')
    }
    if (ref === owner.id + '-book') return openCompany(owner.name, 'valuation')
    if (ref === owner.id + '-framework') return openCompany(owner.name, 'thesis')
    const doc = ref === 'verified-checks' ? material(ref) : owner.docs.find((d) => d.ref === ref)
    if (doc) seeSource(doc)
    else openCompany(owner.name, 'history')
  }
  const personal = usePersonal(state, setState, openMessage)
  const [messageJump, setMessageJump] = useState<{ id: string }>()
  function recallMessage(id: string) {
    setMessageJump({ id })
    revealAgent()
  }
  function followNews(question: string) {
    const result = answerPersonal(state, question, '长鑫科技')
    if (!result) return
    setState(queueReply(result.state))
    revealAgent()
  }
  function selectRefs(refs: string[]) {
    close()
    anchor(undefined)
    choose(refs)
    store(false)
    revealAgent()
  }
  function continueFrom(f: Finding) {
    close()
    anchor(f.id)
    setSideFinding(f.id)
    choose([])
    store(false)
    revealAgent()
  }
  function open(project: Project, panel = defaultPanel(project), opts: Partial<Route> = {}) {
    const current = {
      ...project,
      last: panel,
      unread: !project.job?.binding && (panel === 'job' || panel === 'draft') ? false : project.unread,
    }
    save(current)
    navigate({ view: 'project', id: project.id, panel, ...opts })
  }
  function panel(tab: Panel, source?: number, project = p) {
    save({
      ...project,
      last: tab,
      unread: !project.job?.binding && (tab === 'draft' || tab === 'job') ? false : project.unread,
    })
    setHighlight('')
    setDrawer(false)
    closeSource()
    setComparison(undefined)
    close()
    setSideFinding(undefined)
    linkSource()
    const next = {
      ...route,
      view: 'project' as const,
      id: project.id,
      panel: tab,
      source,
      listen: false,
      talking: !compact && route.talking,
    }
    setRoute(next)
    history.replaceState({}, '', routeHash(next))
  }
  function modelFor(firm: Company) {
    if (latestWorkbook(firm.primary)) return openCompany(firm.name, 'valuation')
    if (firm.primary) return open(firm.primary, 'model')
    // A company known only from a comparison needs a separate working copy for assumptions.
    const target = {
      ...newProject(firm.name, '核对估值假设', projectSources(state, firm.docs), state.settings, uid()),
      subjects: [firm.name],
      automatic: true,
    }
    setState((old) => ({ ...old, projects: [target, ...old.projects] }))
    open(target, 'model')
  }
  function writeScenario() {
    const next = adopt(p)
    remember(p, next)
    const recorded =
      next === p
        ? p
        : record(
            next,
            '',
            '已把 ' + p.assumption + '% 的情景及假设写入' + p.draft.kind + '，原始模型未改动。',
            'draft',
          )
    panel('draft', undefined, recorded)
    setHighlight('scenario')
    notify(next === p ? '稿件已包含当前情景' : '测算已写入草稿')
  }
  function listen(project = p) {
    if (route.listen) {
      setRoute((old) => ({ ...old, listen: false }))
      return
    }
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      notify('当前浏览器不支持朗读，可打开工作稿阅读')
      return
    }
    const voice = window.speechSynthesis
      .getVoices()
      .find((v) => v.localService && v.lang.toLowerCase().startsWith('zh'))
    if (!voice) {
      notify('没有可用的本机中文语音，请打开工作稿阅读')
      return
    }
    const speech = new SpeechSynthesisUtterance(
      [project.name, project.draft.title, project.draft.body].join('。'),
    )
    speech.voice = voice
    speech.lang = 'zh-CN'
    speech.onend = speech.onerror = () => setRoute((old) => ({ ...old, listen: false }))
    window.speechSynthesis.speak(speech)
    setRoute((old) => ({ ...old, listen: true }))
  }
  useEffect(() => {
    if (route.listen) return () => window.speechSynthesis?.cancel()
  }, [route.listen])
  // A private note is never a research prompt, even if its text sounds like an
  // instruction. Route it before task dispatch, file attachment and draft edits.
  function privateRequest(text: string) {
    if (/^(?:打开|查看|回到|进入)(?:我的)?(?:个人备注|私人笔记)[。！!]*$/.test(text)) return false
    const tag = /(?:个人备注|私人备注|私密备注|私人笔记|私密笔记|私下记|记个笔记|仅自己(?:可见)?|只给自己看)/
    const match = tag.exec(text)
    if (!match) return false
    const before = text.slice(0, match.index).trim()
    const after = text.slice(match.index + match[0].length).replace(/^[\s：:，,]+/, '')
    const note =
      after ||
      before
        .replace(/^(?:请|帮我|把|将|记录)+/, '')
        .replace(/(?:记入|记到|写入|写到|存到|保存为|作为|设为|加到|添加为)$/, '')
    const owner = route.view === 'project' ? p.id : (company?.primary?.id ?? active?.owner)
    show('private', { text: note, owner })
    return true
  }
  function receive(question: string, files: Evidence[] = [], previousId?: string, demo = false) {
    if (privateRequest(question)) return
    const collaborating = route.talking
    const batch = [...files, ...(collaborating ? selected : [])]
    const text = collaborating && storeOnly && batch.length ? '只保存资料' : question
    if (!batch.length && !text.trim()) return
    if (
      state.personal &&
      files.length === 1 &&
      batch.length === 1 &&
      files[0].imported?.name === '腾讯控股' &&
      files[0].original &&
      !wantsStorage(text)
    ) {
      const file = files[0]
      const old = state.projects.find((item) => item.id === 'tx')
      const matched = catalogId('tx-base') === file.original?.id
      const now = Date.now()
      const next = uploadTencent(state, file, now, matched)
      const target = next.projects.find((p) => p.id === 'tx')!
      const response = text.trim() ? answerPersonal(next, text, '腾讯控股', now + 1) : undefined
      setState(
        (response && (response.section ? response.state : queueReply(response.state))) ??
          (text.trim()
            ? note(
                next,
                target,
                now + 1,
                text,
                '已记录这个问题。我可以先核对腾讯的游戏、广告、AI 投入或现金流。',
              )
            : next),
      )
      setArrival({
        name: '腾讯控股',
        kind: !old ? 'new' : old.docs.some((d) => d.ref === file.ref) ? 'same' : 'update',
      })
      choose([])
      anchor(undefined)
      exclude([])
      store(false)
      setInputText('')
      rememberPanel(true)
      const section = response?.section
      if (section && section !== 'original')
        navigate({ view: 'company', id: 'tx', company: target.name, section, panel: 'draft', talking: true })
      else {
        navigate({ view: 'dashboard', id: 'tx', panel: 'draft', talking: true })
        if (section === 'original') {
          const ref = response?.state.dialogue?.at(-1)?.refs?.[0]
          const source = target.docs.find((d) => d.ref === ref)
          if (source) seeSource(source)
        }
      }
      return
    }
    const prior = previousId ?? (collaborating && !selected.length ? active?.id : undefined)
    const explicitFocus = anchored || previousId
    const sameQuestion = /^(?:那|那么|再看)?这(?:一家|家|个)(?:公司|标的)?呢[？?！!。]*$/.test(text)
    const previousStudy =
      sameQuestion &&
      state.entries
        ?.slice()
        .reverse()
        .find((f) => f.kind === 'study' && !f.demo)
    const sameTopic = previousStudy
      ? previousStudy.question.match(
          /估值|目标价|股价|收盘价|每股收益|现金流|毛利率|收入|净利润|市场份额/,
        )?.[0]
      : undefined
    const next = respond(state, {
      question: text,
      followUpTopic: sameTopic,
      files: batch,
      selectedOnly: !!collaborating && selected.length > 0,
      context: globalView || explicitFocus ? undefined : p.id,
      previousId: prior,
      freshThread: !prior,
      company:
        prior && explicitFocus
          ? undefined
          : (company?.name ??
            (!prior &&
            !batch.length &&
            firms.length === 1 &&
            (asksPrice(text) ||
              /估值|EPS|每股收益|股本|配售|股数|129.*127|0[.]8376|0[.]8139|盈利预测/i.test(text))
              ? firms[0].name
              : undefined)),
      excluded: collaborating ? excluded : [],
      demo,
    })
    const entry = activeFinding(next)!
    const model = files.find((d) => d.imported && entry.subjects.includes(d.imported.name))
    if (entry.kind === 'study' && model?.imported) {
      const name = model.imported.name
      const previous = recentFirms.find((c) => c.name === name)
      setArrival({
        name,
        kind: !previous ? 'new' : previous.docs.some((d) => d.ref === model.ref) ? 'same' : 'update',
      })
    }
    setState(restoreUploads(next, files, entry))
    store(false)
    choose([])
    anchor(undefined)
    linkSource()
    if (route.talking && inputText.trim() === question.trim()) setInputText('')
    close()
    exclude([])
    setSideFinding(entry.id)
    // A file drop alone updates the workspace quietly. Questions and missing
    // context bring the assistant into view without replacing the current page.
    if (compact && route.view === 'dashboard' && entry.kind === 'study' && model && !text.trim()) {
      hideAgent()
    } else if (route.talking || entry.kind === 'clarify' || (text.trim() && entry.kind !== 'saved')) {
      setRoute((r) => ({ ...r, talking: true, listen: false }))
    } else {
      notify(entry.kind === 'saved' ? entry.answer : '已整理 · ' + entry.title)
    }
  }
  function takeFinding(f: Finding, format?: Settings['format']) {
    const target = state.projects.find((item) => item.id === f.owner)
    if (!target) return
    let next = withFinding(target, f)
    if (format && next.draft.kind !== format) next = revise(next, { kind: format })
    remember(target, next)
    open(next, 'draft')
    if (next !== target) {
      setHighlight('body')
      notify(
        findingAction(target, f) === 'cite'
          ? '已补充引用，可以撤销'
          : '已写入' + next.draft.kind + '，可以撤销',
      )
    }
  }
  const currentProject = route.view === 'project' ? p : company?.primary
  const { act, runTask, resetActions, assumptions, setAssumptions, filters } = useWorkspaceActions({
    state,
    setState,
    route,
    firms,
    focus,
    current: currentProject,
    selected,
    choose,
    active,
    comparison,
    setComparison,
    seeSource,
    closeSource,
    open,
    openCompany,
    go,
    save,
    reply,
    highlight: setHighlight,
    remember,
    showWork() {
      if (compact) hideAgent()
    },
  })
  function command(text: string, project = p, forceContext = false) {
    text = text.trim()
    if (privateRequest(text)) return
    if (
      state.personal &&
      text &&
      !forceContext &&
      !chosen.length &&
      !excluded.length &&
      !anchored &&
      !tool &&
      !comparison &&
      linkedSource == null &&
      !focus.cursor
    ) {
      const context = focus.source?.entities?.[0] ?? currentProject?.name
      const response = answerPersonal(state, text, context)
      if (response) {
        setState(response.section ? response.state : queueReply(response.state))
        if (response.section === 'original') openMessage(response.state.dialogue!.at(-1)!)
        else if (response.section) openCompany(response.company, response.section)
        return
      }
    }
    if (!forceContext && !chosen.length && !excluded.length && !focus.source && !comparison) {
      if (analysisCommand(text) === 'excel') {
        go('files', 'excel')
        reply(text, '已打开工作簿。请选择本机 Excel 文件，原件保持只读。', 'Excel 底稿')
        return
      }
      if (tool && toolAction.current?.(text)) return
    }
    if (!forceContext && !excluded.length && text && runTask(text)) {
      anchor(undefined)
      linkSource()
      return
    }
    // Keep quoted replacement text out of the command parser, including requests
    // that mention exporting or tracking as part of the text being written.
    if (!forceContext && text && !anchored && !selected.length && !excluded.length && editDraft(text)) return
    if (!forceContext && !excluded.length && text && act(text)) {
      anchor(undefined)
      linkSource()
      return
    }
    if (!forceContext && (selected.length || excluded.length)) {
      receive(text)
      return
    }
    if (!text) return
    if (!forceContext && linkedSource != null) {
      const result = sourceTurn(project, linkedSource, text.trim(), linkedQuarter)
      linkSource()
      open(result, route.panel, { talking: true })
      return
    }
    const agentView = globalView
    const match = matchProject(state.projects, text, forceContext)
    const names = forceContext ? [] : identify(text, state.projects.flatMap(subjectsOf))
    const owner = state.projects.find((x) => x.id === active?.owner)
    const current = currentProject
    const fromContext = anchored ? owner : (current ?? owner)
    if (
      !forceContext &&
      !anchored &&
      (!names.length || (names.length === 1 && names[0] === focus.company && !detectTopic(text)))
    ) {
      const answer = readFocus(text, { ...focus, description: pageLabel || route.view })
      if (answer) {
        reply(text, answer, pageLabel, focus.doc?.ref)
        return
      }
    }
    const explicit = names.length
      ? state.projects.find(
          (x) => subjectsOf(x).length === names.length && subjectsOf(x).every((n) => names.includes(n)),
        )
      : undefined
    if (
      !forceContext &&
      !anchored &&
      !names.length &&
      !focus.doc &&
      !focus.reading &&
      ((route.view === 'company' && route.section === 'valuation') ||
        (route.view === 'project' && route.panel === 'model')) &&
      /这(个数|个值|里|个价格)|怎么(算|来)|为何变化/.test(text)
    ) {
      const basis = latestWorkbook(p) ?? p.docs.find((d) => d.ref === 'cxmt-adjusted-pe')
      if (basis) {
        reply(text, basis.text + ' ' + basis.takeaway, pageLabel, basis.ref)
        return
      }
    }
    const target = forceContext ? project : (explicit ?? match ?? fromContext ?? project)
    const homeView = globalView
    const outgoing =
      /测算|估值|如果|假设|股价|目标价|公式|定稿|写入|写进|整理成|做成|稿件|晨会稿|导出|下载|继续研究|任务|进度|简报|跟踪|提醒|记录|私人|笔记|个人备注|把追问|订阅更新/.test(
        text,
      )
    const newSubjects = names.length > 0 && !explicit
    const last = agentView ? active : latest(state, subjectsOf(target))
    if (!forceContext) {
      if (
        !newSubjects &&
        (explicit || fromContext || firms.length === 1 || !agentView) &&
        /股价|收盘价|现价/.test(text) &&
        /跟踪|监控|提醒|盯住|追踪/.test(text) &&
        !/不用|不要|取消|暂停|停止|关闭|删除|查看/.test(text)
      ) {
        show('watch', { text, owner: target.id })
        return
      }
      if (/听一听|听简报|播放简报/.test(text)) {
        listen(target)
        return
      }
      if (
        homeView &&
        !match &&
        !names.length &&
        /昨天|上次|继续研究|继续做/.test(text) &&
        /继续|接着/.test(text)
      ) {
        if (active || company) return receive(text)
        const recent = state.projects.find((v) => v.job?.status === 'paused') ?? fromContext ?? project
        open(recent)
        return
      }
      if (
        last?.kind === 'study' &&
        last.owner === target.id &&
        !newSubjects &&
        !/不要|别|不用|暂不|先不/.test(text) &&
        /写入|写进|整理成|做成|生成|写一份|加到/.test(text) &&
        /晨会稿|研究报告|工作稿|稿件/.test(text) &&
        !/测算|追问|管理层|比较|同比/.test(text)
      ) {
        takeFinding(last, /晨会/.test(text) ? '晨会稿' : /研究报告/.test(text) ? '研究报告' : undefined)
        return
      }
      if (
        !newSubjects &&
        latestWorkbook(target) &&
        asksWorkbook(text) &&
        !/提醒|跟踪|导出|写入|生成/.test(text)
      ) {
        if (/打开|进入/.test(text)) openCompany(target.name, 'valuation')
        else receive(text)
        return
      }
      if (
        newSubjects ||
        (!!snapshotFor(target) &&
          (asksPrice(text) || /估值|目标价|模型|折现|市盈率|DCF/i.test(text)) &&
          !/打开|进入|测算|假设|写入|生成|整理成|改成|导出|跟踪|提醒/.test(text)) ||
        wantsStorage(text) ||
        (agentView && !fromContext && !explicit && !match) ||
        (company && !company.primary && !explicit) ||
        (agentView && (!outgoing || (!target.model && /如果/.test(text)))) ||
        (homeView && !outgoing && !match) ||
        (!homeView && !outgoing && (target.automatic || detectTopic(text) === 'share' || names.length > 1))
      ) {
        receive(text)
        return
      }
    }
    const result = runCommand(target, text, state.settings)
    if (result.project.turns.at(-1)?.answer.startsWith('这句请求超出') && !forceContext) {
      receive(text)
      return
    }
    const changed = result.project.draft !== target.draft
    if (changed) remember(target, result.project)
    const inProject = route.view === 'project' && target.id === route.id
    const keepPage = inProject && (result.panel === 'analysis' || result.panel === 'sources')
    if (keepPage) {
      save(result.project)
      setRoute((r) => ({ ...r, talking: true, listen: false }))
      if (result.evidence != null && target.docs[result.evidence] && /查看原文|打开原文|查看依据/.test(text))
        setInspector(result.evidence)
      return
    }
    open(result.project, result.panel, {
      source: result.evidence,
      talking: !changed || (!compact && route.talking),
    })
    if (changed) setHighlight('draft')
    if (result.panel === 'follow' && result.project.turns.at(-1)?.answer.startsWith('可以。'))
      show('watch', { text })
  }
  function review(project: Project, watchId: string, index = 0) {
    const w = project.watches.find((item) => item.id === watchId)
    if (!w || !w.events[index]) return
    const e = w.events[index]
    open(reviewEvent(project, w.id, e.at), 'follow', { watchId, eventAt: e.at })
  }
  function dismissDemo() {
    if (state.entries?.length !== 1 || !activeFinding(state)?.demo) return
    setState((old) => ({ ...old, entries: [] }))
    anchor(undefined)
    requestAnimationFrame(() => input.current?.focus())
  }
  const [resetting, setResetting] = useState(false)
  async function reset() {
    if (resetting) return
    setResetting(true)
    let result = '已恢复初始演示'
    try {
      const { clearLocalFilings } = await import('./season/pool/monitor')
      const saved = await clearLocalFilings({ allowSessionOnly: !!state.personal })
      if (!saved) {
        // Preserve files still referenced by the last saved workspace.
        result = '已在当前页面重置演示。浏览器无法保存，刷新后可能恢复旧记录。'
      } else {
        await clearOriginals().catch((error) => {
          if (!state.personal) throw error
          result = '已回到长鑫开场，浏览器未能清除本轮原件缓存。'
        })
      }
    } catch {
      notify('未能完整清除记录，请检查存储权限后重试。')
      return
    } finally {
      setResetting(false)
    }
    setArrival(undefined)
    resetEdits()
    resetActions()
    setWorkbookFile(undefined)
    setState(withCatalog(state.personal ? startPersonal() : modelState()))
    setMessageJump(undefined)
    if (state.personal) {
      personal.dismiss()
      rememberPanel(true)
    }
    choose([])
    anchor(undefined)
    store(false)
    positions.current.clear()
    setInputText('')
    exclude([])
    setReadAt(0)
    linkSource()
    navigate(
      {
        view: 'dashboard',
        id: state.personal ? 'cx' : 'cxmt',
        panel: 'draft',
        talking: !!state.personal && !compact,
      },
      true,
    )
    notify(result)
  }
  useEffect(() => {
    if (route.view === 'project') {
      try {
        localStorage.setItem(storeKey() + '.last', p.id)
      } catch {}
    }
  }, [route.view, p.id])
  useEffect(() => {
    try {
      localStorage.setItem(storeKey(), JSON.stringify(state))
      setStorageFailed(false)
    } catch {
      setStorageFailed(true)
    }
  }, [state])
  useEffect(() => {
    if (!running.length) return
    function advance() {
      const now = Date.now()
      setTick(now)
      setState((old) => {
        const projects = old.projects.map((project) => progressJob(project, now))
        return projects.some((project, i) => project !== old.projects[i]) ? { ...old, projects } : old
      })
    }
    advance()
    const interval = window.setInterval(advance, 400)
    document.addEventListener('visibilitychange', advance)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', advance)
    }
  }, [running.length])
  useEffect(() => {
    function back() {
      setDrawer(false)
      closeSource()
      setComparison(undefined)
      setHighlight('')
      setRoute({ talking: route.talking, ...routeFromURL(state) })
      linkSource()
      close()
      setSideFinding(undefined)
    }
    function shortcut(e: KeyboardEvent) {
      if (overlay || drawer) return
      if (
        e.key === 'Escape' &&
        (panelOpen || inspector != null || reference || comparison) &&
        !e.isComposing &&
        !document.querySelector('.pop-content')
      ) {
        if ((inspector != null || reference) && !(compact && panelOpen)) closeSource()
        else if (comparison && !(compact && panelOpen)) setComparison(undefined)
        else hideAgent()
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        show('search')
        return
      }
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        e.key.toLowerCase() === 'z' &&
        route.view === 'project' &&
        route.panel === 'draft' &&
        inspector == null &&
        !reference &&
        !comparison &&
        !(route.talking && window.matchMedia('(max-width:759px)').matches)
      ) {
        e.preventDefault()
        const next = e.shiftKey ? redo(p) : undo(p)
        if (next !== p) {
          setHighlight('')
          save(next)
          notify(e.shiftKey ? '已重做' : '已撤销')
        }
        return
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        revealAgent()
      }
    }
    window.addEventListener('popstate', back)
    window.addEventListener('keydown', shortcut)
    return () => {
      window.removeEventListener('popstate', back)
      window.removeEventListener('keydown', shortcut)
    }
  }, [state, overlay, drawer, inspector, reference, comparison, route, compact])
  return {
    state,
    personal,
    readMessage,
    openMessage,
    recallMessage,
    followNews,
    messageJump,
    modelVisit,
    arrival,
    finishReplay(name: string) {
      close()
      setArrival({ name, kind: 'replay' })
      if (compact) hideAgent()
    },
    dark,
    setDark,
    firms,
    recentFirms,
    listedFirms,
    removedFirms,
    archiveSources: (docs: Evidence[]) => setState((old) => withCatalog(old, docs)),
    fileUnder: (ref: string, filing?: Filing) => setState((old) => setFiling(old, ref, filing)),
    changeMembership,
    setCompanySort: (companySort: CompanySort) => setState((old) => ({ ...old, companySort })),
    company,
    focus,
    pageLabel,
    tool,
    toolAction,
    setToolLabel,
    workbookFile,
    setWorkbookFile,
    reply,
    modelLink,
    setModelLink,
    messages,
    excluded,
    exclude,
    openCompany,
    panelOpen,
    compact,
    hideAgent,
    modelFor,
    comparison,
    setComparison,
    assumptions,
    setAssumptions,
    filters,
    reference,
    closeSource,
    inbox,
    attentionCount,
    impactProject,
    newImpact,
    positions,
    rail,
    toggleNav,
    drawer,
    setDrawer,
    inspector,
    inspectedQuarter: locationRef?.quarter,
    linkedQuarter,
    setInspector,
    revealAgent,
    linkedSource,
    linkSource,
    askSource,
    inspect,
    route,
    setRoute,
    p,
    show,
    overlay,
    close,
    toast,
    storageFailed,
    save,
    settings,
    notify,
    go,
    open,
    panel,
    listen,
    command,
    runTask,
    writeScenario,
    rememberAssistantChange: remember,
    receive,
    takeFinding,
    choose,
    chosen,
    selected,
    privateRequest,
    storeOnly,
    store,
    fileInput,
    pickFiles,
    selectRefs,
    continueFrom,
    active,
    anchor,
    anchored,
    seeSource,
    review,
    dismissDemo,
    reset,
    resetting,
    pending,
    running,
    events,
    input,
    inputText,
    setInputText,
    tick,
    highlight,
    setHighlight,
    readAt,
    setReadAt,
  }
}
export type Controller = ReturnType<typeof useController>
export const DeskContext = createContext<Controller | null>(null)
export function useDesk() {
  return useContext(DeskContext)!
}
