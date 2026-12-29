import { originalsFor } from './viewer/originals'
import { useEffect, useRef } from 'react'
import {
  IconLayoutDashboard,
  IconReportAnalytics,
  IconSearch,
  IconPlus,
  IconFiles,
  IconChevronRight,
  IconBell,
  IconBuildingSkyscraper,
  IconHelpCircle,
  IconRestore,
  IconLayoutSidebar,
  IconAdjustmentsHorizontal,
  IconFileTypePdf,
  IconFileSpreadsheet,
  IconFileText,
  IconFileMusic,
  IconFileDescription,
  IconUser,
  IconX,
  IconNotes,
} from '@tabler/icons-react'
import { useDesk, pageLabels } from './useDesk'
import { Brand, Spark } from './Landscape'
import { CompanyIcon } from './CompanyIcon'
import type { Evidence } from './types'

export function DocIcon({ doc, size = 17 }: { doc: Evidence; size?: number }) {
  const type = (originalsFor(doc)[0]?.name ?? doc.filename)?.split('.').at(-1)?.toLowerCase()
  const kind = type === 'pdf' ? 'report' : type === 'xlsx' || type === 'csv' ? 'sheet' : doc.type
  const Icon =
    kind === 'local'
      ? IconFileText
      : kind === 'report'
        ? doc.name.includes('记录')
          ? IconNotes
          : IconFileTypePdf
        : kind === 'sheet'
          ? IconFileSpreadsheet
          : kind === 'call'
            ? IconFileMusic
            : IconFileDescription
  return <Icon size={size} className={'doc-icon icon-' + (doc.name.includes('记录') ? 'note' : kind)} />
}
export { pageLabels } from './useDesk'
export function NotificationButton() {
  const { go, attentionCount } = useDesk()
  return (
    <button
      className="icon-btn news-bell"
      title="通知中心"
      aria-label={'通知中心，' + attentionCount + ' 条需要关注'}
      onClick={() => go('today')}
    >
      <IconBell />
      {!!attentionCount && <i />}
    </button>
  )
}

export function AgentButton() {
  const { panelOpen, revealAgent } = useDesk()
  if (panelOpen) return null
  return (
    <button
      className="agent-launch"
      title="展开投研助理  /"
      aria-label="展开投研助理"
      aria-keyshortcuts="/"
      onClick={revealAgent}
    >
      <Spark />
      <span>
        <span className="agent-prefix">投研</span>助理
      </span>
    </button>
  )
}

