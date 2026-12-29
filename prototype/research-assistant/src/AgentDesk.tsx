import { HistoryButton, PersonalMessage, PersonalTask } from './PersonalViews'
import { taskLabel } from './researchTask'
import { Reply, Scenario } from './Assistant'
import { latestWorkbook } from './importedModel'
import { sourceLinks } from './cxmtImpact'
import { marketDoc } from './market'
import { useLayoutEffect, useRef, useState } from 'react'
import {
  IconArrowRight,
  IconDots,
  IconArrowUpRight,
  IconArrowDownRight,
  IconArrowBackUp,
  IconBell,
  IconChevronDown,
  IconChevronRight,
  IconFileDescription,
  IconFiles,
  IconHistory,
  IconPlayerPlay,
  IconLayoutSidebarRight,
  IconLayoutSidebarRightCollapse,
  IconTools,
  IconMessage,
  IconPaperclip,
  IconSparkles,
  IconX,
  IconTrendingUp,
  IconFilePlus,
  IconPencil,
  IconQuote,
  IconDatabase,
} from '@tabler/icons-react'
import { useDesk } from './useDesk'
import { Composer } from './Composer'
import { DocIcon, pageLabels } from './Navigation'
import { Spark } from './Landscape'
import { Popover } from './Popover'
import { Shortcuts } from './Dashboard'
import type { Dialogue } from './types'
import { sourceLabel, snapshotFor } from './companyModels'
import { refsFor, subjectsOf, findingAction } from './organize'
import { lenses } from './intent'
import { shift } from './insights'
import { EvidenceTable } from './EvidenceTable'
import type { Evidence, Finding } from './types'

