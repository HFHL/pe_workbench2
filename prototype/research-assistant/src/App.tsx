import {
  DesktopPermission,
  PersonalBanner,
  PersonalUpdates,
  PersonalTracking,
  PersonalTask,
} from './PersonalViews'
import { lazy, Suspense, useEffect, useState } from 'react'
import {
  IconArrowRight,
  IconBell,
  IconChevronRight,
  IconFileDescription,
  IconUpload,
  IconListDetails,
  IconPlus,
  IconSearch,
  IconMessageQuestion,
  IconFileCheck,
  IconActivity,
} from '@tabler/icons-react'
import { DeskContext, useController, useDesk, jobLabels } from './useDesk'
import {
  currentRelease,
  endDate,
  dateLabel,
  activeWatch,
  watchName,
  quantity,
  elapsed,
  durationMs,
} from './domain'
import { Dashboard, DeskActions, ValuationNotice } from './Dashboard'
import { acceptable } from './Intake'
import { WorkSurface } from './WorkSurface'
import { Modals } from './Modals'
import { Memory } from './Memory'
import { Navigation, pageLabels as pages } from './Navigation'
import {
  IconMenu2 as IconNavigation,
  IconCircleCheck,
  IconArrowLeft,
  IconPlayerPlay,
} from '@tabler/icons-react'
import { visibleProjects, isPreparing } from './workspace'
import { record, resumeJob } from './core'

// Load the middle workspace independently so it never suspends the assistant.
const AnalysisTools = lazy(() => import('./season/Season'))
const Studio = lazy(() => import('./Studio').then(({ Studio }) => ({ default: Studio })))
const CompanyPage = lazy(() => import('./CompanyPage').then(({ CompanyPage }) => ({ default: CompanyPage })))
const Directory = lazy(() => import('./CompanyPage').then(({ Directory }) => ({ default: Directory })))
const Library = lazy(() => import('./Library'))

function PageBar() {
  const { toggleNav, route, go } = useDesk()
  return (
    <div className="subhead">
      <button aria-label="展开导航" className="icon-btn on-small" onClick={toggleNav}>
        <IconNavigation />
      </button>
      <button className="back-project" onClick={() => go('dashboard')}>
        <IconArrowLeft size={16} />
        综合看板
      </button>
      <span className="slash">/</span>
      <b>{pages[route.view]}</b>
      <div className="spacer" />
      <DeskActions />
    </div>
  )
}
const notificationTabs = [
  ['pending', '最新动态'],
  ['running', '进行中'],
  ['done', '已处理'],
  ['rules', '跟踪规则'],
] as const

