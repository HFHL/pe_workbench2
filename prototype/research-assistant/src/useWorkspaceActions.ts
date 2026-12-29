import { creationTarget, isQuestion, isNegative, unquoted } from './intent'
import { taskCommand } from './researchTask'
import { useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { catalog, fileGroups } from './filing'
import {
  addWatch,
  activeWatch,
  adopt,
  currentRelease,
  finalize,
  revise,
  versionForExport,
  watchName,
} from './core'
import { withFinding } from './organize'
import { latestWorkbook } from './importedModel'
import { snapshotFor, models } from './companyModels'
import {
  compareCompanies,
  writeComparison,
  compareDocuments,
  compareForecast,
  compareRelease,
  type Comparison,
} from './comparison'
import { adjustSnapshot, baseline, calculate, writeSnapshot, type Assumptions } from './sensitivity'
import {
  dismiss,
  fileSelection,
  lookup,
  navigation,
  ordinal,
  subjectsIn,
  undoFiling,
  watchRequest,
  type FilingChange,
} from './workspaceIntents'
import type { useWorkFocus } from './useWorkFocus'
import type { Company } from './board'
import type { Route } from './workspace'
import type { Evidence, Finding, Panel, Project, State, View, WatchRule } from './types'

type Desk = {
  state: State
  setState: Dispatch<SetStateAction<State>>
  route: Route
  firms: Company[]
  focus: ReturnType<typeof useWorkFocus>
  current?: Project
  selected: Evidence[]
  choose: (refs: string[]) => void
  active?: Finding
  comparison?: Comparison
  setComparison: (value?: Comparison) => void
  seeSource: (doc: Evidence) => void
  closeSource: () => void
  open: (p: Project, panel: Panel) => void
  openCompany: (name: string, section?: string) => void
  go: (view: View) => void
  save: (p: Project) => void
  reply: (text: string, answer: string, scope?: string, ref?: string) => void
  showWork: () => void
  highlight: (field: string) => void
  remember: (before: Project, after: Project) => void
}

type Pending = { owner: string; draft: Project['draft']; kind: 'release' | 'watch'; rule?: WatchRule }
const destinations: [RegExp, View, string][] = [
  [/^(首页|综合看板|看板|主界面)$/, 'dashboard', '综合看板'],
  [/^(研究标的|标的列表|公司列表)$/, 'companies', '研究标的'],
  [/^(资料库|文件库|所有文件)$/, 'files', '资料库'],
  [/^(研究成果|所有稿件)$/, 'library', '研究成果'],
  [/^(通知|通知中心|任务中心|提醒中心)$/, 'today', '通知中心'],
  [/^(偏好|记忆|偏好与记忆)$/, 'memory', '偏好与记忆'],
]
const sections: [RegExp, string, string][] = [
  [/投资框架|研究框架|投资逻辑/, 'thesis', '投资框架'],
  [/财务分析|财务指标|财务报表/, 'financials', '财务分析'],
  [/估值模型|估值页|估值$|模型表/, 'valuation', '估值模型'],
  [/研究历程|研究历史|历史讨论/, 'history', '研究历程'],
  [/相关资料|公司资料/, 'sources', '相关资料'],
  [/公司看板|综合概览|公司概览|公司详情|公司主页|公司页/, 'overview', '综合概览'],
]
const panels: [RegExp, Panel, string][] = [
  [/定稿记录|历史版本|版本记录|定稿版本/, 'versions', '定稿记录'],
  [/工作稿|草稿|稿件|稿子|晨会稿|研究报告|编辑器/, 'draft', '工作稿'],
  [/敏感性|情景测算|测算/, 'model', '情景测算'],
  [/跟踪|提醒规则/, 'follow', '跟踪'],
  [/个人备注|我的笔记/, 'notes', '个人备注'],
  [/研究进度|任务结果|任务进度/, 'job', '研究进度'],
  [/全部依据|资料列表/, 'sources', '依据'],
]
const mutating =
  /确认|归档|移到|移入|移动到|归入|归到|分到|划到|定稿|导出|下载|写入|写进|写到|加入|放进|加到|补到|整理成|做成|生成|创建|新建|新增|添加标的|转换为/
const confirm = /^(?:好[的啊]?[，, ]*)?(?:确认|确定)(定稿|跟踪|提醒)?[。！!]*$/
const watchIntent = /跟踪|监控|提醒|盯住|追踪/
const exportIntent =
  /^(?:请|帮我|把|将|直接|给我)*(?:导出|下载)|(?:导出|下载)(?:为|成)?\s*(?:word|docx?|pptx?|xlsx?|excel|文本|txt)/i

export function useWorkspaceActions(d: Desk) {
  const { state, route, focus, firms, selected, active, comparison } = d
  const [query, setQuery] = useState('')
  const [filter, select] = useState('全部')
  const [collapsed, fold] = useState<string[]>([])
  const [assumptions, store] = useState<Record<string, Assumptions>>({})
  function setAssumptions(id: string, value: Assumptions) {
    store((old) => ({ ...old, [id]: value }))
  }
  const pending = useRef<Pending | undefined>(undefined)
  const watchQuestion = useRef<{ owner: string; text: string } | undefined>(undefined)
  const filing = useRef<FilingChange[]>([])
  function resetActions() {
    pending.current = undefined
    watchQuestion.current = undefined
    filing.current = []
    store({})
    setQuery('')
    select('全部')
    fold([])
  }
  function act(text: string): boolean {
    function answer(message: string, scope?: string, ref?: string) {
      d.reply(text, message, scope, ref)
      return true
    }
    const request = text.replace(/[!！。？?]+$/, '').trim()
    const confirming = confirm.exec(text)
    const proposed = pending.current
    if (confirm.test(request) && !confirming)
      return answer('这是在询问确认步骤，未执行。请明确回复“确认定稿”或“确认跟踪”。')
    pending.current = undefined
    const instruction = unquoted(text)
    if (
      isNegative(text) &&
      (mutating.test(instruction) ||
        /打开|切换|进入|关注|跟踪|提醒|更新|恢复|还原|重置|上调|下调|提高|降低/.test(instruction))
    )
      return answer('未执行操作，工作区保持原样。')
    if (isQuestion(text) && mutating.test(instruction) && !navigation.test(instruction)) {
      if (/定稿/.test(instruction))
        return answer('当前稿件未改动。先说“定稿”核对公司和版本，再回复“确认定稿”。')
      return answer('这是在询问操作，尚未执行。请直接说明要应用的修改。')
    }
    const creation = creationTarget(request)
    if (creation !== undefined) {
      if (!creation) return answer('想关注哪家公司？请告诉我公司名称或股票代码。')
      return false
    }
    if (proposed && /^(取消|算了|放弃|不用了|取消定稿|取消跟踪)$/.test(request))
      return answer('已取消这次请求。')
    if (dismiss.test(request) && (focus.source || comparison)) {
      if (focus.source) d.closeSource()
      else d.setComparison()
      d.showWork()
      return answer('已返回，原来的工作位置保留。')
    }
    if (/^(撤回|撤销|还原).*(归档|移动|分组)$/.test(request)) {
      const restored = undoFiling(state, filing.current)
      filing.current = []
      if (restored === state) return answer('没有可以安全撤回的归档，已保留当前分组。')
      d.setState(restored)
      return answer('已恢复原来的分组，原文和引用不变。')
    }
    const move = request.match(
      /(?:移到|移入|移动到|转移到|归档到|归入|归到|分到|划到)\s*[“「]?([^”」]+?)[”」]?(?:的资料库|的分组|名下|组里|组)?$/,
    )
    if (move) {
      const docs = selected.length ? selected : focus.doc ? [focus.doc] : []
      if (!docs.length) return answer('请先打开或选中要归档的资料。')
      const to = move[1] === '未知' ? '' : move[1]
      if (!fileGroups(state).some((group) => group.name === to))
        return answer('资料库没有「' + to + '」分组。请先关注这个标的。')
      const result = fileSelection(state, docs, to)
      if (!result) return answer('资料归属不唯一。请在资料库指定要移动的原分组，其他关联会保留。')
      if (!result.changes.length) return answer('资料已经在这个分组。')
      filing.current = result.changes
      d.setState(result.next)
      d.choose([])
      fold((old) => old.filter((name) => name !== to))
      return answer(
        '已将 ' +
          result.changes.length +
          ' 份资料移到「' +
          (to || '未知') +
          '」。原文、原始标的和引用保留。可以说“撤销归档”。',
      )
    }
    const needle = lookup(request)
    if (needle != null) {
      select('全部')
      fold([])
      setQuery(needle)
      d.go('files')
      const count = new Set(
        fileGroups(state, '全部', needle).flatMap((group) => group.docs.map((doc) => doc.ref)),
      ).size
      return answer(
        '资料库找到 ' + count + ' 份资料。' + (count ? '可以说“打开第一份”。' : '可以换个关键词。'),
        '资料库',
      )
    }
    const navigating = navigation.test(request)
    const destination = request.replace(navigation, '').replace(/(?:页面|界面|一下|吧)$/, '')
    if (navigating) {
      const global = destinations.find(([pattern]) => pattern.test(destination))
      if (global) {
        d.go(global[1])
        return answer('已打开' + global[2] + '。', global[2])
      }
    }
    function read(doc: Evidence) {
      d.seeSource(doc)
      return answer('已打开《' + doc.name + '》，可以选中段落继续问。', doc.name, doc.ref)
    }
    const index = ordinal(request)
    if (navigating && index != null && (comparison || route.view === 'files')) {
      const docs = comparison
        ? comparison.items.map((item) => item.doc)
        : fileGroups(state, filter, query)
            .filter((g) => !collapsed.includes(g.name))
            .flatMap((g) => g.docs)
      return docs[index] ? read(docs[index]) : answer('当前列表里没有这一项。')
    }
    const comparing =
      /对比|比较|对照|比一比|差异/.test(request) && !/写进|写入|添加|引用|补到|改成|替换|加到/.test(request)
    function show(data: Comparison) {
      d.closeSource()
      d.setComparison(data)
      d.showWork()
      return answer(data.summary, data.title)
    }
    if (comparing && selected.length >= 2) {
      d.choose([])
      return show(compareDocuments(selected, text))
    }
    if (navigating && selected.length === 1 && /选中|这份|原文/.test(request)) return read(selected[0])
    if (selected.length && !confirming) return false
    const { matches, unknown } = subjectsIn(request, firms)
    const owner = state.projects.find((p) => p.id === active?.owner)
    const target =
      matches.length === 1 && !unknown.length
        ? matches[0].primary
        : matches.length || unknown.length
          ? undefined
          : (d.current ??
            (route.view === 'company'
              ? undefined
              : (owner ?? (firms.length === 1 ? firms[0].primary : undefined))))
    function needSubject() {
      return answer(
        unknown.length
          ? '没有找到「' + unknown.join('、') + '」的独立工作稿，请先关注该标的。'
          : '要操作哪家公司的工作稿？请说出标的名称。',
      )
    }
    if (confirming && (proposed || confirming[1])) {
      const type = confirming[1]
      const company = state.projects.find((p) => p.id === proposed?.owner)
      if (
        !proposed ||
        !company ||
        company.id !== target?.id ||
        (type && (type === '定稿') !== (proposed.kind === 'release'))
      )
        return answer('没有与当前标的相符的待确认操作，请重新说明要求。')
      if (proposed.kind === 'release') {
        if (company.draft !== proposed.draft) return answer('稿件已经变化，请核对最新内容后重新定稿。')
        const next = finalize(company)
        d.save(next)
        return answer(
          company.name +
            ' 的' +
            company.draft.kind +
            '已定稿 V' +
            next.releases.length +
            '。后续修改会保留此版本。',
          company.name,
        )
      }
      const rule = proposed.rule!
      if (company.watches.some((w) => activeWatch(w) && watchName(w) === watchName(rule)))
        return answer('已有相同条件的模拟跟踪，本次未重复添加。')
      d.save(addWatch(company, rule))
      return answer(
        '已为' + company.name + '添加本地模拟跟踪，' + watchName(rule) + '。仅在原型里演示，未接入实时提醒。',
        company.name,
      )
    }
    if (navigating) {
      const section = sections.find(([pattern]) => pattern.test(destination))
      const tab = panels.find(([pattern]) => pattern.test(destination))
      if (
        section ||
        (!tab && matches.length === 1 && (destination === matches[0].name || matches[0].code === destination))
      ) {
        const name = matches[0]?.name ?? target?.name ?? route.company
        if (!name || unknown.length || matches.length > 1 || !firms.some((c) => c.name === name))
          return needSubject()
        d.openCompany(name, section?.[1])
        return answer('已打开' + name + '的' + (section?.[2] ?? '综合概览') + '。', name)
      }
      if (tab) {
        if (!target) return needSubject()
        d.open(target, tab[1])
        return answer('已打开' + target.name + '的' + tab[2] + '。', target.name)
      }
      if (
        /原文|原件|文件|公告|资料|报告|季报|财报|结果|\.pdf|\.xlsx?|\.docx?/i.test(destination) ||
        /^打开/.test(request)
      ) {
        let key = destination
          .replace(/^(?:这份|这个|该份|相关|第一个|刚才的)/, '')
          .replace(/的?(?:原文|原件|文件|资料)$/, '')
          .replace(/[“”「」《》"]/g, '')
        if (matches.length === 1) key = key.replace(matches[0].name, '').replace(/^的/, '')
        const pool =
          matches.length === 1
            ? matches[0].docs
            : route.view === 'files'
              ? catalog(state)
              : (target?.docs ?? catalog(state))
        const byName = pool.filter((doc) => doc.name.includes(key))
        const hits = key
          ? byName.length
            ? byName
            : pool.filter((doc) => doc.location.includes(key))
          : focus.doc
            ? [focus.doc]
            : active?.used.length
              ? pool.filter((doc) => doc.ref && active.used.includes(doc.ref))
              : []
        if (hits.length === 1) return read(hits[0])
        if (key) {
          setQuery(key)
          select('全部')
          fold([])
          d.go('files')
          return answer(
            hits.length
              ? '有多份同名资料，请指定一份。'
              : '没有唯一匹配的文件，已在资料库搜索“' + key + '”。',
          )
        }
      }
    }
    if (comparing) {
      if (matches.length >= 2) return show(compareCompanies(matches))
      if (/三季|实际|预测|预期差/.test(request) && /预测|预期|实际/.test(request)) {
        if (!target) return needSubject()
        const data = compareForecast(target)
        return data ? show(data) : answer('当前资料缺少同口径的实际与预测数据。')
      }
      if (/定稿|上版|版本|V\d/i.test(request)) {
        if (!target) return needSubject()
        const v = request.match(/V\s*(\d+)/i)
        const data = compareRelease(target, v ? Number(v[1]) - 1 : target.releases.length - 1)
        return data ? show(data) : answer('这份稿件还没有对应的定稿版本。')
      }
    }
    if (
      comparison &&
      !focus.source &&
      /这(个|两|份|里|一|些)|当前|哪一|差异|总结|正在看/.test(request) &&
      !/写入|写进|生成|整理成|定稿|导出|提醒|修改|改成/.test(request)
    )
      return answer(comparison.title + '\n' + (focus.reading?.text ?? comparison.summary))
    if (
      /^(?:请|帮我|把|将|直接|现在|我要|可以|这份|这篇|当前|的|工作稿|稿件|报告|稿子|草稿|晨会稿|研究报告|正式|确认)*定稿(?:吧|了)?$/.test(
        request,
      ) ||
      (matches.length > 0 && /定稿$/.test(request) && !comparing)
    ) {
      if (!target) return needSubject()
      if (currentRelease(target))
        return answer('当前内容已定稿 V' + target.releases.length + '，无需重复定稿。')
      if (focus.version || focus.source) return answer('当前内容只读。请先打开工作稿再定稿。')
      pending.current = { kind: 'release', owner: target.id, draft: target.draft }
      return answer(
        '将把' +
          target.name +
          '《' +
          target.draft.title +
          '》保存为 V' +
          (target.releases.length + 1) +
          '，已有版本保留。请回复“确认定稿”或“取消”。',
        target.name,
      )
    }
    if (exportIntent.test(request)) {
      if (!target) return needSubject()
      const version = request.match(/V\s*(\d+)/i)
      const wanted = version
        ? Number(version[1]) - 1
        : target.id === d.current?.id
          ? focus.versionIndex
          : undefined
      if (wanted != null && !target.releases[wanted]) return answer('没有找到这个定稿版本。')
      const project = wanted != null ? versionForExport(target, wanted) : target
      const format = /xlsx|excel/i.test(text)
        ? 'xlsx'
        : /ppt|演示/i.test(text)
          ? 'pptx'
          : /文本|txt/i.test(text)
            ? 'txt'
            : 'docx'
      if (format === 'xlsx' && !project.model)
        return answer('当前没有可导出的情景模型副本。可导出 Word、PPT 或文本。')
      if (/pdf/i.test(text)) return answer('请在稿件的导出菜单中选择打印并存为 PDF。')
      import('./download')
        .then(({ downloadProject }) => downloadProject(project, format))
        .then(() =>
          answer(
            '已请求在本机下载' + project.name + '的 ' + format.toUpperCase() + ' 文件，未包含个人备注。',
            project.name,
          ),
        )
        .catch(() => answer('文件生成失败，请重试。', project.name))
      return true
    }
    const waiting = watchQuestion.current
    watchQuestion.current = undefined
    const clarifyWatch =
      waiting?.owner === target?.id && waiting && /低于|高于|超过|跌破|小于|大于|突破/.test(request)
    if (
      (watchIntent.test(request) &&
        !/打开|查看|关闭|取消|暂停|停止|删除|提醒中心|跟踪复核|跟踪记录/.test(request)) ||
      clarifyWatch
    ) {
      if (!target) return needSubject()
      const content = clarifyWatch ? waiting!.text + '，' + request : request
      const rule = watchRequest(target, content)
      if (!rule) {
        if (!/低于|小于|不足|跌破|高于|超过|大于|突破|升至/.test(request))
          watchQuestion.current = { owner: target.id, text: request }
        return answer(
          '要在什么条件下提醒？本地只支持单项阈值，金额单位须与标的一致，例如“每天收盘价低于 39 元提醒我”。',
        )
      }
      pending.current = { kind: 'watch', owner: target.id, draft: target.draft, rule }
      return answer(
        target.name +
          ' · ' +
          rule.frequency +
          '模拟检查“' +
          watchName(rule) +
          '”，持续 ' +
          rule.weeks +
          ' 周。请回复“确认跟踪”或“取消”。',
        target.name,
      )
    }
    const adjustment =
      /恢复基准|还原假设|重置测算/.test(request) ||
      (/折现率|市盈率|PE|归母净利|净利润|利润预测/i.test(request) &&
        /上调|下调|上升|提高|增加|下降|降低|调高|调低|减少|降|涨|加|减/.test(request) &&
        /假如|如果|假设|调整|再|测算|情景|折现率|市盈率/.test(request))
    const writing = /写进|写入|加入|放进|加到|写到|补到/.test(request)
    let adjusted: Assumptions | undefined
    if (adjustment) {
      if (!target) return needSubject()
      const m = snapshotFor(target)
      if (m === models.cxmt && !latestWorkbook(target)) {
        const values = adjustSnapshot(request, assumptions[target.id] ?? baseline)
        if (!values)
          return answer('请给出一项变动，例如“折现率提高 1 个百分点”“净利润下降 10%”或“市盈率下调 2 倍”。')
        setAssumptions(target.id, values)
        if (!writing) {
          d.open(target, 'model')
          return answer(calculate(m, values).line + '仅调整测算副本，原模型不变。', target.name)
        }
        adjusted = values
      } else return answer('当前模型没有这项可调的本地假设，原文件未改动。')
    }
    if (writing && (adjusted || /情景|测算结果|测算值/.test(request))) {
      if (!target) return needSubject()
      const m = snapshotFor(target)
      if ((!m && !target.model) || latestWorkbook(target)) return answer('当前没有可写入的测算副本。')
      const next = m
        ? writeSnapshot(target, m, adjusted ?? assumptions[target.id] ?? baseline)
        : adopt(target)
      d.remember(target, next)
      d.open(next, 'draft')
      d.highlight('scenario')
      return answer('已把情景和假设写入' + target.name + '的工作稿，原模型不变。', target.name)
    }
    const format = /研究报告|(?:整理成|生成|做成|写一份)(?:一份)?报告/.test(request)
      ? '研究报告'
      : /晨会稿/.test(request)
        ? '晨会稿'
        : undefined
    if (
      (format && /整理成|做成|生成|改成|改为|写一份|转为|转换为/.test(request)) ||
      (writing &&
        /工作稿|稿件|研究报告|晨会稿|草稿/.test(request) &&
        !/原文|选中|管理层|这段|这句|追问|同比|风险/.test(request))
    ) {
      if (!target) return needSubject()
      const study =
        active?.kind === 'study' && active.owner === target.id && !active.demo ? active : undefined
      let next = target
      if (comparison && !focus.source && writing) {
        next = writeComparison(state, target, comparison)
      } else if (study && (writing || !focus.draft)) {
        next = withFinding(target, study)
      } else if (!format) return answer('没有可以直接写入的本次研究结论。请选择原文，或先说明要研究的问题。')
      if (format && next.draft.kind !== format) next = revise(target, { ...next.draft, kind: format })
      d.remember(target, next)
      d.open(next, 'draft')
      return answer(
        '已在' + target.name + '的' + next.draft.kind + '中整理，保留已有内容和历史定稿。',
        target.name,
      )
    }
    return false
  }
  function runTask(text: string) {
    return taskCommand(d, text)
  }
  return {
    act,
    runTask,
    resetActions,
    assumptions,
    setAssumptions,
    filters: { query, setQuery, filter, select, collapsed, fold },
  }
}
