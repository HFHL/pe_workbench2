import { isNegative, isQuestion, unquoted } from './intent.ts'
import {
  adoptJob,
  cancelJob,
  durationMs,
  elapsed,
  jobConflict,
  pauseJob,
  resolveJob,
  resumeJob,
  startJob,
} from './core.ts'
import { subjectsIn } from './workspaceIntents.ts'
import type { Company } from './board.ts'
import type { Evidence, Panel, Project, State } from './types.ts'
import type { useWorkFocus } from './useWorkFocus'

type TaskDesk = {
  state: State
  current?: Project
  firms: Company[]
  selected: Evidence[]
  focus: ReturnType<typeof useWorkFocus>
  choose: (refs: string[]) => void
  save: (p: Project) => void
  reply: (text: string, answer: string, scope?: string) => void
  open: (p: Project, tab: Panel) => void
  remember: (before: Project, after: Project) => void
  highlight: (field: string) => void
}
export function taskIntent(text: string) {
  const q = unquoted(text).replace(/[。！!？?\s]/g, '')
  if (/改为|改成|替换|标题|补一句|加一句/.test(q)) return
  if (/(忽略|放弃|不采用|不用)(这次|本次|任务|研究|的)*结果/.test(q)) return 'dismiss'
  if (/任务结果|研究结果|后台结果|本次结果/.test(q)) {
    if (/追加|附到|补到/.test(q)) return 'append'
    if (/采用|采纳|写入|写进|接受|合并/.test(q)) return 'adopt'
    if (/查看|打开|看看|回到|检查|看下/.test(q)) return 'open'
  }
  if (/暂停|取消|停止|中止/.test(q) && /任务|后台研究|研究任务|^暂停研究$/.test(q))
    return /暂停/.test(q) ? 'pause' : 'cancel'
  if (/继续任务|恢复任务|恢复研究|继续.*的任务|接着做任务/.test(q)) return 'resume'
  if (/任务进度|查看进度|研究进展|进度如何|做到哪|任务怎么样|后台任务.*了[吗么没]|任务状态/.test(q))
    return 'status'
  if (
    /后台.*(核对|研究|整理|复核|检查|分析|生成|处理|汇总|跟进|跑)|(?:核对|研究|整理|复核|检查|分析|生成|处理|汇总).*放到后台|开始研究任务|启动.*任务|^(请|帮我)?继续研究$/.test(
      q,
    )
  )
    return 'start'
}

export function taskLabel(p: Project, now: number) {
  const job = p.job
  if (!job) return ''
  if (job.status === 'running') return '进行中 · ' + Math.floor((elapsed(p, now) * 100) / durationMs) + '%'
  if (job.status === 'paused') return '已暂停'
  if (job.status === 'waiting') return '待确认'
  if (job.status === 'cancelled') return '已取消'
  return p.unread ? '待审阅' : '已审阅'
}

