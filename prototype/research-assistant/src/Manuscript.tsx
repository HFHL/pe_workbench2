import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'
import {
  IconArrowRight,
  IconArrowUpRight,
  IconCheck,
  IconChevronDown,
  IconHistory,
  IconArrowLeft,
  IconX,
  IconPlus,
  IconClock,
  IconPencil,
  IconChartLine,
  IconTable,
  IconFileDescription,
  IconFileCheck,
  IconInfoCircle,
  IconFiles,
  IconArrowUp,
  IconArrowDown,
  IconDownload,
} from '@tabler/icons-react'
import {
  currentRelease,
  dateLabel,
  memoSections,
  restore,
  revise,
  memoText,
  numberLabel,
  referenceRows,
} from './domain'
import { actuals, estimates, periods } from './examples'
import { useDesk } from './useDesk'
import { Pane } from './Panels'
import { Popover } from './Popover'
import { DocIcon } from './Navigation'
import { changeInline, checkQuestion, questions, setQuestion } from './workspace'
import type { Draft } from './types'
const Trend = lazy(() => import('./Trend'))

import { fieldLabels as labels, type TextField } from './workFocus'
function Field({ name }: { name: TextField }) {
  const { p, save, focus, highlight } = useDesk()
  const el = useRef<HTMLTextAreaElement>(null)
  const last = useRef<Draft | undefined>(undefined)
  const [empty, setEmpty] = useState(false)
  function remember(x: HTMLTextAreaElement) {
    focus.setReading(undefined)
    focus.setCursor({ field: name, start: x.selectionStart, end: x.selectionEnd, value: x.value })
  }
  const removable = !['title', 'body', 'analysis', 'challenge'].includes(name)
  const value = p.draft[name] ?? ''
  useLayoutEffect(() => {
    const field = el.current!
    const size = () => {
      field.style.height = '0px'
      field.style.height = field.scrollHeight + 'px'
    }
    size()
    let width = field.clientWidth
    const ro = new ResizeObserver(() => {
      if (field.clientWidth !== width) {
        width = field.clientWidth
        size()
      }
    })
    if (field.parentElement) ro.observe(field.parentElement)
    return () => ro.disconnect()
  }, [value, empty])
  function change(text: string) {
    if (!text.trim()) {
      setEmpty(true)
      return
    }
    setEmpty(false)
    const next = changeInline(p, { [name]: text }, last.current)
    last.current = next.draft
    save(next)
  }
  return (
    <div
      className={
        'edit-field field-' + name + (name === 'title' && highlight === 'title' ? ' part-flash' : '')
      }
    >
      <textarea
        ref={el}
        rows={1}
        maxLength={name === 'title' ? 100 : 8500}
        aria-label={labels[name]}
        title="直接点击编辑"
        placeholder={labels[name]}
        spellCheck={false}
        value={empty ? '' : value}
        onChange={(e) => {
          change(e.currentTarget.value)
          remember(e.currentTarget)
        }}
        onFocus={(e) => remember(e.currentTarget)}
        onSelect={(e) => remember(e.currentTarget)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Escape' || (name === 'title' && e.key === 'Enter')) {
            e.preventDefault()
            e.currentTarget.blur()
          }
        }}
        onBlur={(e) => {
          remember(e.currentTarget)
          if (empty && removable) save(changeInline(p, { [name]: '' }, last.current))
          last.current = undefined
          setEmpty(false)
        }}
      />
    </div>
  )
}