function NavigationItems({ drawer = false }: { drawer?: boolean }) {
  const {
    state,
    route,
    p,
    show,
    go,
    open,
    inspect,
    inspector,
    toggleNav,
    setDrawer,
    reset,
    resetting,
    recentFirms,
    openCompany,
  } = useDesk()
  const current = route.view === 'project'
  const links = [
    { view: 'dashboard', icon: IconLayoutDashboard },
    { view: 'companies', icon: IconBuildingSkyscraper },
    { view: 'files', icon: IconFiles },
    { view: 'library', icon: IconReportAnalytics },
  ] as const
  return (
    <nav className={'navigator' + (drawer ? ' full-nav' : '')} aria-label="工作区导航">
      <div className="nav-brand">
        <button
          className="logo"
          title="回到综合看板"
          aria-label="Workbench 综合看板"
          onClick={() => go('dashboard')}
        >
          <Brand />
          <b>PE Workbench</b>
        </button>
        <button
          className="icon-btn fold"
          onClick={drawer ? () => setDrawer(false) : toggleNav}
          title={drawer ? '关闭导航' : '切换导航宽度'}
          aria-label={drawer ? '关闭导航' : '切换导航宽度'}
        >
          {drawer ? <IconX /> : <IconLayoutSidebar />}
        </button>
      </div>
      <div className="nav-tools">
        <button
          className="nav-search"
          aria-label="搜索"
          title="搜索公司、资料和研究记录 ⌘ K"
          onClick={() => show('search')}
        >
          <IconSearch size={17} />
          <span>搜索</span>
          <span className="shortcut">⌘ K</span>
        </button>
      </div>
      <div className="nav-links">
        {links.map(({ view, icon: Icon }) => (
          <button
            key={view}
            title={pageLabels[view]}
            aria-label={pageLabels[view]}
            aria-current={
              route.view === view ||
              (view === 'companies' && route.view === 'company') ||
              (view === 'dashboard' && route.view === 'assistant')
                ? 'page'
                : undefined
            }
            onClick={() => go(view)}
          >
            <Icon size={18} />
            <span>{pageLabels[view]}</span>
          </button>
        ))}
      </div>
      <div className="nav-scroll">
        <div className="nav-section nav-firms">
          <div className="nav-heading">
            <button onClick={() => go('companies')} title="全部研究标的">
              最近研究 <IconChevronRight size={14} />
            </button>
          </div>
          {recentFirms.slice(0, 5).map((firm) => (
            <button
              key={firm.name}
              className="jump"
              title={firm.name}
              aria-label={'公司看板 ' + firm.name}
              aria-current={
                route.company === firm.name || (current && p.name === firm.name) ? 'page' : undefined
              }
              onClick={() => openCompany(firm.name)}
            >
              <CompanyIcon name={firm.name} small />
              <span>{firm.name}</span>
            </button>
          ))}
          {recentFirms.length > 5 && (
            <button className="jump all-firms" onClick={() => go('companies')}>
              <span>查看全部 {recentFirms.length} 家</span>
              <IconChevronRight size={14} />
            </button>
          )}
        </div>
        {current && (
          <div className="nav-section nav-files">
            <div className="nav-heading">
              <button onClick={() => open(p, 'sources')}>
                相关资料 <em>{p.docs.length}</em>
              </button>
              <button title="添加相关资料" aria-label="添加相关资料" onClick={() => show('attach')}>
                <IconPlus size={15} />
              </button>
            </div>
            {p.docs.map((d, i) => (
              <button
                key={i}
                className="jump"
                aria-label={'查看 ' + d.name + ' ' + d.location}
                aria-current={i === inspector ? 'true' : undefined}
                title={d.name + ' · ' + d.location}
                onClick={() => inspect(i)}
              >
                <DocIcon doc={d} />
                <span>
                  {d.name}
                  {p.docs.some((other, j) => j !== i && d.name === other.name) ? ' · ' + d.location : ''}
                </span>
              </button>
            ))}
            {!p.docs.length && (
              <button className="jump" onClick={() => show('attach')}>
                <IconPlus size={16} />
                补充第一份资料
              </button>
            )}
          </div>
        )}
      </div>
      <div className="nav-me">
        <button
          onClick={() => go('memory')}
          aria-current={route.view === 'memory' ? 'page' : undefined}
          className="account"
          aria-label="偏好与记忆"
          title="偏好与记忆"
        >
          <i>{state.settings.name.trim().slice(0, 1) || <IconUser size={16} />}</i>
          <span>
            {state.settings.name.trim() || '个人工作区'}
            <small>本地演示</small>
          </span>
          <IconAdjustmentsHorizontal size={17} />
        </button>
        {state.personal && (
          <button
            type="button"
            className="icon-btn demo-reset"
            aria-label="一键重置演示"
            title="一键重置演示，清除本轮记录并回到长鑫开场"
            disabled={resetting}
            onClick={reset}
          >
            <IconRestore size={16} />
          </button>
        )}
        <button
          aria-label="原型说明"
          title="原型说明和重置"
          className="help-btn"
          onClick={() => show('help')}
        >
          <IconHelpCircle size={16} />
        </button>
      </div>
    </nav>
  )
}
function Drawer() {
  const ref = useRef<HTMLDialogElement>(null)
  const { setDrawer } = useDesk()
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className="nav-drawer"
      aria-label="导航"
      ref={ref}
      onCancel={() => setDrawer(false)}
      onClick={(e) => {
        if (e.target === ref.current) setDrawer(false)
      }}
    >
      <NavigationItems drawer />
    </dialog>
  )
}
export function Navigation() {
  const { drawer, compact, panelOpen } = useDesk()
  return (
    <>
      <div className="nav-host" inert={compact && panelOpen}>
        <NavigationItems />
      </div>
      {drawer && <Drawer />}
    </>
  )
}