function Attachment({ doc }: { doc: Evidence }) {
  const { seeSource } = useDesk()
  return (
    <button className="paperclip" title={doc.name} onClick={() => seeSource(doc)}>
      <DocIcon doc={doc} size={21} />
      <span>
        <strong>{doc.name}</strong>
        <small>
          {sourceLabel(doc)} · {doc.location}
        </small>
      </span>
    </button>
  )
}
function Reading({ f }: { f: Finding }) {
  const { state, seeSource } = useDesk()
  const rows = f.rows
  if (!rows.length) return null
  const docs = refsFor(state, f.used)
  const metric = rows[0].metric
  const levels =
    metric &&
    new Set(rows.map((r) => r.name)).size === rows.length &&
    rows.every((r) => r.value != null && r.metric === metric && shift(r) != null)
  if (!levels)
    return (
      <div className="answer-sources">
        {docs.map((d, i) => (
          <button
            key={d.ref}
            onClick={() => seeSource(d, rows.find((r) => r.ref === d.ref)?.excerpt)}
            title={d.name}
          >
            <small>{i + 1}</small>
            <span>{d.name}</span>
            <IconArrowUpRight size={13} />
          </button>
        ))}
      </div>
    )
  return (
    <div className="study-grid">
      <div className="metric-head">
        <span>{metric}</span>
        <span>对比值</span>
        <span>本次</span>
        <span>变化</span>
        <span />
      </div>
      {rows.map((row, i) => {
        const d = docs.find((x) => x.ref === row.ref)
        const delta = shift(row)!
        return (
          <button
            key={i}
            className="metric-line"
            aria-label={row.name + ' ' + metric + ' ' + row.value + '%，查看原文'}
            onClick={() => d && seeSource(d, row.excerpt)}
          >
            <strong>{row.name}</strong>
            <span>{row.before}%</span>
            <b>{row.value}%</b>
            <span className={delta > 0 ? 'gain' : delta < 0 ? 'fall' : ''}>
              {delta > 0 ? (
                <IconArrowUpRight size={14} />
              ) : delta < 0 ? (
                <IconArrowDownRight size={14} />
              ) : null}
              {Math.abs(delta)} <em>pp</em>
            </span>
            <IconChevronRight size={14} />
          </button>
        )
      })}
      <div className="table-base">
        <span>pp 为百分点</span>
        <span>点行查看原文</span>
      </div>
    </div>
  )
}
function Entry({ f, last }: { f: Finding; last: boolean }) {
  const {
    state,
    route,
    tool,
    open,
    go,
    openCompany,
    continueFrom,
    takeFinding,
    selectRefs,
    receive,
    show,
    notify,
    dismissDemo,
  } = useDesk()
  const p = state.projects.find((item) => item.id === f.owner)
  const files = refsFor(state, f.files)
  const unassigned = files.filter((d) => !d.entities?.length)
  const workbook = files.find((doc) => doc.imported && f.subjects.includes(doc.imported.name))
  const action = findingAction(p, f)
  const ready = f.kind === 'study' && p
  const context = f.subjects.join('、')
  const needsMore =
    f.gap &&
    (!f.rows.length || f.gap.startsWith('还缺') || files.some((d) => d.location === '对话 · 用户陈述'))
  return (
    <article className="exchange">
      {files.length > 0 && !files.every((d) => d.location === '对话 · 用户陈述') && (
        <div className="sent-files">
          {files.map((d) => (
            <Attachment doc={d} key={d.ref} />
          ))}
        </div>
      )}
      {f.question && <p className="user-ask">{f.question}</p>}
      <div className="assistant-name">
        <IconSparkles size={18} />
        投研助理
        {f.demo && <span>示例</span>}
        {f.demo && last && state.entries?.length === 1 && (
          <button className="mini-link" onClick={dismissDemo}>
            收起示例 <IconX size={13} />
          </button>
        )}
        {!last && (
          <button className="mini-link" onClick={() => continueFrom(f)}>
            <IconArrowBackUp size={14} />
            接着问
          </button>
        )}
      </div>
      {ready && (
        <div className="linked-companies">
          {f.subjects.map((name) => (
            <button key={name} title={'查看' + name + '的研究看板'} onClick={() => openCompany(name)}>
              {name}
              <IconArrowUpRight size={13} />
            </button>
          ))}
        </div>
      )}
      {f.why && (
        <p className="finding-reason">
          {f.why}
          {ready && workbook && !state.removedCompanies?.includes(workbook.imported!.name) && (
            <button
              className="replay-import"
              onClick={() => {
                if (route.view !== 'dashboard' || tool) go('dashboard')
                show('attach', { replay: workbook })
              }}
              title="在看板回放加入标的的过程，不修改原记录"
            >
              <IconPlayerPlay size={13} />
              回放导入
            </button>
          )}
        </p>
      )}
      <p className="finding-text">{f.answer}</p>
      <Reading f={f} />
      {needsMore && <p className="finding-note">{f.gap}</p>}
      {!!f.previous && !f.demo && (
        <details className="prior">
          <summary>
            <IconHistory size={14} />
            上次的判断
            <IconChevronDown size={13} />
          </summary>
          <p>{f.previous}</p>
        </details>
      )}
      <div className="exchange-actions">
        {ready && (
          <>
            <button className="write-action" onClick={() => takeFinding(f)}>
              {action !== 'open' ? <IconFilePlus size={16} /> : <IconPencil size={16} />}
              {action === 'cite' ? '补充引用' : (action === 'write' ? '写入' : '打开') + p.draft.kind}
              <IconArrowRight size={14} />
            </button>
            <Popover label="更多研究操作" className="exchange-more" trigger={<IconDots size={17} />}>
              {latestWorkbook(p) && (
                <button onClick={() => openCompany(p.name, 'valuation')}>
                  查看估值模型 <IconArrowUpRight size={14} />
                </button>
              )}
              {!!p.docs.length && (
                <button onClick={() => open(p, 'sources')}>
                  <IconFiles size={16} />
                  相关资料 <span>{p.docs.length}</span>
                </button>
              )}
              {!p.docs.length && (
                <button onClick={() => show('attach', { previousId: f.id })}>
                  <IconPaperclip size={16} />
                  补充材料
                </button>
              )}
              {last && (
                <button
                  onClick={() =>
                    show('watch', {
                      owner: p.id,
                      text: f.used.includes(marketDoc.ref!)
                        ? '收盘价'
                        : f.topic === 'share'
                          ? '市场份额'
                          : f.topic === 'margin'
                            ? '毛利率'
                            : f.topic === 'cash'
                              ? '应收账款周转天数'
                              : '',
                    })
                  }
                >
                  <IconBell size={16} />
                  跟踪
                </button>
              )}
              {last && (
                <button
                  className="amend"
                  onClick={() => {
                    continueFrom(f)
                    notify('直接告诉我想改看什么，已有内容会保留')
                  }}
                  title={context + ' · 调整关注点'}
                >
                  换个角度
                </button>
              )}
            </Popover>
          </>
        )}
        {ready && unassigned.length > 0 && (
          <button onClick={() => selectRefs(unassigned.map((d) => d.ref!))}>
            补充公司名 <IconArrowRight size={14} />
          </button>
        )}
        {f.kind === 'saved' && (
          <>
            <button className="write-action" onClick={() => go('files')}>
              <IconDatabase size={16} />
              查看资料库
            </button>
            {f.files.length > 0 && (
              <button onClick={() => selectRefs(f.files)}>
                用这些资料提问
                <IconArrowRight size={14} />
              </button>
            )}
          </>
        )}
        {f.kind === 'clarify' && !!f.files.length && (
          <button onClick={() => receive('先存着', [], f.id)}>只存资料</button>
        )}
      </div>
    </article>
  )
}