function Inbox() {
  const {
    inbox,
    open,
    save,
    review,
    state,
    notify,
    running,
    route,
    go,
    tick,
    show,
    attentionCount,
    impactProject,
    personal,
  } = useDesk()
  const tab = notificationTabs.find(([key]) => key === route.section)?.[0] ?? 'pending'
  const work = personal.work
  const list = state.projects.flatMap((p) => p.watches.map((w) => ({ p, w })))
  const resolved = list
    .flatMap(({ p, w }) => w.events.map((event, index) => ({ p, w, event, index })))
    .filter((r) => r.event.seen)
    .sort((a, b) => b.event.at - a.event.at)
  const finished = state.projects.filter(
    (p) => !p.unread && (p.job?.status === 'done' || p.job?.status === 'cancelled'),
  )
  return (
    <main className="wrap list-view inbox-view">
      <div className="headline">
        <h1>通知中心</h1>
        {state.personal && <DesktopPermission />}
        {!state.personal && tab === 'rules' && (
          <button className="primary" onClick={() => show('watch')}>
            <IconPlus />
            添加跟踪
          </button>
        )}
      </div>
      <div className="profile-tabs" aria-label="通知分类">
        {notificationTabs.map(([key, label]) => (
          <button key={key} aria-current={key === tab ? 'page' : undefined} onClick={() => go('today', key)}>
            {state.personal && key === 'done'
              ? '已读'
              : state.personal && key === 'rules'
                ? '长期跟踪'
                : label}
            {key === 'pending'
              ? ' ' + attentionCount
              : key === 'running'
                ? ' ' + (running.length + work.length)
                : ''}
          </button>
        ))}
      </div>
      {tab === 'pending' && (
        <>
          <ValuationNotice />
          <PersonalUpdates />
          {inbox.map((item) => {
            const { p } = item,
              signal = item.kind === 'signal'
            const pick = (value: string) => {
              const next = resumeJob(p, Date.now(), value)
              save(record(next, value, '已选择' + value + '，另一项保留作对照。', 'job'))
              notify(p.name + ' 已继续研究')
            }
            const action = () =>
              signal
                ? review(p, item.w.id, item.index)
                : open(p, item.kind === 'result' && !p.job?.binding && p.last === 'draft' ? 'draft' : 'job')
            return (
              <section className="inbox-item" key={signal ? item.w.id + item.index : p.id}>
                <button className="inbox-link" onClick={action}>
                  {signal ? (
                    <IconBell />
                  ) : item.kind === 'result' ? (
                    <IconFileCheck />
                  ) : item.kind === 'paused' ? (
                    <IconListDetails />
                  ) : (
                    <IconMessageQuestion />
                  )}
                  <div>
                    <span>
                      {p.name} ·{' '}
                      {signal
                        ? '跟踪更新'
                        : item.kind === 'result'
                          ? '研究已完成'
                          : item.kind === 'paused'
                            ? '已暂停'
                            : '等你确认'}
                    </span>
                    <h3>
                      {signal
                        ? item.event.metric +
                          '为 ' +
                          quantity(item.event.value, item.event.unit) +
                          (item.event.triggered ? '，已达到提醒条件' : '，未达到提醒条件')
                        : item.kind === 'decision'
                          ? '这次复盘，用哪个续费口径？'
                          : p.job!.title}
                    </h3>
                    <p>
                      {signal
                        ? item.event.condition
                        : item.kind === 'decision'
                          ? '按金额看收入留存，按客户数看客户覆盖。上次你优先关注收入质量。'
                          : item.kind === 'paused'
                            ? '任务进度和已读材料均已保留。'
                            : p.job?.result?.body.slice(0, 88)}
                    </p>
                  </div>
                  <IconChevronRight size={16} />
                </button>
                <div className="inbox-actions">
                  {item.kind === 'decision' ? (
                    <>
                      <button className="outline" onClick={() => pick('合同金额 · 93%')}>
                        合同金额 · 93%
                      </button>
                      <button className="outline" onClick={() => pick('客户数 · 88%')}>
                        客户数 · 88%
                      </button>
                      <button className="text-link" onClick={() => open(p, 'sources')}>
                        核对依据
                        <IconArrowRight size={14} />
                      </button>
                    </>
                  ) : item.kind === 'paused' ? (
                    <button className="outline" onClick={() => save(resumeJob(p))}>
                      <IconPlayerPlay size={15} />
                      继续研究
                    </button>
                  ) : (
                    <button className="text-link" onClick={action}>
                      {signal ? '查看跟踪变化' : '审阅研究结果'}
                      <IconArrowRight size={14} />
                    </button>
                  )}
                </div>
              </section>
            )
          })}
          {!impactProject && !attentionCount && (
            <div className="clear-inbox">
              <IconCircleCheck size={18} />
              暂无新动态
            </div>
          )}
        </>
      )}
      {tab === 'running' && (
        <section>
          {work.map((j) => (
            <PersonalTask key={j.id} job={j} />
          ))}
          {!running.length && !work.length && <p className="empty-text">没有正在进行的任务。</p>}
          {running.map((p) => (
            <button className="list-row" key={p.id} onClick={() => open(p, 'job')}>
              <IconListDetails />
              <div>
                <h3>{p.name}</h3>
                <p>{p.job?.title}</p>
                <progress
                  aria-label="研究进度"
                  max={100}
                  value={Math.floor((elapsed(p, tick) * 100) / durationMs)}
                />
              </div>
              <IconChevronRight />
            </button>
          ))}
        </section>
      )}
      {tab === 'done' && (
        <section>
          <PersonalUpdates read />
          {!personal.notices.some((m) => m.read) && !resolved.length && !finished.length && (
            <p className="empty-text">还没有已处理的提醒或已结束的任务。</p>
          )}
          {resolved.map(({ p, w, index, event }) => (
            <button key={p.id + w.id + event.at} className="list-row" onClick={() => review(p, w.id, index)}>
              <IconBell />
              <div>
                <h3>
                  {p.name} · {event.metric}
                </h3>
                <p>
                  {dateLabel(event.at)} · {quantity(event.value, event.unit)} · {event.condition}
                </p>
              </div>
              <span className="status-label">已处理</span>
              <IconChevronRight />
            </button>
          ))}
          {finished.map((p) => (
            <button key={p.id} className="list-row" onClick={() => open(p, 'job')}>
              <IconFileCheck />
              <div>
                <h3>{p.name}</h3>
                <p>{p.job!.title}</p>
              </div>
              <span className="status-label">{jobLabels[p.job!.status]}</span>
              <IconChevronRight />
            </button>
          ))}
        </section>
      )}
      {tab === 'rules' && (
        <section>
          {state.personal ? (
            <>
              <p className="lede">跟踪依据来自投资框架。可以直接告诉助理要继续还是暂停。</p>
              <PersonalTracking />
            </>
          ) : (
            <p className="lede">模拟跟踪 · 选择规则可修改条件或预演一次检查。</p>
          )}
          {!state.personal && !list.length && <p className="empty-text">还没有跟踪中的指标。</p>}
          {list.map(({ p, w }) => (
            <button key={w.id} onClick={() => open(p, 'follow', { watchId: w.id })} className="list-row">
              <IconActivity />
              <div>
                <h3>{p.name}</h3>
                <p>{watchName(w)}</p>
              </div>
              <span className="detail">
                {w.frequency} · 至 {dateLabel(endDate(w))}
              </span>
              <span className="status-label">
                {activeWatch(w) ? '跟踪中' : endDate(w) <= Date.now() ? '已到期' : '已暂停'}
              </span>
              <IconChevronRight />
            </button>
          ))}
        </section>
      )}
    </main>
  )
}