function DataGrid() {
  const { inspect, panel } = useDesk()
  const [lines, switchView] = useState(false)
  const deltas = actuals.map((n, i) => numberLabel(n - estimates[i]))
  return (
    <section className="data-section">
      <div className="block-head">
        <h3>季度毛利率</h3>
        <div className="spacer" />
        <div className="view-toggle">
          <button
            title="显示表格"
            aria-label="显示表格"
            aria-pressed={!lines}
            onClick={() => switchView(false)}
          >
            <IconTable size={15} />
          </button>
          <button
            title="查看趋势"
            aria-label="查看趋势"
            aria-pressed={lines}
            onClick={() => switchView(true)}
          >
            <IconChartLine size={16} />
          </button>
        </div>
        <button className="mini-link" onClick={() => panel('model')}>
          测算影响
          <IconArrowUpRight size={14} />
        </button>
      </div>
      {lines ? (
        <Suspense fallback={<div className="plot" />}>
          <Trend open={inspect} />
        </Suspense>
      ) : (
        <div className="quarter-table">
          <table aria-label="季度毛利率对照">
            <thead>
              <tr>
                <th>指标</th>
                {periods.map((period, i) => (
                  <th key={i}>{period}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[actuals, estimates, deltas].map((list, r) => {
                const label = ['实际', '模型预期', '偏差 (pp)'][r]
                return (
                  <tr key={r}>
                    <th>{label}</th>
                    {list.map((v, i) => {
                      const text = r === 2 ? (v === '0' ? '—' : v) : Number(v).toFixed(1) + '%'
                      const target = r === 2 ? '打开估值测算' : r === 0 ? '查看三季报' : '查看估值模型'
                      return (
                        <td key={i} className={i === 4 ? 'key-col' : ''}>
                          <button
                            title={target}
                            aria-label={periods[i] + ' ' + label + ' ' + text + '，' + target}
                            onClick={() => (r === 2 ? panel('model') : inspect(r, i))}
                          >
                            {text}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
function Questions() {
  const { p, save, focus } = useDesk()
  const list = questions(p.draft)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(-1)
  const [text, setText] = useState('')
  // One visible input edits one line of the manuscript's questions field.
  // Translate native offsets back into that field before focus moves to chat.
  function remember(i: number, el: HTMLInputElement, commit = false) {
    focus.setReading(undefined)
    const next = el.value.trim() ? setQuestion(p, i, el.value) : p
    const value = next.draft.questions
    const offset = value
      .split('\n')
      .slice(0, i)
      .reduce((n, line) => n + line.length + 1, 0)
    const range = (position: number | null) =>
      offset +
      Math.min(
        el.value.trim().length,
        Math.max(0, (position ?? 0) - (el.value.length - el.value.trimStart().length)),
      )
    focus.setCursor(
      !el.value.trim()
        ? undefined
        : { field: 'questions', value, start: range(el.selectionStart), end: range(el.selectionEnd) },
    )
    if (commit) {
      if (next !== p) save(next)
      setEditing(-1)
      setAdding(false)
    }
  }
  function start() {
    setAdding(true)
    setEditing(list.length)
    setText('')
  }
  const items = adding ? [...list, ''] : list
  return (
    <div className="question-list">
      <div className="block-head">
        <h3>{p.draft.kind === '晨会稿' ? '晨会追问' : '待核实问题'}</h3>
        {!!list.length && (
          <span className="q-counter">
            {p.draft.checked?.length ?? 0}/{list.length}
          </span>
        )}
        <div className="spacer" />
        <button
          className="mini-link"
          title={p.draft.first ? '将追问移到结尾' : '把追问放在前面'}
          aria-label={p.draft.first ? '将追问移到结尾' : '把追问放在前面'}
          onClick={() => save(revise(p, { first: !p.draft.first }))}
        >
          {p.draft.first ? <IconArrowDown size={15} /> : <IconArrowUp size={15} />}
          {p.draft.first ? '移至结尾' : '移至开头'}
        </button>
      </div>
      {items.map((q, i) => {
        const done = p.draft.checked?.includes(i) ?? false
        return (
          <div className={'q-item' + (done ? ' verified' : '')} key={i}>
            <button
              role="checkbox"
              aria-checked={done}
              aria-label={(done ? '重新打开' : '标记已核实') + '第 ' + (i + 1) + ' 条追问'}
              disabled={!q}
              className="tick"
              onClick={() => save(checkQuestion(p, i))}
            >
              {done && <IconCheck size={12} />}
            </button>
            {editing === i ? (
              <input
                autoFocus
                value={text}
                onFocus={(e) => remember(i, e.currentTarget)}
                onSelect={(e) => remember(i, e.currentTarget)}
                onChange={(e) => {
                  setText(e.currentTarget.value)
                  remember(i, e.currentTarget)
                }}
                placeholder="输入问题，回车保存"
                aria-label={'编辑追问 ' + (i + 1)}
                maxLength={420}
                onBlur={(e) => remember(i, e.currentTarget, true)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    e.currentTarget.blur()
                  } else if (e.key === 'Escape') {
                    e.preventDefault()
                    focus.clearSelection()
                    setAdding(false)
                    setEditing(-1)
                  }
                }}
              />
            ) : (
              <button
                className="q-text"
                onClick={() => {
                  setText(q)
                  setEditing(i)
                }}
                title="点击编辑问题"
              >
                {q}
              </button>
            )}
            {q && (
              <button
                className="q-remove icon-btn"
                aria-label={'移除追问 ' + (i + 1)}
                onClick={() => save(setQuestion(p, i, ''))}
              >
                <IconX size={14} />
              </button>
            )}
          </div>
        )
      })}
      {!adding && (
        <button className="add-line" onClick={start}>
          <IconPlus size={15} />
          添加追问
        </button>
      )}
    </div>
  )
}
function DocumentParts({ name }: { name: Exclude<TextField, 'title'> }) {
  const { p, panel, save } = useDesk()
  const removable = name !== 'body' && name !== 'analysis' && name !== 'challenge'
  return (
    <>
      <div className="block-head">
        <h3>{labels[name]}</h3>
        <div className="spacer" />
        {name === 'scenario' && (
          <button className="mini-link" onClick={() => panel('model')}>
            调整测算
            <IconArrowUpRight size={14} />
          </button>
        )}
        {removable && (
          <button
            className="mini-link"
            title={'移除' + labels[name]}
            aria-label={'移除' + labels[name]}
            onClick={() => save(revise(p, { [name]: '' }))}
          >
            <IconX size={15} />
          </button>
        )}
      </div>
      <Field name={name} />
    </>
  )
}
export function DraftPane() {
  const { p, panel, save, highlight, inspect, storageFailed, positions } = useDesk()
  const positionKey = p.id + '/draft'
  const d = p.draft,
    released = currentRelease(p)
  const scroll = useRef<HTMLDivElement>(null)
  const area = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = positions.current.get(positionKey)?.top ?? 0
  }, [positions, positionKey])
  const badge = released ? '已定稿 · V' + p.releases.length : '草稿'
  const fields: Exclude<TextField, 'title'>[] = ['body']
  if (d.kind === '研究报告') fields.push('analysis', 'challenge')
  if (d.risk) fields.push('risk')
  for (const k of ['comparison', 'quote', 'scenario', 'observation'] as const) if (d[k]) fields.push(k)
  const ordered: (Exclude<TextField, 'title'> | 'questions')[] = [...fields]
  if (d.first) ordered.unshift('questions')
  else ordered.push('questions')
  const previous = p.past.at(-1)
  const field =
    highlight === 'draft'
      ? ordered.find((k) => previous?.[k] !== d[k] || (k === 'questions' && previous?.first !== d.first))
      : highlight
  useLayoutEffect(() => {
    if (!highlight || !area.current || !scroll.current) return
    const box = scroll.current.getBoundingClientRect(),
      bounds = area.current.getBoundingClientRect()
    if (bounds.bottom > box.bottom - 10 || bounds.top < box.top)
      scroll.current.scrollTop += bounds.top - box.top - 32
  }, [highlight, field])
  return (
    <>
      <div
        className="paper-scroll manuscript"
        ref={scroll}
        onScroll={(e) => positions.current.set(positionKey, { top: e.currentTarget.scrollTop })}
      >
        <article className="active-draft">
          <div className="doc-meta">
            <Popover
              label="切换稿件类型"
              className="kind-menu"
              trigger={
                <>
                  <IconFileDescription size={15} />
                  {d.kind}
                  <IconChevronDown size={13} />
                </>
              }
            >
              {(['晨会稿', '研究报告'] as const).map((kind) => (
                <button key={kind} aria-pressed={d.kind === kind} onClick={() => save(revise(p, { kind }))}>
                  {kind}
                  {d.kind === kind && <IconCheck size={14} />}
                </button>
              ))}
            </Popover>
            <button className="doc-status" onClick={() => panel('versions')}>
              {released ? <IconFileCheck size={14} /> : <IconPencil size={13} />}
              {badge}
            </button>
            {p.id === 'cheng' && d.kind === '晨会稿' && (
              <span>
                <IconClock size={14} />
                明早 09:00
              </span>
            )}
          </div>
          <Field name="title" />
          {ordered.map((name) => (
            <section
              className={'doc-part part-' + name + (name === field ? ' part-flash' : '')}
              ref={name === field ? area : undefined}
              key={name}
            >
              {name === 'questions' ? <Questions /> : <DocumentParts name={name} />}
              {name === 'body' && p.id === 'cheng' && <DataGrid />}
            </section>
          ))}
          {!!d.sources.length && (
            <section className="doc-part doc-cites">
              <div className="block-head">
                <h3>引用资料</h3>
                <span className="q-counter">{d.sources.length}</span>
                <div className="spacer" />
                <button className="mini-link" onClick={() => panel('sources')}>
                  管理资料
                  <IconArrowUpRight size={14} />
                </button>
              </div>
              <div className="cited">
                {referenceRows(p).map(({ source: i, quarter, location }) => (
                  <button key={i + '-' + quarter} onClick={() => inspect(i, quarter)} title={p.docs[i].name}>
                    <DocIcon doc={p.docs[i]} />
                    <span>{p.docs[i].name.replace(p.name, '') || p.docs[i].name}</span>
                    <small>{location}</small>
                    <IconArrowUpRight size={13} />
                  </button>
                ))}
              </div>
            </section>
          )}
          {released && (
            <button className="tip-action" onClick={() => panel('follow')}>
              跟踪还没有结论的问题
              <IconArrowRight size={15} />
            </button>
          )}
        </article>
      </div>
      <footer className="doc-foot">
        <span>
          <IconInfoCircle size={14} />
          {storageFailed ? '暂存失败，请先导出' : '点击正文直接编辑'}
        </span>
        <span>{memoText(p).split('\n\n资料来源')[0].replace(/\s/g, '').length} 字</span>
        <div className="spacer" />
        <button onClick={() => panel('sources')}>
          <IconFiles size={14} />
          {p.docs.length} 份资料
        </button>
        <button onClick={() => panel('versions')}>
          <IconHistory size={14} />
          版本记录{p.releases.length ? ' · ' + p.releases.length : ''}
        </button>
      </footer>
    </>
  )
}

function diff(before: Draft, after: Draft) {
  const names: Record<keyof Draft, string> = {
    citations: '引用位置',
    checked: '追问进度',
    sources: '资料来源',
    analysis: '研究分析',
    challenge: '验证条件',
    risk: '风险提示',
    title: '标题',
    body: '判断',
    questions: '追问',
    scenario: '测算',
    observation: '跟踪复核',
    quote: '原话',
    first: '顺序',
    comparison: '同比',
    kind: '类型',
  }
  return (Object.keys(names) as (keyof Draft)[])
    .filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
    .map((k) => names[k])
    .join('、')
}
export function Versions() {
  const { p, panel, notify, show, focus } = useDesk()
  const [index, select] = useState(p.releases.length - 1)
  const v = p.releases[index]
  const delta = v && diff(v.draft, p.draft)
  return (
    <Pane
      foot={
        <>
          <button className="plain" onClick={() => panel('draft')}>
            <IconArrowLeft />
            回到稿件
          </button>
          {v && (
            <button className="primary" onClick={() => show('export', { index })}>
              <IconDownload />
              导出 V{index + 1}
            </button>
          )}
          {v && (
            <button
              className="outline"
              disabled={!delta}
              onClick={() => {
                panel('draft', undefined, restore(p, index))
                notify('已恢复 V' + (index + 1) + '，定稿记录保留')
              }}
            >
              恢复为草稿
            </button>
          )}
        </>
      }
    >
      <div className="eyebrow">{p.name} / 研究历史</div>
      <h2>定稿记录</h2>
      {!v ? (
        <p>当前稿件自动暂存在本机。定稿后会在这里保留不可覆盖的历史版本。</p>
      ) : (
        <>
          <div className="quick mt">
            {p.releases.map((item, i) => (
              <button
                key={i}
                aria-pressed={i === index}
                onClick={() => {
                  select(i)
                  focus.setRevision(i)
                }}
              >
                V{i + 1} · {dateLabel(item.at)}
              </button>
            ))}
          </div>
          <p className="small">
            {delta ? '与当前稿件有差异的部分包括' + delta + '。' : '与当前稿件内容一致。'}
          </p>
          <h2>{v.draft.title}</h2>
          {memoSections(v.draft).map((row) => (
            <section key={row.title}>
              <h3>{row.title}</h3>
              <p>{row.text}</p>
            </section>
          ))}
          {v.refs.length > 0 && <p className="small mt">当时的依据 · {v.refs.join(' / ')}</p>}
        </>
      )}
    </Pane>
  )
}