function Assistance() {
  const { active: f, state, receive, input, anchored, selected, storeOnly, inputText } = useDesk()
  if (!f || selected.length || anchored || storeOnly || inputText) return null
  const p = state.projects.find((p) => p.id === f.owner)
  const snapshot = snapshotFor(p)
  const awaiting = f.kind === 'clarify'
  const options = awaiting
    ? []
    : f.kind === 'saved'
      ? ['用刚才的资料分析一下']
      : !p?.docs.length
        ? []
        : latestWorkbook(p)
          ? ['目标价是怎么算的？', '控股公司折价是多少？']
          : snapshot
            ? [
                '估值有什么变化？',
                snapshot.name === '长鑫科技' ? '股本变化怎样影响估值？' : '看看全年研发开支',
              ]
            : f.subjects.length > 1 && f.used.some((id) => id.includes('-snapshot-'))
              ? ['比较估值变化', '看看两家收入和盈利']
              : [
                  ...(f.topic !== 'share' && f.subjects.length > 1 ? ['谁在抢市场份额？'] : []),
                  ...(f.topic !== 'margin' ? ['再看看毛利率'] : []),
                  ...(f.topic !== 'cash' ? ['比较一下回款情况'] : ['看看收入增长']),
                ]
  return (
    <div className="turn-shortcuts">
      {options.slice(0, 1).map((option) => (
        <button key={option} onClick={() => receive(option, [], f.id)}>
          {option}
        </button>
      ))}

      {awaiting && f.files.length > 0 && (
        <button onClick={() => input.current?.focus()}>告诉助理公司名</button>
      )}
    </div>
  )
}