export function taskCommand(d: TaskDesk, text: string) {
  const action = taskIntent(text)
  if (!action) return false
  const { current, state, firms, focus, selected } = d
  function answer(value: string, owner?: Project) {
    d.reply(text, value, owner?.name)
    return true
  }
  const dismiss =
    /^(?:请|帮我|保留原稿[，, ]*)*(?:忽略|放弃|不采用|不用)(?:这次|本次|任务|研究|的)*结果[。!！]*$/.test(
      text,
    )
  if (
    action !== 'status' &&
    ((action === 'dismiss' && !dismiss) ||
      (!dismiss && isNegative(text)) ||
      (action !== 'open' && isQuestion(text)))
  )
    return answer('没有更改任务或稿件。')
  const { matches, unknown } = subjectsIn(text, firms)
  const active = state.projects.filter(
    (p) => p.job && (p.unread || ['running', 'paused', 'waiting'].includes(p.job.status)),
  )
  if (unknown.length || matches.length > 1) return answer('请指定一个已有的标的，任务会留在该标的下。')
  let target = matches.length ? matches[0].primary : current
  const fromSource = focus.doc && (!matches.length || /这份|选中|原文/.test(text)) ? focus.doc : undefined
  const attached = selected.length ? selected : fromSource ? [fromSource] : []
  if (action === 'start' && !target && !matches.length && attached.length) {
    const possible = state.projects.filter((p) =>
      attached.every((doc) => p.docs.some((d) => d.ref && d.ref === doc.ref)),
    )
    if (possible.length === 1) target = possible[0]
  }
  if (!matches.length && !target) {
    if (action !== 'start' && active.length === 1) target = active[0]
    else if (firms.length === 1) target = firms[0].primary
  }
  if (
    action === 'status' &&
    !matches.length &&
    (!target?.job || (!current && active.length > 1)) &&
    active.length
  )
    return answer(active.map((p) => p.name + ' · ' + taskLabel(p, Date.now())).join('\n'))
  if (!target)
    return answer(
      '请告诉我是哪家公司的任务。' +
        (active.length ? '目前有' + active.map((p) => p.name).join('、') + '。' : ''),
    )
  const p = target,
    job = p.job
  const reply = (value: string) => answer(value, p)
  if (action === 'start') {
    if (job?.status === 'paused' && /继续研究/.test(text)) {
      d.save(resumeJob(p))
      return reply(p.name + ' 的后台任务已继续，沿用开始时的资料。')
    }
    if (job && (p.unread || ['running', 'waiting', 'paused'].includes(job.status)))
      return reply(p.name + ' 已有任务' + taskLabel(p, Date.now()) + '，请先处理这次任务。')
    const onPage = p.id === current?.id
    const release = onPage ? focus.versionIndex : undefined
    const historical = release != null ? p.releases[release] : undefined
    const indices = attached.map((doc) =>
      p.docs.findIndex((d) => d === doc || (!!d.ref && d.ref === doc.ref)),
    )
    if (indices.some((i) => i < 0))
      return reply('所选资料不属于' + p.name + '的这份稿件。请打开对应的标的再开始。')
    const reports = p.docs.flatMap((doc, i) =>
      /财报|业绩|年报|季报|半年报|财务报告/.test(doc.name) ? [i] : [],
    )
    const sources = indices.length
      ? indices
      : (historical?.draft.sources ?? (/财报|季报|业绩/.test(text) && reports.length ? reports : undefined))
    const excerpt =
      fromSource && attached.length === 1 && fromSource.ref === attached[0].ref
        ? focus.reading?.text
        : undefined
    const titles = sources?.map((i) => p.docs[i].name)
    const summary = sources?.length
      ? sources
          .map((i) => {
            const doc = p.docs[i]
            return doc.name + ' · ' + doc.location + '\n' + (excerpt || doc.text.slice(0, 320))
          })
          .join('\n\n')
      : undefined
    const scope = titles?.length
      ? titles.join('、')
      : p.name + ' · ' + (historical?.draft.kind ?? p.draft.kind)
    const next = startJob(p, text, Date.now(), { sources, scope, summary, releaseIndex: release })
    if (next === p) return reply('当前任务没有变化。')
    d.save(next)
    if (selected.length) d.choose([])
    const bound = next.job!.binding!
    return reply(
      p.name +
        ' 已开始后台整理（本机模拟）。按' +
        bound.version +
        '及启动时的 ' +
        bound.sources.length +
        ' 份资料核对。你可以切换页面或继续编辑，结束后我会提醒你审阅，工作稿保持原样。',
    )
  }
  if (!job) return reply(p.name + ' 没有对应的任务。')
  if (action === 'status') return reply(p.name + ' · ' + taskLabel(p, Date.now()) + '。' + job.title)
  if (action === 'open') {
    d.open(p, 'job')
    return reply('已打开' + p.name + '的任务记录。' + taskLabel(p, Date.now()) + '。')
  }
  if (action === 'pause' || action === 'resume' || action === 'cancel') {
    const next = action === 'pause' ? pauseJob(p) : action === 'cancel' ? cancelJob(p) : resumeJob(p)
    if (next !== p) d.save(next)
    return reply(
      p.name +
        ' 的任务' +
        (next === p ? '当前为' : '') +
        taskLabel(next, Date.now()) +
        '。已有稿件和资料保留。',
    )
  }
  if (!p.unread || job.status !== 'done' || !job.result) return reply(p.name + ' 没有待审阅的任务结果。')
  if (current && current.id !== p.id) return reply('请先打开' + p.name + '的任务结果，当前公司和稿件未修改。')
  if (action === 'dismiss') {
    d.save(resolveJob(p))
    return reply('已保留原稿，' + p.name + '本次结果可在任务记录里查看。')
  }
  const conflict = jobConflict(p)
  if (conflict === 'draft' && action !== 'append')
    return reply(
      '任务开始后稿件或定稿版本已变化，未改动原稿。可以先说“查看任务结果”，再选择“追加任务结果”或“忽略本次结果”。',
    )
  const next = adoptJob(p, action === 'append')
  if (next === p) return reply('任务的原始标的或引用资料已变化，未写入。请重新核对。')
  d.remember(p, next)
  d.open(next, 'draft')
  d.highlight('body')
  return reply(
    next.draft === p.draft
      ? '内容已在工作稿里，没有重复写入。'
      : '结果已追加到' + p.name + '的工作稿，原有内容保留。可以说“撤销刚才的修改”。',
  )
}
