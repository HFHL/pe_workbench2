import { PersonalTask, PersonalUpdates } from './PersonalViews'
import { bookFor, frameworkFor } from './personal'
import { latestWorkbook } from './importedModel'
import { outsideMarket } from './intent'
import { before, after, decline } from './cxmtImpact'
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import {
  IconArrowRight,
  IconTrendingDown,
  IconBell,
  IconCalendarWeek,
  IconChartHistogram,
  IconChevronRight,
  IconCheck,
  IconFileAnalytics,
  IconFileText,
  IconMenu2,
  IconMoon,
  IconProgress,
  IconScale,
  IconSun,
  IconMessageQuestion,
  IconBellRinging,
  IconFileCheck,
  IconFolders,
  IconFileDescription,
} from '@tabler/icons-react'
import { CompanyIcon } from './CompanyIcon'
import { CompanyOrder, DeleteCompany } from './CompanyControls'
import { AgentButton, NotificationButton } from './Navigation'
import { Landscape } from './Landscape'
import { Popover } from './Popover'
import { useDesk } from './useDesk'
import { quantity, revise, currentRelease } from './core'
import { isPreparing, questions, type InboxRow } from './workspace'
import { signed, type ClosingQuote } from './market'
import { snapshotFor, models } from './companyModels'
import type { Company } from './board'

export function DeskActions() {
  const { dark, setDark } = useDesk()
  const theme = dark ? '切换到浅色模式' : '切换到深色模式'
  return (
    <div className="desk-actions">
      <button className="icon-btn" title={theme} aria-label={theme} onClick={() => setDark(!dark)}>
        {dark ? <IconSun /> : <IconMoon />}
      </button>
      <NotificationButton />
      <AgentButton />
    </div>
  )
}
export function Shortcuts({ onPick }: { onPick?: () => void }) {
  const {
    state,
    input,
    inputText,
    setInputText,
    open,
    show,
    go,
    firms,
    modelFor,
    company,
    selected,
    active,
  } = useDesk()
  const subjects = selected.length
    ? [...new Set(selected.flatMap((d) => d.entities ?? []))]
    : company
      ? [company.name]
      : (active?.subjects ?? [])
  const name = subjects[0] ?? firms[0]?.name ?? '长鑫科技'
  const trackingName = company?.name ?? state.projects.find((pr) => pr.id === state.discussing)?.name ?? name
  const peer = subjects[1] ?? firms.find((c) => c.name !== name)?.name
  function fill(question: string) {
    onPick?.()
    setInputText(question)
    requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.select()
    })
  }
  // Keep a partially written question when the user adds an instruction.
  const apply = (example: string, addition: string) =>
    fill(inputText.trim() ? (inputText + '\n' + addition).slice(0, 800) : example)
  return (
    <div className="side-tools">
      <button
        onClick={() =>
          apply(
            selected.length
              ? '帮我解读这些财报，收入和盈利表现如何？'
              : '帮我解读' + name + '的财报，收入和盈利表现如何？',
            '从财报中找出关键变化，并列出原文依据。',
          )
        }
      >
        <IconChartHistogram />
        财报解读
      </button>
      <button
        onClick={() =>
          apply(
            peer
              ? '对比' + name + '和' + peer + '，各自的盈利情况有什么变化？'
              : name + '的收盘价与模型估值相差多少？',
            peer ? '对比两家的盈利能力，列出原文依据。' : '对照收盘价和模型估值，标明日期与依据。',
          )
        }
      >
        <IconScale />
        {peer ? '公司对比' : '估值对照'}
      </button>
      <Popover
        label="情景测算"
        className="start-model"
        trigger={
          <>
            <IconFileAnalytics />
            情景测算
          </>
        }
      >
        <small>选择要测算的公司</small>
        {firms.map((c) => (
          <button key={c.name} onClick={() => modelFor(c)}>
            <CompanyIcon name={c.name} small />
            <span>{c.name}</span>
            <em>
              {latestWorkbook(c.primary)?.imported?.method ??
                snapshotFor(c.primary)?.method ??
                (c.primary?.model ? '已有模型' : '填入假设')}
            </em>
          </button>
        ))}
      </Popover>
      <Popover
        label="生成研报"
        className="start-report"
        trigger={
          <>
            <IconFileText />
            生成研报
          </>
        }
      >
        <small>选择工作稿，整理为研究报告</small>
        {state.projects
          .filter((p) => !isPreparing(p))
          .map((p) => (
            <button key={p.id} onClick={() => open(revise(p, { kind: '研究报告' }), 'draft')}>
              <IconFileText size={16} />
              <span>
                {p.name} · {p.draft.title}
              </span>
            </button>
          ))}
        <button onClick={() => go('library')}>
          <IconFolders size={16} />
          全部研究成果
        </button>
      </Popover>
      <button
        onClick={() =>
          state.personal
            ? fill(
                trackingName === '腾讯控股'
                  ? '帮我跟踪腾讯的现金流和 AI 投入'
                  : '帮我长期跟踪' + trackingName + '，有风险及时提醒我',
              )
            : show('watch', { owner: company?.owner.id ?? active?.owner })
        }
      >
        <IconCalendarWeek />
        定期跟踪
      </button>
    </div>
  )
}

