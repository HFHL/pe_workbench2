import { useEffect, useMemo, useState } from 'react'
import {
  IconArrowUpRight,
  IconBell,
  IconChevronRight,
  IconHistory,
  IconCheck,
  IconChevronDown,
  IconTools,
  IconSparkles,
  IconX,
  IconLoader2,
  IconFileCheck,
  IconNews,
  IconMessage,
} from '@tabler/icons-react'
import { useDesk } from './useDesk'
import { DocIcon } from './Navigation'
import { bookFor, frameworkFor, material, workName } from './personal'
import { confirmationDelay, replyFrames } from './personalReply'
import { events } from './personalEvidence'
import { ModelBasis, NewsSource } from './ResearchLinks'
import type { Dialogue, Project, PersonalWork } from './types'
import './personal.css'

const stamp = (at: number) =>
  new Date(at).toLocaleString('zh-CN', {
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
function ReplyActivity({ m, history }: { m: Dialogue; history: boolean }) {
  const {
    personal: { progress },
  } = useDesk()
  const current = m.preparing && progress?.id === m.id ? progress : undefined
  const intro = useReplyText(m.opening ?? '', current?.openingAt, history)
  const waiting = m.preparing && (!current || current.waiting)
  const opening = !waiting && intro.text && (
    <p className={'reply-intro' + (intro.streaming ? ' reply-stream' : '')}>{intro.text}</p>
  )
  if (m.preparing) {
    if (current?.openingAt && opening) return opening
    return (
      <>
        {opening}
        <div className="reply-activity" role="status" aria-live="polite">
          {current?.done.map((step) => (
            <div key={step.label}>
              <IconCheck size={15} />
              {step.label}
            </div>
          ))}
          <div className="reply-current" key={current?.active}>
            <IconLoader2 className="spin" size={15} />
            {current?.active ?? (progress ? '等待上一条回复' : '正在准备')}
          </div>
        </div>
      </>
    )
  }
  if (!m.trace?.steps.length) return opening || null
  const { steps, elapsed } = m.trace
  return (
    <>
      {opening}
      <details className="reply-trace">
        <summary>
          <IconTools size={14} />
          {steps.length} 次工具调用 · {(elapsed / 1000).toFixed(1)} 秒
          <IconChevronDown size={13} />
        </summary>
        <div>
          {steps.map((step) => (
            <div key={step.label}>
              {step.failed ? <IconX size={14} /> : <IconCheck size={14} />}
              <span>
                {step.label}
                <small>{step.detail}</small>
              </span>
            </div>
          ))}
        </div>
      </details>
    </>
  )
}

// One clock per actively rendering answer. Returning to the page resumes at
// the current position rather than typing the full conversation again.
function useReplyText(value: string, start: number | undefined, history: boolean) {
  const [now, tick] = useState(Date.now)
  const reduced = start && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const frames = useMemo(() => replyFrames(value).reverse(), [value])
  const elapsed = start && !history && !reduced ? now - start : Infinity
  const count = frames.find((frame) => frame.at <= elapsed)?.end ?? 0
  const streaming = count < value.length
  useEffect(() => {
    if (!streaming) return
    const id = window.setInterval(() => tick(Date.now()), 45)
    return () => window.clearInterval(id)
  }, [streaming, start])
  return { text: value.slice(0, count), streaming }
}
export function PersonalMessage({ m, history = false }: { m: Dialogue; history?: boolean }) {
  const { state, openMessage, recallMessage, personal } = useDesk()
  const p = state.projects.find((p) => p.id === m.owner)!
  const start = personal.replyStarts.get(m.id)
  const waiting = m.confirmed && !history && start === undefined
  const { text, streaming } = useReplyText(waiting ? '' : m.answer, start, history)
  const refs = m.preparing || waiting || streaming ? [] : (m.refs ?? [])
  const upload = m.refs?.includes(p.personal!.base) && !m.notice && m.title
  const news = m.notice === 'news' && m.event && events[m.event]
  const label = news ? news.kind : m.notice === 'risk' ? '风险提醒' : '投研助理'
  return (
    <article
      className={'exchange personal-line' + (m.notice === 'risk' ? ' risk-line' : '')}
      data-message={m.id}
    >
      <time dateTime={new Date(m.at).toISOString()}>{stamp(m.at)}</time>
      {upload && (
        <button className="personal-file" onClick={() => openMessage(m, p.personal!.base)}>
          <DocIcon doc={p.docs[0]} />
          <span>{p.docs.find((d) => d.ref === p.personal!.base)?.name}</span>
          <IconArrowUpRight size={14} />
        </button>
      )}
      {m.question && <p className="user-ask">{m.question}</p>}
      <div className="assistant-name">
        {news ? (
          <IconNews size={16} />
        ) : m.notice === 'risk' ? (
          <IconBell size={16} />
        ) : (
          <IconSparkles size={16} />
        )}
        {label}
        <small>{m.scope}</small>
        {history && (
          <button className="mini-link" onClick={() => recallMessage(m.id)}>
            回到对话 <IconArrowUpRight size={13} />
          </button>
        )}
      </div>
      {m.title && <strong className="personal-subject">{m.title}</strong>}
      <ReplyActivity m={m} history={history} />
      {(waiting || (streaming && !text && !m.trace?.steps.length)) && (
        <div className="reply-activity" role="status">
          <div className="reply-current">
            <IconLoader2 className="spin" size={15} />
            {waiting || (m.confirmed && start && start > m.at + confirmationDelay)
              ? '等待上一条回复'
              : '正在回复'}
          </div>
        </div>
      )}
      {!m.preparing && text && <p className={'finding-text' + (streaming ? ' reply-stream' : '')}>{text}</p>}
      {m.event && !streaming && !m.preparing && <NewsSource m={m} />}
      <div className="personal-links">
        {refs.map((ref) => {
          const d = ref === 'verified-checks' ? material(ref) : p.docs.find((doc) => doc.ref === ref)
          if (!d || (upload && ref === p.personal!.base)) return null
          const caption = ref.endsWith('-book')
            ? '查看最新模型'
            : ref.endsWith('-framework')
              ? '投资框架'
              : ref === 'verified-checks'
                ? '三表验收'
                : ref === p.personal!.base
                  ? '上传原件'
                  : d.name.replace(/^.+? · /, '').replace(/\.pdf$/, '')
          return (
            <button key={ref} title={d.name} onClick={() => openMessage(m, ref)}>
              <DocIcon doc={d} size={15} />
              {caption}
            </button>
          )
        })}
      </div>
      {m.basis && !streaming && !m.preparing && !m.trace?.steps.some((step) => step.failed) && (
        <ModelBasis m={m} />
      )}
    </article>
  )
}

export function StudyHistory({ p }: { p: Project }) {
  const { state } = useDesk()
  const [ascending, sort] = useState(true)
  const history = state.dialogue?.filter((m) => m.owner === p.id) ?? []
  return (
    <section className="study-history">
      <div className="block-title">
        <h2>
          研究历程 <small>{history.length} 条对话</small>
        </h2>
        <button onClick={() => sort(!ascending)}>{ascending ? '最新在前' : '最早在前'}</button>
      </div>
      {(ascending ? history : history.reverse()).map((m) => (
        <PersonalMessage key={m.id} m={m} history />
      ))}
    </section>
  )
}

export function StudyOverview({ p }: { p: Project }) {
  const { state, openCompany, recallMessage } = useDesk()
  const study = p.personal!
  const report = frameworkFor(p),
    book = bookFor(p)
  const latest = (state.dialogue ?? [])
    .filter((m) => m.owner === p.id)
    .slice(-3)
    .reverse()
  return (
    <>
      <section className="company-brief">
        <div className="block-title">
          <h2>
            <IconSparkles />
            研究判断
          </h2>
          <button onClick={() => openCompany(p.name, 'thesis')}>
            {report ? '投资框架' : '投资框架进度'} <IconChevronRight />
          </button>
        </div>
        <h3>{p.draft.title}</h3>
        <p>{p.draft.body}</p>
        {study.focus && <p>你的关注点　{study.focus}</p>}
      </section>
      <section>
        <div className="block-title">
          <h2>
            长期跟踪 <small>{study.tracking ? '跟踪中' : '已暂停'}</small>
          </h2>
        </div>
        <p>
          {p.id === 'tx'
            ? '留意自由现金流能否连续两季转正、算力预付款能否放缓，同时复核游戏与广告增长。'
            : '按季核对少数股东损益、存储价格和 HBM 量产进度。三季度少数股东损益占税前利润 34.88%，仍需下一季验证。'}
        </p>
        <button className="list-row" onClick={() => openCompany(p.name, 'valuation')}>
          <DocIcon doc={book ?? p.docs[0]} />
          <div>
            <h3>{book?.name ?? p.docs[0].name}</h3>
            <p>{book?.location ?? '上传原件 · 只读'}</p>
          </div>
          <IconChevronRight />
        </button>
      </section>
      <section>
        <div className="block-title">
          <h2>最近对话</h2>
          <button onClick={() => openCompany(p.name, 'history')}>
            研究历程 <IconChevronRight />
          </button>
        </div>
        {latest.map((m) => (
          <button className="list-row" key={m.id} onClick={() => recallMessage(m.id)}>
            <IconMessage />
            <div>
              <h3>{m.question || m.title || m.answer}</h3>
              <p>{stamp(m.at)}</p>
            </div>
            <IconArrowUpRight />
          </button>
        ))}
      </section>
    </>
  )
}

export function PersonalTask({ job }: { job: PersonalWork }) {
  const { personal, state, go } = useDesk()
  const company = state.projects.find((p) => p.id === job.owner)?.name
  if (job.kind === 'model')
    return (
      <button className="personal-task" onClick={() => go('today', 'running')}>
        <IconLoader2 className="spin" size={16} />
        <strong>
          {company} · {workName.model}
        </strong>
        <small>后台处理中</small>
        <span className="task-phase">本地演示 · 原工作簿可继续查看</span>
      </button>
    )
  const percent = Math.min(
    99,
    Math.max(1, Math.round((100 * (personal.clock - job.start)) / (job.due - job.start))),
  )
  const phases = ['归集财报与公告', '梳理经营驱动', '整理敏感性分析', '核对框架原件']
  return (
    <button className="personal-task" onClick={() => go('today', 'running')}>
      <IconLoader2 className="spin" size={16} />
      <strong>
        {company} · {workName[job.kind]}
      </strong>
      <small>本地回放 {percent}%</small>
      <span className="task-phase" key={Math.floor(percent / 25)}>
        {phases[Math.floor(percent / 25)]}
      </span>
      <progress value={percent} max={100} aria-label={workName[job.kind]} />
    </button>
  )
}
export function PersonalUpdates({ compact = false, read = false }: { compact?: boolean; read?: boolean }) {
  const { personal, openMessage, readMessage, recallMessage } = useDesk()
  const rows = personal.notices.filter((m) => !!m.read === read)
  return (
    <>
      {rows.slice(0, compact ? 3 : undefined).map((m) => {
        const icon =
          m.notice === 'news' ? (
            <IconNews size={17} />
          ) : m.notice === 'risk' ? (
            <IconBell size={17} />
          ) : (
            <IconFileCheck size={17} />
          )
        if (compact)
          return (
            <button key={m.id} className="notice-row personal-notice" onClick={() => openMessage(m)}>
              <i>{icon}</i>
              <span>
                <b>
                  {m.scope} · {m.title}
                </b>
                <span>{m.answer}</span>
              </span>
              <em>{stamp(m.at)}</em>
              <IconChevronRight size={15} />
            </button>
          )
        return (
          <section key={m.id} className="inbox-item">
            <button className="inbox-link" onClick={() => openMessage(m)}>
              {icon}
              <div>
                <span>
                  {m.scope} · {stamp(m.at)}
                </span>
                <h3>{m.title}</h3>
                <p>{m.answer}</p>
              </div>
              <IconChevronRight size={15} />
            </button>
            {m.basis && <ModelBasis m={m} />}
            <div className="inbox-actions">
              {m.event && <NewsSource m={m} />}
              <button className="text-link" onClick={() => recallMessage(m.id)}>
                回到对话
              </button>
              {!read && (
                <button className="text-link" onClick={() => readMessage(m.id)}>
                  标为已读
                </button>
              )}
            </div>
          </section>
        )
      })}
    </>
  )
}
export function PersonalTracking() {
  const { state, openCompany } = useDesk()
  return (
    <>
      {state.projects
        .filter((p) => p.personal)
        .map((p) => (
          <button key={p.id} className="list-row" onClick={() => openCompany(p.name, 'overview')}>
            <IconBell />
            <div>
              <h3>{p.name}</h3>
              <p>{p.id === 'tx' ? '自由现金流、AI 投入、游戏和广告' : '利润归属、存储价格、HBM 交付'}</p>
            </div>
            <span>{p.personal!.tracking ? '跟踪中' : '已暂停'}</span>
            <IconChevronRight />
          </button>
        ))}
    </>
  )
}
export function DesktopPermission() {
  const [access, setAccess] = useState(() =>
    typeof Notification === 'undefined' ? 'unavailable' : Notification.permission,
  )
  if (access !== 'default')
    return (
      <small className="desktop-hint">
        {access === 'granted' ? '已允许系统通知' : '当前仅在工作台内提醒'}
      </small>
    )
  return (
    <button
      className="outline"
      onClick={async () => {
        try {
          setAccess(await Notification.requestPermission())
        } catch {
          setAccess('unavailable')
        }
      }}
    >
      <IconBell size={16} />
      开启系统通知
    </button>
  )
}
export function PersonalBanner() {
  const {
    personal: { banner: m, dismiss },
    openMessage,
  } = useDesk()
  if (!m) return null
  return (
    <aside className="personal-banner" role="status">
      <IconBell size={18} />
      <button
        onClick={() => {
          dismiss()
          openMessage(m)
        }}
      >
        <strong>
          {m.scope} · {m.title}
        </strong>
        <span>{m.answer}</span>
      </button>
      <button aria-label="收起通知" onClick={dismiss}>
        <IconX size={16} />
      </button>
    </aside>
  )
}
export function HistoryButton() {
  const { state, company, openCompany } = useDesk()
  const current = company?.owner ?? state.projects.find((p) => p.id === state.discussing)
  if (!current?.personal) return null
  return (
    <button
      className="icon-btn"
      aria-label="回看历史对话"
      title={current.name + ' · 研究历程'}
      onClick={() => openCompany(current.name, 'history')}
    >
      <IconHistory size={18} />
    </button>
  )
}