function ProjectList() {
  const { state, open, openCompany } = useDesk()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('全部')
  const rows = visibleProjects(state).filter(
    (p) =>
      [p.name, p.goal, p.sector, p.draft.title].some((s) =>
        s.toLowerCase().includes(search.trim().toLowerCase()),
      ) &&
      (filter === '全部' ||
        (filter === '已定稿' ? !!p.releases.length : !currentRelease(p) && !isPreparing(p))),
  )
  return (
    <main className="wrap list-view">
      <div className="headline">
        <h1>研究成果</h1>
      </div>
      <div className="filter-bar">
        <div className="segmented">
          {['全部', '草稿', '已定稿'].map((label) => (
            <button key={label} aria-pressed={label === filter} onClick={() => setFilter(label)}>
              {label}
            </button>
          ))}
        </div>
        <div className="field-search">
          <IconSearch size={17} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="筛选研究成果"
            placeholder="搜索公司或成果"
          />
        </div>
      </div>
      {!rows.length && <p className="empty-text">没有符合条件的研究成果。</p>}
      {rows.map((p) => {
        const released = filter === '已定稿' || currentRelease(p)
        const preparing = isPreparing(p)
        const draft = released ? p.releases.at(-1)!.draft : p.draft
        return (
          <button
            className="list-row"
            key={p.id}
            onClick={() =>
              p.personal
                ? openCompany(p.name, 'thesis')
                : open(p, preparing ? 'job' : released && !currentRelease(p) ? 'versions' : 'draft')
            }
          >
            <IconFileDescription />
            <div>
              <h3>{p.name}</h3>
              <p>{draft.title}</p>
            </div>
            <span className="detail">{p.docs.length} 份资料</span>
            <span className="status-label">
              {p.personal
                ? p.docs.some((d) => d.ref === p.id + '-framework')
                  ? '投资框架'
                  : '框架整理中'
                : released
                  ? '已定稿 · V' + p.releases.length
                  : preparing
                    ? jobLabels[p.job!.status]
                    : draft.kind + '草稿'}
            </span>
            <IconChevronRight />
          </button>
        )
      })}
    </main>
  )
}

