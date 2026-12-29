import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconBell,
  IconChartLine,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconDots,
  IconDownload,
  IconFileDescription,
  IconFiles,
  IconMessages,
  IconHistory,
  IconLayersSubtract,
  IconListDetails,
  IconMenu2,
  IconNotes,
  IconPin,
  IconPinnedOff,
  IconPlus,
  IconSparkles,
  IconProgress,
} from '@tabler/icons-react'
import { useDesk } from './useDesk'
import type { Panel } from './types'
import { currentRelease, undo, redo } from './core'
import { pinProject, visibleProjects, isPreparing } from './workspace'
import { Popover } from './Popover'
import { AgentButton, NotificationButton } from './Navigation'
import { Sources, ModelPane, Overview, Notes, JobPane, Following } from './Panels'
import { DraftPane, Versions } from './Manuscript'

const tabs = [
  { tab: 'draft', label: '工作稿', icon: IconFileDescription },
  { tab: 'sources', label: '资料', icon: IconFiles },
  { tab: 'model', label: '测算', icon: IconChartLine },
  { tab: 'follow', label: '跟踪', icon: IconBell },
  { tab: 'notes', label: '备注', icon: IconNotes },
] as const

function ProjectToolbar({ preparing }: { preparing: boolean }) {
  const {
    p,
    open,
    toggleNav,
    state,
    go,
    save,
    notify,
    show,
    panel,
    route: r,
    setHighlight,
    storageFailed,
  } = useDesk()
  const released = currentRelease(p)
  const pinLabel = p.pinned ? '取消置顶' : '置顶研究'
  const pinAction = () => {
    save(pinProject(p))
    notify(p.pinned ? '已取消置顶' : p.name + '已置顶')
  }
  return (
    <header className="project-toolbar">
      <button className="icon-btn on-small" onClick={toggleNav} title="展开导航" aria-label="展开导航">
        <IconMenu2 />
      </button>
      <Popover
        label="切换研究"
        className="switcher"
        trigger={
          <>
            <IconMessages size={17} />
            <strong>{p.name}</strong>
            <IconChevronDown size={14} />
          </>
        }
      >
        {visibleProjects(state).map((project) => (
          <button
            key={project.id}
            className={p.id === project.id ? 'selected' : ''}
            onClick={() => open(project)}
          >
            <IconMessages />
            <span>{project.name}</span>
            {p.id === project.id && <IconCheck />}
          </button>
        ))}
        <button onClick={() => go('dashboard')}>
          <IconSparkles />
          回到综合看板
        </button>
      </Popover>
      <button
        className="icon-btn pin-project"
        aria-label={pinLabel}
        title={pinLabel}
        onClick={pinAction}
        aria-pressed={!!p.pinned}
      >
        <IconPin size={16} />
      </button>
      {!storageFailed && (
        <span className="auto-save">
          <IconCheck size={13} />
          已保存到本机
        </span>
      )}
      <div className="spacer" />
      {r.panel === 'draft' && !preparing && (
        <div className="undo-tools">
          <button
            className="icon-btn"
            title="撤销 · ⌘ Z / Ctrl Z"
            aria-label="撤销"
            disabled={!p.past.length}
            onClick={() => {
              setHighlight('')
              save(undo(p))
              notify('已撤销')
            }}
          >
            <IconArrowBackUp />
          </button>
          <button
            className="icon-btn"
            title="重做 · ⌘ ⇧ Z / Ctrl Shift Z"
            aria-label="重做"
            disabled={!p.future.length}
            onClick={() => {
              setHighlight('')
              save(redo(p))
              notify('已重做')
            }}
          >
            <IconArrowForwardUp />
          </button>
        </div>
      )}
      {!preparing && r.panel !== 'versions' && (
        <>
          <button
            className="tool-export"
            aria-label="导出"
            title="导出"
            onClick={() => show('export', r.panel === 'model' && p.model ? { text: 'model' } : undefined)}
          >
            <IconDownload size={16} />
            <span>导出</span>
          </button>
          {r.panel === 'draft' &&
            (released ? (
              <button className="primary" onClick={() => panel('follow')}>
                <IconBell />
                继续跟踪
              </button>
            ) : (
              <button className="primary" onClick={() => show('confirm', { text: 'release' })}>
                <IconCheck />
                定稿
              </button>
            ))}
        </>
      )}
      <Popover className="opts" label="研究操作" trigger={<IconDots size={18} />}>
        <button onClick={() => panel('analysis')}>
          <IconLayersSubtract />
          研究概览
        </button>
        <button onClick={pinAction}>
          {p.pinned ? <IconPinnedOff /> : <IconPin />}
          {pinLabel}
        </button>
        <button onClick={() => show('attach')}>
          <IconPlus />
          补充资料
        </button>
        <button onClick={() => panel('notes')}>
          <IconNotes />
          个人备注
        </button>
        <button onClick={() => panel('versions')}>
          <IconHistory />
          定稿记录
        </button>
        {p.job && (
          <button onClick={() => panel('job')}>
            <IconListDetails />
            研究进度
          </button>
        )}
      </Popover>
      <NotificationButton />
      <AgentButton />
    </header>
  )
}
function TabContent({ tab }: { tab: Panel }) {
  switch (tab) {
    case 'sources':
      return <Sources />
    case 'model':
      return <ModelPane />
    case 'draft':
      return <DraftPane />
    case 'versions':
      return <Versions />
    case 'notes':
      return <Notes />
    case 'job':
      return <JobPane />
    case 'follow':
      return <Following />
    default:
      return <Overview />
  }
}
function Paper() {
  const { p, route: r, panel } = useDesk()
  const preparing = isPreparing(p)
  const tab = preparing && r.panel === 'draft' ? 'job' : r.panel
  return (
    <section className="paper" aria-label="工作区">
      <ProjectToolbar preparing={preparing} />
      <div className="paper-head" aria-label="研究视图">
        {p.job && (
          <button onClick={() => panel('job')} aria-pressed={tab === 'job'}>
            {p.job.status === 'running' ? (
              <IconProgress size={15} className="spin" />
            ) : (
              <IconListDetails size={15} />
            )}
            进度
          </button>
        )}
        {tabs.map(({ tab: t, label, icon: Icon }) => {
          if (preparing && t === 'draft') return null
          return (
            <button key={t} aria-pressed={tab === t} onClick={() => panel(t)}>
              <Icon size={16} />
              {label}
              {t === 'sources' && <small>{p.docs.length}</small>}
            </button>
          )
        })}
        {(tab === 'analysis' || tab === 'versions') && (
          <span>
            <IconChevronRight size={13} />
            {tab === 'versions' ? '定稿记录' : '研究概览'}
          </span>
        )}
      </div>
      <div className="paper-view" key={tab}>
        <TabContent tab={tab} />
      </div>
    </section>
  )
}

export function Studio() {
  return (
    <main className="desk">
      <Paper />
    </main>
  )
}