export function ContextRail({ entry: f, hide }: { entry: Finding; hide?: () => void }) {
  const { state, go, open, seeSource, continueFrom } = useDesk()
  const target = state.projects.find((p) => p.id === f.owner)
  const docs = refsFor(state, [...new Set([...f.used, ...f.files])])
  const connected = state.projects.filter(
    (p) => p.id !== f.owner && subjectsOf(p).some((n) => f.subjects.includes(n)),
  )
  const linkedModel = connected.find((p) => p.model || snapshotFor(p))
  const recent =
    state.entries
      ?.slice()
      .reverse()
      .filter(
        (item) =>
          item.kind === 'study' && item.id !== f.id && item.subjects.some((n) => f.subjects.includes(n)),
      )
      .slice(0, 3) ?? []
  return (
    <aside className="connections" aria-label="本次整理">
      {hide && (
        <header>
          <span>本次整理</span>
          <button aria-label="收起整理栏" className="icon-btn" onClick={hide}>
            <IconLayoutSidebarRight size={18} />
          </button>
        </header>
      )}
      <div className="connection-list">
        <section>
          <h3>
            {f.kind === 'study'
              ? '正在看'
              : f.kind === 'saved'
                ? '已收好'
                : f.kind === 'answer'
                  ? '投研助理'
                  : '等待补充'}
          </h3>
          <b>{f.kind === 'study' && !docs.some((d) => d.snapshot) ? lenses[f.topic].label : f.title}</b>
          {f.subjects.length > 0 && <p>{f.subjects.join('、')}</p>}
        </section>
        {docs.length > 0 && (
          <section>
            <h3>
              {f.kind === 'saved'
                ? '已存的资料'
                : f.kind === 'clarify'
                  ? '待确认的资料'
                  : f.used.length === docs.length
                    ? '用到的资料'
                    : '本次资料'}{' '}
              <span>{docs.length}</span>
              <button onClick={() => go('files')}>
                全部资料
                <IconChevronRight size={13} />
              </button>
            </h3>
            {docs.map((d) => (
              <button
                className="side-link"
                key={d.ref}
                onClick={() => seeSource(d, f.rows.find((row) => row.ref === d.ref)?.excerpt)}
              >
                <DocIcon doc={d} size={17} />
                <span>
                  {d.name}
                  <small>
                    {f.kind === 'study' && !f.used.includes(d.ref!) ? '未引用 · ' : ''}
                    {d.location}
                  </small>
                </span>
                <IconArrowUpRight size={14} />
              </button>
            ))}
          </section>
        )}
        {target && (
          <section>
            <h3>工作稿</h3>
            <button className="side-link" onClick={() => open(target, 'draft')}>
              <IconFileDescription size={17} />
              <span>
                {target.draft.title}
                <small>
                  {target.draft.kind} ·{' '}
                  {target.releases.length ? '已有 ' + target.releases.length + ' 版定稿' : '草稿'}
                </small>
              </span>
              <IconChevronRight size={14} />
            </button>
          </section>
        )}
        {(recent.length > 0 || connected.length > 0 || f.previous) && (
          <section>
            <h3>之前的研究</h3>
            {f.previous && (
              <div className="side-previous">
                <IconQuote size={15} />
                <p>{f.previous}</p>
              </div>
            )}
            {recent.map((r) => (
              <button key={r.id} className="side-link" onClick={() => continueFrom(r)}>
                <IconMessage size={16} />
                <span>
                  {r.title}
                  <small>{r.subjects.join('、')}</small>
                </span>
                <IconArrowBackUp size={14} />
              </button>
            ))}
            {connected.slice(0, 2).map((p) => (
              <button className="side-link" key={p.id} onClick={() => open(p, 'draft')}>
                <IconFileDescription size={16} />
                <span>
                  {p.name}
                  <small>{p.draft.title}</small>
                </span>
                <IconChevronRight size={14} />
              </button>
            ))}
            {linkedModel && (
              <button className="side-model" onClick={() => open(linkedModel, 'model')}>
                <IconTrendingUp size={16} />
                测算{linkedModel.name}的估值
                <IconArrowUpRight size={14} />
              </button>
            )}
          </section>
        )}
      </div>
    </aside>
  )
}
function ContextReply({ message }: { message: Dialogue }) {
  const { state, seeSource, go, setModelLink } = useDesk()
  const link = message.modelLink
  const doc = message.ref ? refsFor(state, [message.ref])[0] : undefined
  return (
    <article className="exchange">
      {message.question && <p className="user-ask">{message.question}</p>}
      <div className="assistant-name">
        <IconSparkles size={16} />
        投研助理
      </div>
      {message.scope && <p className="finding-reason">{message.scope}</p>}
      <p className="finding-text">{message.answer}</p>
      {link && (
        <div className="model-references">
          <button
            className="text-link"
            onClick={() => {
              setModelLink({ ...link })
              go(link.book ? 'files' : 'dashboard', link.book ? 'book-review' : 'review')
            }}
          >
            查看模型 {link.version}
          </button>
          {link.evidence.map((doc, i) => (
            <button className="text-link" key={i} onClick={() => seeSource(doc)}>
              {doc.name} · {doc.location}
            </button>
          ))}
        </div>
      )}
      {doc && (
        <button className="text-link" onClick={() => seeSource(doc)}>
          <DocIcon doc={doc} />
          {doc.name}
        </button>
      )}
    </article>
  )
}

function TaskStatus() {
  const { state, tick, open } = useDesk()
  const tasks = state.projects.filter(
    (p) => p.job && (p.unread || ['running', 'waiting', 'paused'].includes(p.job.status)),
  )
  if (!tasks.length) return null
  return (
    <div className="agent-tasks" aria-label="后台任务">
      {tasks.map((p) => (
        <button key={p.id} className="agent-task" onClick={() => open(p, 'job')} title={p.job!.title}>
          <span>{p.name} · 模拟任务</span>
          <strong>{taskLabel(p, tick)}</strong>
          <IconChevronRight size={14} />
        </button>
      ))}
    </div>
  )
}