export function App() {
  const c = useController()
  const [dropping, dragOver] = useState(false)
  const { route: r, p, tool } = c
  const [visited, setVisited] = useState(false)
  useEffect(() => {
    if (tool) setVisited(true)
  }, [tool])
  function openBook(files: FileList) {
    if (!tool || files.length !== 1 || !files[0].name.toLowerCase().endsWith('.xlsx') || c.storeOnly)
      return false
    c.setWorkbookFile(files[0])
    c.go('files', 'excel')
    return true
  }
  useEffect(() => {
    document.title = (r.company ?? (r.view === 'project' ? p.name : pages[r.view])) + ' · Workbench 投研助理'
  }, [r.view, r.company, p.name])
  return (
    <DeskContext.Provider value={c}>
      <div
        className={'shell at-' + r.view + (c.rail ? ' rail' : '')}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault()
            if (!c.overlay) dragOver(true)
          }
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) dragOver(false)
        }}
        onDrop={(e) => {
          dragOver(false)
          if (e.defaultPrevented || !e.dataTransfer.files.length) return
          e.preventDefault()
          if (!c.overlay && !openBook(e.dataTransfer.files))
            c.show('attach', {
              auto: true,
              text: r.talking ? c.inputText : '',
              files: Array.from(e.dataTransfer.files),
            })
        }}
      >
        <input
          hidden
          multiple
          ref={c.fileInput}
          type="file"
          accept={acceptable}
          onChange={(e) => {
            if (e.currentTarget.files?.length && !openBook(e.currentTarget.files))
              c.show('attach', {
                auto: true,
                text: r.talking ? c.inputText : '',
                files: Array.from(e.currentTarget.files),
              })
            e.currentTarget.value = ''
          }}
        />
        {dropping && (
          <div className="drop-over">
            <div>
              <IconUpload size={33} />
              {r.talking && c.storeOnly ? '松开存入资料库' : '松开文件，交给助理整理'}
            </div>
          </div>
        )}
        <Navigation />
        {c.storageFailed && (
          <div className="storage" role="alert">
            浏览器无法保存本次修改，离开前请导出。
          </div>
        )}
        <WorkSurface>
          {(visited || tool) && (
            <div className="season-host" hidden={!tool}>
              <Suspense fallback={<p className="wrap empty-text">正在加载…</p>}>
                <AnalysisTools />
              </Suspense>
            </div>
          )}
          {tool ? null : r.view === 'dashboard' || r.view === 'chats' || r.view === 'assistant' ? (
            <Dashboard />
          ) : r.view === 'project' ? (
            <Suspense fallback={<p className="wrap empty-text">正在打开工作稿…</p>}>
              <Studio key={p.id} />
            </Suspense>
          ) : (
            <div className="other-page">
              <PageBar />
              <div className="page-scroll" key={[r.view, r.company, r.section].join('/')}>
                <Suspense fallback={<p className="wrap empty-text">正在打开工作区…</p>}>
                  {r.view === 'company' ? (
                    <CompanyPage />
                  ) : r.view === 'companies' ? (
                    <Directory />
                  ) : r.view === 'files' ? (
                    <Library />
                  ) : r.view === 'memory' ? (
                    <Memory />
                  ) : r.view === 'today' ? (
                    <Inbox />
                  ) : (
                    <ProjectList />
                  )}
                </Suspense>
              </div>
            </div>
          )}
        </WorkSurface>
        {c.overlay && <Modals key={c.overlay.type} />}
        <PersonalBanner />
        {c.toast && (
          <div className="toast" role="status">
            {c.toast}
          </div>
        )}
      </div>
    </DeskContext.Provider>
  )
}