export function seriesFor(c: Company) {
  return snapshotFor(c.primary)?.series
}
export function Sparkline({ values, markEnd = false }: { values: number[]; markEnd?: boolean }) {
  const id = useId()
  const min = Math.min(...values),
    span = Math.max(...values) - min || 1
  const y = (v: number) => 38 - ((v - min) * 31) / span
  const path = values.map((v, i) => (i ? 'L' : 'M') + (i * 150) / (values.length - 1) + ' ' + y(v)).join(' ')
  return (
    <svg className="desk-spark" viewBox="0 0 150 50" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".19" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
        </linearGradient>
      </defs>
      <path d={path + 'V50H0Z'} fill={'url(#' + id + ')'} />
      <path
        d={path}
        stroke="currentColor"
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
      />
      {markEnd && (
        <path
          d={'M150 ' + y(values.at(-1)!) + 'h0'}
          stroke="currentColor"
          strokeWidth="5"
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
        />
      )}
    </svg>
  )
}
export function QuotePreview({ quote }: { quote: ClosingQuote }) {
  const { date, price, currency, delta, dayMove, preview, source } = quote
  const direction = delta > 0 ? 'price-up' : delta < 0 ? 'price-down' : ''
  return (
    <span className="quote-preview" title={source + ' · ' + date + ' 收盘快照 · 不复权'}>
      <span className="quote-numbers">
        <small>{date.slice(5).replace('-', '/')} 收盘价</small>
        <b>
          {price.toFixed(2)} <em>{currency}</em>
        </b>
        <span
          className={direction}
          aria-label={'单日涨跌 ' + signed(delta) + ' ' + currency + '，' + dayMove}
        >
          {signed(delta)}　{dayMove}
        </span>
      </span>
      <span className={'quote-trend ' + direction}>
        <small>近 {preview.length} 日</small>
        <Sparkline values={preview} markEnd />
      </span>
    </span>
  )
}
function CompanyCards({ c }: { c: Company }) {
  const { openCompany, arrival } = useDesk()
  const snapshot = snapshotFor(c.primary)
  const imported = latestWorkbook(c.primary)?.imported
  const series = snapshot?.series
  const { code, quote } = c
  const status = arrival?.name === c.name ? arrival.kind : undefined
  const entering = status === 'new' || status === 'replay'
  const row = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (status) row.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [status])

  function card(label: string, value: ReactNode, section: string, extra?: ReactNode) {
    return (
      <button className="watch-card" onClick={() => openCompany(c.name, section)}>
        <small>{label}</small>
        <span>
          <b>{value}</b>
          {extra}
        </span>
      </button>
    )
  }
  const sources = card('相关资料', c.materials.length + ' 份', 'sources')
  const studies = card('研究记录', c.studies.length + ' 次', 'history')
  const drafts = card('工作稿', c.related.length + ' 份', 'history')
  const priceCard = quote && (
    <button className="watch-card watch-price" onClick={() => openCompany(c.name, 'overview')}>
      <QuotePreview quote={quote} />
    </button>
  )
  const metrics = c.owner.personal ? (
    <>
      {priceCard}
      {bookFor(c.owner)
        ? card(
            c.owner.id === 'cx' ? '2027 年末估值' : '分部估值',
            c.owner.id === 'cx' ? (
              <>
                51.22 <em>元</em>
              </>
            ) : (
              <>
                484.23 <em>港元</em>
              </>
            ),
            'valuation',
          )
        : card(
            '估值模型',
            c.owner.personal.jobs.some((j) => j.kind === 'model') ? '更新中' : '原工作簿',
            'valuation',
          )}
      {card(
        '投资框架',
        frameworkFor(c.owner)
          ? '已整理'
          : c.owner.personal.jobs.some((j) => j.kind === 'framework')
            ? '整理中'
            : '待整理',
        'thesis',
      )}
    </>
  ) : imported ? (
    <>
      {priceCard}
      {imported.target != null
        ? card(
            (imported.period ? imported.period + ' 个月' : '') + '封面目标价',
            <>
              {imported.target} <em>{imported.currency}</em>
            </>,
            'valuation',
          )
        : card('估值方法', imported.method.split('（')[0], 'valuation')}
      {imported.discount != null ? card('控股公司折价', imported.discount + '%', 'valuation') : sources}
      {!quote && (imported.forecast ? card('预测起点', imported.forecast, 'valuation') : drafts)}
    </>
  ) : snapshot === models.cxmt && series ? (
    <>
      {priceCard}
      {card(
        '每股估值',
        <>
          {snapshot.after} <em>元</em>
        </>,
        'valuation',
        <span className="price-down">−{decline}</span>,
      )}
      {card(
        series.periods.at(-1) + ' 营收',
        <>
          {series.values.at(-1)!.toLocaleString('zh-CN')} <em>{series.unit}</em>
        </>,
        'financials',
      )}
    </>
  ) : (
    <>
      {sources}
      {studies}
      {drafts}
    </>
  )

  return (
    <div className={'watch-entry' + (entering ? ' entering' : '') + (status ? ' arrived' : '')} ref={row}>
      <div className="watch-clip">
        <div className="watch-row" role="group" aria-label={c.name}>
          <button className="watch-name" onClick={() => openCompany(c.name)} title={'查看' + c.name}>
            <CompanyIcon name={c.name} />
            <span>
              <b>{c.name}</b>
              <small>{code ?? c.primary?.sector ?? '公司研究'}</small>
            </span>
            <IconChevronRight size={14} />
          </button>
          <div className={'watch-metrics' + (quote ? ' with-quote' : '')}>{metrics}</div>
          <DeleteCompany name={c.name} />
          {status && (
            <span role="status" className="watch-result">
              <IconCheck size={14} />
              {entering ? '已加入' : status === 'same' ? '已归档' : '已更新'}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function WatchList() {
  const { listedFirms, go, overlay, arrival } = useDesk()
  // Keep the A-share default. Surface other listings only when explicitly imported.
  const replaying = overlay?.replay?.imported?.name
  const rows = listedFirms.filter(
    (c) => c.name !== replaying && (!outsideMarket(c.name) || latestWorkbook(c.primary)),
  )
  const active = rows.find((c) => c.name === arrival?.name)
  const visible = rows.slice(0, 4)
  if (active && !visible.includes(active)) visible[visible.length - 1] = active
  return (
    <section className="desk-recent">
      <div className="block-title">
        <h2>研究标的</h2>
        <div className="company-tools">
          <CompanyOrder />
          <button onClick={() => go('companies')}>
            全部标的 <IconChevronRight />
          </button>
        </div>
      </div>
      <div className="watch-list">
        {visible.map((c) => (
          <CompanyCards key={c.name} c={c} />
        ))}
        {!visible.length && !replaying && (
          <button className="no-updates" onClick={() => go('companies')}>
            暂无研究标的，前往列表恢复 <IconArrowRight size={14} />
          </button>
        )}
      </div>
    </section>
  )
}
function Notice({ item }: { item: InboxRow }) {
  const { open, review } = useDesk()
  const { p } = item
  const signal = item.kind === 'signal'
  const decision = item.kind === 'decision'
  const icon = signal ? (
    <IconBellRinging />
  ) : decision ? (
    <IconMessageQuestion />
  ) : item.kind === 'paused' ? (
    <IconProgress />
  ) : (
    <IconFileCheck />
  )
  const label = signal
    ? item.event.reviewed
      ? '待处理'
      : '查看变化'
    : decision
      ? '待确认'
      : item.kind === 'paused'
        ? '已暂停'
        : '已完成'
  const snap = snapshotFor(p)
  const text =
    signal && snap && item.event.metric === snap.signal.metric && item.event.value === snap.signal.value
      ? item.event.metric +
        ' ' +
        quantity(item.event.value, item.event.unit) +
        '，高于' +
        ((p.snapshotId ?? p.id) === 'cxmt' ? '原预测 ' : '上年同期 ') +
        quantity(snap.signal.threshold, item.event.unit)
      : signal
        ? item.event.metric +
          '为 ' +
          quantity(item.event.value, item.event.unit) +
          (item.event.triggered ? '，达到提醒条件' : '，未达到提醒条件')
        : decision
          ? '续费率按合同金额还是客户数统计？'
          : p.job?.title || p.draft.title
  return (
    <button
      className={'notice-row ' + (signal ? 'signal' : 'decision')}
      onClick={() => (signal ? review(p, item.w.id, item.index) : open(p, 'job'))}
    >
      <i>{icon}</i>
      <span>
        <b>{p.name}</b>
        <span>{text}</span>
      </span>
      <em>{label}</em>
      <IconChevronRight size={16} />
    </button>
  )
}
export function ValuationNotice() {
  const { impactProject, newImpact, openCompany } = useDesk()
  if (!impactProject) return null
  return (
    <button
      className="notice-row valuation-notice"
      onClick={() => openCompany(impactProject.name, 'valuation')}
    >
      <i>
        <IconTrendingDown size={19} />
      </i>
      <span>
        <b>
          {impactProject.name}每股估值下调 {decline}
        </b>
        <span>
          超额配售增加股本，估值从 {before} 元降至 {after} 元。本次测算沿用原盈利预测。
        </span>
      </span>
      <em>{newImpact ? '查看影响' : '已读'}</em>
      <IconChevronRight size={16} />
    </button>
  )
}
function Attention() {
  const { inbox, running, go, open, newImpact, attentionCount, personal } = useDesk()
  return (
    <section className="desk-updates">
      <div className="block-title">
        <h2>需要关注{!!attentionCount && <span className="pending-count">{attentionCount}</span>}</h2>
        <button onClick={() => go('today')}>
          通知中心 <IconChevronRight />
        </button>
      </div>
      {newImpact && <ValuationNotice />}
      {personal.work.map((j) => (
        <PersonalTask job={j} key={j.id} />
      ))}
      <PersonalUpdates compact />
      {inbox.slice(0, newImpact ? 2 : 3).map((item) => (
        <Notice key={item.kind === 'signal' ? item.w.id + ':' + item.event.at : item.p.id} item={item} />
      ))}
      {running.map((p) => (
        <button key={p.id} className="notice-row" onClick={() => open(p, 'job')}>
          <i>
            <IconProgress className="spin" />
          </i>
          <span>
            <b>{p.name}</b>
            <span>{p.job?.title}</span>
          </span>
          <em>研究中</em>
          <IconChevronRight size={16} />
        </button>
      ))}
      {!attentionCount && !running.length && !personal.work.length && (
        <button className="no-updates" onClick={() => go('today', 'rules')}>
          <IconBell size={17} />
          暂时没有待处理事项，查看跟踪规则 <IconArrowRight size={14} />
        </button>
      )}
    </section>
  )
}
function Drafts() {
  const { state, go, open, openCompany, active } = useDesk()
  const drafts = state.projects
    .filter((p) => !isPreparing(p))
    .sort((a, b) => Number(b.id === active?.owner) - Number(a.id === active?.owner))
    .slice(0, 3)
  if (!drafts.length) return null
  return (
    <section className="working-drafts">
      <div className="block-title">
        <h2>继续研究</h2>
        <button onClick={() => go('library')}>
          全部成果 <IconChevronRight />
        </button>
      </div>
      {drafts.map((p) => {
        const question = questions(p.draft).find((_, i) => !p.draft.checked?.includes(i))
        const released = currentRelease(p)
        return (
          <button
            key={p.id}
            className="working-row"
            onClick={() => (p.personal ? openCompany(p.name, 'history') : open(p, 'draft'))}
          >
            <i>
              <IconFileDescription size={18} />
            </i>
            <span>
              <b>{p.name}</b>
              <small>{p.personal ? p.draft.title : question || p.draft.title}</small>
            </span>
            <span>{p.personal ? '历史对话' : p.draft.kind + ' · ' + (released ? '已定稿' : '草稿')}</span>
            <IconChevronRight size={16} />
          </button>
        )
      })}
    </section>
  )
}
export function Dashboard() {
  const { toggleNav } = useDesk()
  const date = new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })
  return (
    <main className="home-desk">
      <header className="home-bar">
        <button className="icon-btn on-small" aria-label="展开导航" onClick={toggleNav}>
          <IconMenu2 />
        </button>
        <h1>综合看板</h1>
        <span className="desk-date">{date}</span>
        <DeskActions />
      </header>
      <div className="board-scroll">
        <Landscape />
        <div className="home-content">
          <WatchList />
          <Attention />
          <Drafts />
        </div>
      </div>
    </main>
  )
}