export function AgentDesk() {
  const {
    messages: entries,
    state,
    personal,
    messageJump,
    pageLabel,
    focus,
    listen,
    active,
    anchored,
    show,
    route,
    tool,
    hideAgent,
    input,
    positions,
    selected,
    company,
    p,
  } = useDesk()
  const [tools, toggleTools] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const last = entries.at(-1)
  const context =
    state.personal && route.view === 'dashboard' && !focus.source
      ? state.projects.find((proj) => proj.id === state.discussing)?.name + ' · 综合看板'
      : pageLabel || pageLabels[route.view]
  const positionKey = 'assistant'
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (anchored) {
      const index = entries.findIndex((e) => e.id === anchored)
      el.scrollTop = el.querySelectorAll<HTMLElement>('.exchange')[index]?.offsetTop ?? 0
    } else {
      const saved = positions.current.get(positionKey)
      el.scrollTop =
        saved && saved.turn === last?.at
          ? saved.top
          : (el.querySelector<HTMLElement>('.exchange:last-child')?.offsetTop ?? 0)
    }
  }, [last?.id, anchored, positionKey, positions])
  useLayoutEffect(() => {
    if (!messageJump || !ref.current) return
    const target = [...ref.current.querySelectorAll<HTMLElement>('[data-message]')].find(
      (el) => el.dataset.message === messageJump.id,
    )
    if (target) {
      target.scrollIntoView({ block: 'start' })
      target.dataset.recalled = 'true'
      const id = window.setTimeout(() => delete target.dataset.recalled, 1700)
      return () => {
        window.clearTimeout(id)
        delete target.dataset.recalled
      }
    }
  }, [messageJump])
  useLayoutEffect(() => toggleTools(false), [last?.id, positionKey])
  useLayoutEffect(() => {
    const el = ref.current
    const log = el?.querySelector('.exchange-wrap')
    if (!state.personal || !el || !log) return
    const nearEnd = () => el.scrollHeight - el.clientHeight - el.scrollTop < 56
    let follow = nearEnd()
    const onScroll = () => {
      follow = nearEnd()
    }
    const resize = new ResizeObserver(() => {
      if (follow) el.scrollTop = el.scrollHeight
    })
    el.addEventListener('scroll', onScroll)
    resize.observe(log)
    return () => {
      el.removeEventListener('scroll', onScroll)
      resize.disconnect()
    }
  }, [state.personal, last?.id])
  const empty = !entries.length
  return (
    <section className="assistant-pane agentdesk">
      <header className="agent-head">
        <b>
          <Spark />
          投研助理
        </b>
        <div className="spacer" />
        {route.view === 'project' && (
          <button className="audio-switch" onClick={() => listen()}>
            {route.listen ? '停止朗读' : '听简报'}
          </button>
        )}
        <HistoryButton />
        <button
          className="icon-btn"
          title="研究工具"
          aria-label="研究工具"
          aria-expanded={tools}
          onClick={() => toggleTools(!tools)}
        >
          <IconTools />
        </button>
        {active && (
          <button
            className="icon-btn"
            aria-label="查看本次整理"
            title="本次整理"
            onClick={() => show('connections')}
          >
            <IconLayoutSidebarRight size={18} />
          </button>
        )}
        <button className="icon-btn" aria-label="收起助理" title="收起助理  Esc" onClick={hideAgent}>
          <IconLayoutSidebarRightCollapse />
        </button>
      </header>
      <TaskStatus />
      {personal.work.map((j) => (
        <PersonalTask key={j.id} job={j} />
      ))}
      {tools && <Shortcuts onPick={() => toggleTools(false)} />}
      <div
        className="entry-scroll"
        ref={ref}
        onScroll={(e) =>
          positions.current.set(positionKey, { top: e.currentTarget.scrollTop, turn: last?.at })
        }
      >
        {empty ? (
          <div className="side-start">
            <h2>
              {selected.length
                ? '想核对什么？'
                : company
                  ? '一起看看' + company.name
                  : '有什么需要我一起看？'}
            </h2>
            <p>
              {selected.length
                ? '直接发送，我会先整理所选资料。'
                : company
                  ? '我会结合这家公司的已有资料和研究记录。'
                  : '可以直接提问，也可以拖入财报、模型或访谈纪要。'}
            </p>
            <p className="starter-example">
              {tool
                ? '选中单元格后提问，或问“这次估值调整的依据是什么？”'
                : selected.length > 1
                  ? '试试说“对比我选中的资料”。'
                  : focus.source
                    ? '可以选中原文，然后问“这段的依据是什么？”'
                    : focus.draft
                      ? '选中稿件中的一句话，告诉我“精简这句话”，也可以说“撤销刚才的修改”。'
                      : company
                        ? '试试说“打开工作稿”，或“在资料库搜索' + company.name + '”。'
                        : '试试说“打开长鑫科技的投资框架”，或“对比三季报实际值和预测”。'}
            </p>
          </div>
        ) : (
          <div className="exchange-wrap" role="log" aria-label="助理对话">
            {entries.map((item, i) =>
              'dialogue' in item ? (
                item.dialogue.owner &&
                state.projects.some((p) => p.personal && p.id === item.dialogue.owner) ? (
                  <PersonalMessage key={item.id} m={item.dialogue} />
                ) : (
                  <ContextReply key={item.id} message={item.dialogue} />
                )
              ) : 'finding' in item ? (
                <Entry key={item.id} f={item.finding} last={i === entries.length - 1} />
              ) : (
                <Reply key={item.id} project={item.project} turn={item.turn} />
              ),
            )}
          </div>
        )}
        {route.view === 'project' && route.panel === 'model' && p.model && <Scenario />}
      </div>
      <div
        className="agent-compose"
        onFocus={() => {
          if (input.current === document.activeElement) toggleTools(false)
        }}
      >
        {last && 'finding' in last && !focus.reading && !focus.cursor && !focus.source && <Assistance />}
        <div className="agent-context" title={context}>
          <span>
            {context}
            {selected.length > 0 && ' · 已选 ' + selected.length + ' 份资料'}
          </span>
          {(focus.reading || focus.cursor) && (
            <button aria-label="取消当前选区" onClick={focus.clearSelection}>
              <IconX size={13} />
            </button>
          )}
        </div>
        <Composer />
      </div>
    </section>
  )
}
export function SourceDialog() {
  const { state, reference, selectRefs, continueFrom, show } = useDesk()
  const doc = reference?.doc
  const quoteOwner =
    doc?.ref === marketDoc.ref &&
    state.projects.find(
      (p) => p.docs.some((d) => d.ref === marketDoc.ref) && p.name === marketDoc.entities?.[0],
    )
  const related =
    state.entries
      ?.filter((f) => f.used.includes(doc!.ref!))
      .slice(-4)
      .reverse() ?? []
  const quote = reference?.quote?.replace(/^…|…$/g, '')
  const at = doc && quote ? doc.text.indexOf(quote) : -1
  const mark = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    mark.current?.scrollIntoView({ block: 'center' })
  }, [])
  if (!doc) return <p>未能定位到这份材料。</p>
  return (
    <div className="reference-content">
      <h3>
        <DocIcon doc={doc} />
        {doc.name}
      </h3>
      <small>
        {sourceLabel(doc)} · {doc.location}
      </small>
      <div className="raw-source">
        <p>
          {at < 0 || !quote ? (
            doc.text
          ) : (
            <>
              {doc.text.slice(0, at)}
              <mark ref={mark}>{quote}</mark>
              {doc.text.slice(at + quote.length)}
            </>
          )}
        </p>
        <EvidenceTable doc={doc} />
      </div>
      <p className="small">{doc.takeaway}</p>
      {doc.ref && sourceLinks[doc.ref] && (
        <a className="impact-link" href={sourceLinks[doc.ref]} target="_blank" rel="noopener noreferrer">
          查看公告原文 <IconArrowUpRight size={14} />
        </a>
      )}
      {related.length > 0 && <h4>这份资料用在了哪里</h4>}
      {related.map((item) => (
        <button className="side-link" key={item.id} onClick={() => continueFrom(item)}>
          <IconMessage size={15} />
          <span>{item.title}</span>
          <IconArrowBackUp size={15} />
        </button>
      ))}
      <div className="form-actions">
        {quoteOwner && (
          <button className="outline" onClick={() => show('watch', { owner: quoteOwner.id, text: '收盘价' })}>
            <IconBell size={16} />
            跟踪收盘价
          </button>
        )}
        <button className="primary" onClick={() => selectRefs([doc.ref!])}>
          <IconMessage size={16} />
          就这份资料提问
        </button>
      </div>
    </div>
  )
}
