import { WorkbookView } from './WorkbookView'
import { latestWorkbook } from './importedModel'
import { CapitalImpact } from './CapitalImpact'
import { baseline, calculate, writeSnapshot } from './sensitivity'
import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  IconArrowRight,
  IconArrowUpRight,
  IconSearch,
  IconX,
  IconMessage,
  IconArrowBackUp,
  IconPlus,
  IconCheck,
  IconPlayerPause,
  IconPlayerPlay,
  IconProgress,
  IconClock,
  IconPencil,
  IconNotes,
  IconClipboardList,
  IconActivity,
  IconBell,
  IconAdjustments,
  IconChartLine,
  IconDownload,
} from '@tabler/icons-react'
import { setResolved } from './board'
import { useDesk, jobLabels } from './useDesk'
import {
  adopt,
  adoptUpdate,
  undo,
  watchUpdate,
  jobStep,
  record,
  elapsed,
  durationMs,
  startJob,
  resumeJob,
  pauseJob,
  jobStages,
  jobConflict,
  activeWatch,
  changeWatch,
  previewWatch,
  watchName,
  endDate,
  dateLabel,
  money,
  valueOf,
  numberLabel,
} from './domain'
import { filterDocs, toggleCitation, updateAssumption, scenarioChoices } from './workspace'
import { DocIcon } from './Navigation'
import { snapshotFor, models, snapshotDate, type Snapshot } from './companyModels'
import type { Watch, Model, Project } from './types'

export function Pane({
  children,
  foot,
  className = '',
}: {
  children: ReactNode
  foot?: ReactNode
  className?: string
}) {
  return (
    <>
      <div className={'paper-scroll ' + className}>{children}</div>
      {foot && <footer className="paper-foot">{foot}</footer>}
    </>
  )
}
export function Overview() {
  const { p, panel, show } = useDesk()
  return (
    <Pane
      foot={
        <>
          <button className="outline" onClick={() => panel('notes')}>
            <IconNotes />
            个人备注{p.notes.length ? ' · ' + p.notes.length : ''}
          </button>
          <button
            className="primary"
            onClick={() => panel(p.job && p.job.status !== 'done' ? 'job' : 'draft')}
          >
            {p.job && p.job.status !== 'done' ? '查看进度' : '打开' + p.draft.kind}
            <IconArrowRight />
          </button>
        </>
      }
    >
      <div className="eyebrow">研究概览</div>
      <h2>{p.name}</h2>
      <h3>研究目标</h3>
      <p>{p.goal}</p>
      <h3>沿用的研究框架</h3>
      <p>{p.framework}</p>
      <h3>写作偏好</h3>
      <p>{p.writing}</p>
      {p.previous && (
        <>
          <h3>上次判断</h3>
          <p>{p.previous}</p>
        </>
      )}
      <h3>尚待验证</h3>
      <p>{p.gap}</p>
      <div className="inline-links">
        <button onClick={() => panel('sources')}>
          {p.docs.length} 份依据
          <IconArrowUpRight />
        </button>
        <button onClick={() => panel('versions')}>
          {p.releases.length} 份定稿
          <IconArrowUpRight />
        </button>
        <button onClick={() => panel('follow')}>
          {p.watches.length} 条跟踪
          <IconArrowUpRight />
        </button>
      </div>
      <button className="plain" onClick={() => show('attach')}>
        <IconPlus />
        补充资料
      </button>
    </Pane>
  )
}
import { EvidenceTable } from './EvidenceTable'
export { EvidenceTable }
export function Sources() {
  const { p, route: r, show, panel, inspect, inspector, save, notify, askSource } = useDesk()
  const [query, setQuery] = useState('')
  const [onlyCited, setOnly] = useState(false)
  const entries = filterDocs(p, query, onlyCited).sort(
    (a, b) => Number(b.i === r.source) - Number(a.i === r.source),
  )
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    if (heading.current?.parentElement?.parentElement)
      heading.current.parentElement.parentElement.scrollTop = 0
    setQuery('')
    setOnly(false)
  }, [r.source, p.docs.length])
  const hasModel = !!snapshotFor(p) || p.id === 'cheng'
  const canUndo =
    p.past.at(-1)?.sources && JSON.stringify(p.past.at(-1)?.sources) !== JSON.stringify(p.draft.sources)
  function collect() {
    if (p.job && (p.unread || ['running', 'paused', 'waiting'].includes(p.job.status))) {
      panel('job')
      return
    }
    const next = startJob(p, '结合最新材料，重新整理研究依据')
    panel('job', undefined, next)
  }
  return (
    <Pane
      className="evidence"
      foot={
        <>
          <button onClick={() => show('attach')} className="plain">
            <IconPlus />
            补充资料
          </button>
          <button className="primary" onClick={hasModel ? () => panel('model') : collect}>
            {hasModel
              ? '看看估值影响'
              : p.job && (p.unread || ['running', 'paused', 'waiting'].includes(p.job.status))
                ? '查看研究任务'
                : '整理这些材料'}
            <IconArrowRight />
          </button>
        </>
      }
    >
      <div className="row-between source-header">
        <h2 ref={heading}>相关资料</h2>
        <button className="mini-link" onClick={() => panel('draft')}>
          查看{p.draft.kind}
          <IconArrowUpRight size={14} />
        </button>
      </div>
      <div className="file-tools">
        <div className="segmented">
          <button aria-pressed={!onlyCited} onClick={() => setOnly(false)}>
            全部 {p.docs.length}
          </button>
          <button aria-pressed={onlyCited} onClick={() => setOnly(true)}>
            已引用 {p.draft.sources.length}
          </button>
        </div>
        <div className="file-query">
          <IconSearch size={15} />
          <input
            placeholder="搜索文件或内容"
            aria-label="搜索相关资料"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button aria-label="清空资料搜索" onClick={() => setQuery('')}>
              <IconX size={14} />
            </button>
          )}
        </div>
      </div>
      {!p.docs.length ? (
        <button className="file-empty" onClick={() => show('attach')}>
          <IconPlus size={17} />
          上传文件或粘贴材料
        </button>
      ) : !entries.length ? (
        <p className="empty-text">{query ? '没有匹配的资料。' : '稿件还没有列出引用。'}</p>
      ) : (
        <div className="file-rows">
          <div className="file-labels">
            <span>文件与摘录</span>
            <span>提问</span>
            <span>引用</span>
          </div>
          {entries.map(({ d, i, cited }) => (
            <div className={'file-row' + ((inspector ?? r.source) === i ? ' current-file' : '')} key={i}>
              <button className="file-open" title={d.name + ' · ' + d.location} onClick={() => inspect(i)}>
                <DocIcon doc={d} size={20} />
                <span>
                  <span className="file-title">
                    <b>{d.name}</b>
                    <small>{d.location}</small>
                  </span>
                  <span className="file-summary">{d.text}</span>
                </span>
              </button>
              <button
                className="icon-btn"
                aria-label={'就' + d.name + '提问'}
                title="就此提问"
                onClick={() => askSource(i)}
              >
                <IconMessage size={16} />
              </button>
              <button
                className="tick"
                role="checkbox"
                aria-checked={cited}
                aria-label={'在稿件中列出' + d.name}
                title={cited ? '从稿件来源列表移除' : '列入稿件来源'}
                onClick={() => {
                  save(toggleCitation(p, i))
                  notify(cited ? '已从稿件来源列表移除，保留原文' : '已列入稿件来源')
                }}
              >
                {cited && <IconCheck size={12} />}
              </button>
            </div>
          ))}
        </div>
      )}
      {p.docs.length > 0 && (
        <div className="citation-hint">
          <span>勾选的资料会列在稿件末尾，正文保持原样。</span>
          {canUndo && (
            <button className="mini-link" onClick={() => save(undo(p))}>
              <IconArrowBackUp size={15} />
              撤销
            </button>
          )}
        </div>
      )}
    </Pane>
  )
}
const fields = [
  ['revenue', '收入', '亿元'],
  ['base', '基准毛利率', '%'],
  ['costs', '费用率', '%'],
  ['tax', '所得税率', '%'],
  ['pe', '市盈率', '倍'],
  ['shares', '总股本', '亿股'],
] as const
function NumericCell({
  field,
  label,
  unit,
}: {
  field: keyof Model | 'assumption'
  label: string
  unit: string
}) {
  const { p, save, notify } = useDesk()
  const value = field === 'assumption' ? p.assumption : p.model![field]
  const [raw, set] = useState<string>()
  return (
    <label className="model-input">
      <span>{label}</span>
      <span className="numeric-box">
        <input
          inputMode="decimal"
          type="text"
          aria-label={label}
          value={raw ?? String(value)}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => set(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter') {
              e.preventDefault()
              e.currentTarget.blur()
            }
            if (e.key === 'Escape') {
              e.preventDefault()
              set(undefined)
              e.currentTarget.value = String(value)
              e.currentTarget.blur()
            }
          }}
          onBlur={(e) => {
            const text = e.currentTarget.value.trim()
            set(undefined)
            if (text === String(value)) return
            const next = /^(?:\d+\.?\d*|\.\d+)$/.test(text) ? updateAssumption(p, field, Number(text)) : null
            if (next) {
              save(next)
              if (field === 'costs' && next.assumption !== p.assumption) notify('情景毛利率已回到新基准')
            } else notify(label + '不适用于当前测算，已保留原值')
          }}
        />
        <span>{unit}</span>
      </span>
    </label>
  )
}
type ModelViewProps = { project: Project; snapshot: Snapshot }
export function ModelSnapshot({ project, snapshot: m }: ModelViewProps) {
  const { seeSource } = useDesk()
  if (m === models.cxmt) return <CapitalImpact project={project} />
  const doc = project.docs.find((d) => d.snapshot && d.name === m.valuation.name)!
  const diff = Number(m.after) - Number(m.before)
  return (
    <div className="snapshot-view">
      <div className="eyebrow">模型快照 · {snapshotDate}</div>
      <h2>
        {m.name} · {m.method}
      </h2>
      <div className="model-summary">
        <div>
          <small>更新后 · {m.unit}</small>
          <b>{m.after}</b>
        </div>
        <div>
          <small>更新前 · {m.unit}</small>
          <b>{m.before}</b>
        </div>
        <div>
          <small>每股变化</small>
          <b>{diff ? (diff > 0 ? '+' : '') + diff.toFixed(2) : '持平'}</b>
        </div>
      </div>
      <p>{doc.text}</p>
      <button className="text-link" onClick={() => seeSource(doc)}>
        {doc.location}
        <IconArrowUpRight size={15} />
      </button>
      <EvidenceTable doc={doc} />
      <p>{doc.takeaway}</p>
    </div>
  )
}

function ModelSensitivity({ project: p, snapshot: m }: ModelViewProps) {
  const { panel, setHighlight, notify, assumptions, setAssumptions } = useDesk()
  const values = assumptions[p.id] ?? baseline
  const { profitChange, peChange, change } = values
  const { earnings, peRatio, changed, pe, driver, assumption, result, line } = calculate(m, values)
  function reset() {
    setAssumptions(p.id, baseline)
  }
  function write() {
    panel('draft', undefined, writeSnapshot(p, m, values))
    setHighlight('scenario')
    notify('已写入工作稿，原模型保持不变')
  }
  return (
    <Pane
      className="model-pane"
      foot={
        <button className="primary" onClick={write}>
          写入{p.draft.kind}
          <IconArrowRight />
        </button>
      }
    >
      <ModelSnapshot project={p} snapshot={m} />
      <div className="source-header row-between">
        <h2>{pe ? '调整估值假设' : '单项敏感性测算'}</h2>
        <button className="mini-link" onClick={reset}>
          恢复基准
        </button>
      </div>
      {pe && (
        <>
          <div className="slider-row">
            <label htmlFor="scenario-profit">2030 年归母净利</label>
            <output>{earnings.toFixed(2)} 亿元</output>
          </div>
          <input
            type="range"
            id="scenario-profit"
            className="slider"
            min="-30"
            max="30"
            value={profitChange}
            onChange={(e) => setAssumptions(p.id, { ...values, profitChange: Number(e.target.value) })}
            aria-valuetext={earnings.toFixed(2) + ' 亿元'}
          />
          <div className="slider-row">
            <label htmlFor="scenario-pe">市盈率</label>
            <output>{peRatio.toFixed(4)} 倍</output>
          </div>
          <input
            type="range"
            id="scenario-pe"
            className="slider"
            min="-100"
            max="100"
            value={peChange}
            onChange={(e) => setAssumptions(p.id, { ...values, peChange: Number(e.target.value) })}
            aria-valuetext={peRatio.toFixed(4) + ' 倍'}
          />
        </>
      )}
      <div className="slider-row">
        <label htmlFor="model-input">
          {driver}
          {pe ? '' : '变动'}
        </label>
        <output>{assumption}</output>
      </div>
      <input
        type="range"
        className="slider"
        id="model-input"
        aria-valuetext={assumption}
        min="-30"
        max="30"
        value={change}
        onChange={(e) => setAssumptions(p.id, { ...values, change: Number(e.target.value) })}
      />
      {pe ? (
        <div className="impact-result" aria-live="polite">
          <span>{changed ? '情景估值' : '按公告股本测算'}</span>
          <strong>{result} 元/股</strong>
          <small>
            {changed ? '调整仅用于本次情景，不改变基准估值。' : '拖动滑块试算，原模型和公告数据保持不变。'}
          </small>
        </div>
      ) : (
        <p>{line}仅在本页试算，未重算整份工作簿。</p>
      )}
    </Pane>
  )
}

export function ModelPane() {
  const { p, inspect, save, show, writeScenario } = useDesk()
  const m = p.model
  const snapshot = snapshotFor(p)
  const [manual, setManual] = useState<string>()
  const imported = latestWorkbook(p)
  if (imported && !p.model)
    return (
      <Pane className="model-pane">
        <WorkbookView doc={imported} />
      </Pane>
    )
  if (snapshot && (!m || manual !== p.id))
    return (
      <>
        {m && (
          <button className="mini-link manual-link" onClick={() => setManual(p.id)}>
            查看我保存的毛利率测算 <IconArrowRight size={14} />
          </button>
        )}
        <ModelSensitivity key={p.id} project={p} snapshot={snapshot} />
      </>
    )
  if (!m)
    return (
      <Pane>
        <div className="eyebrow">{p.name} / 情景测算</div>
        <h2>先确定基准假设</h2>
        <p>
          还没有可用于估值的输入。填入核对过的收入、毛利率、费用率、税率、市盈率和股本，就能比较不同情景。
        </p>
        <button className="primary mt" onClick={() => show('model')}>
          填入模型假设
          <IconArrowRight />
        </button>
      </Pane>
    )
  const base = valueOf(m, m.base)
  const val = valueOf(m, p.assumption)
  const low = Math.floor(m.costs * 10 + 1) / 10
  const scenarios = scenarioChoices(m)
  const choose = (assumption: number) => save({ ...p, assumption })
  return (
    <Pane
      className="model-pane"
      foot={
        <>
          <button className="plain" onClick={() => show('export', { text: 'model' })}>
            <IconDownload />
            导出模型
          </button>
          <button className="primary" onClick={writeScenario}>
            {adopt(p) === p ? '查看稿件' : '写入' + p.draft.kind}
            <IconArrowRight />
          </button>
        </>
      }
    >
      <div className="source-header row-between">
        <h2>毛利率情景测算</h2>
        {snapshot && (
          <button className="mini-link" onClick={() => setManual(undefined)}>
            返回模型快照
          </button>
        )}
        {p.id === 'cheng' && (
          <button className="mini-link" onClick={() => inspect(1, 4)}>
            原模型 H29
            <IconArrowUpRight size={14} />
          </button>
        )}
      </div>
      <div className="price-head">
        <div>
          <span>每股估值</span>
          <strong>{money(val)}</strong>
        </div>
        <div>
          <span>基准 {money(base)}</span>
          <b>{base > 0 ? (val - base > 0 ? '+' : '') + numberLabel((val / base - 1) * 100) + '%' : '—'}</b>
        </div>
      </div>
      <div className="slider-row">
        <NumericCell field="assumption" label="次年毛利率" unit="%" />
      </div>
      <input
        id="margin"
        aria-label="滑动调整次年毛利率"
        className="slider"
        type="range"
        value={p.assumption}
        min={Math.min(p.assumption, Math.max(low, Math.floor(m.base - 8)))}
        max={Math.max(p.assumption, Math.min(100, Math.ceil(m.base + 5)))}
        step={0.1}
        onChange={(e) => choose(Number(e.target.value))}
      />
      <div className="slider-ends">
        <span>缓慢恢复</span>
        <span>快速恢复</span>
      </div>
      <div className="scenario-list">
        {scenarios.map((gm, i) => (
          <button key={i} onClick={() => choose(gm)} aria-pressed={p.assumption === gm}>
            <span>{gm === m.base ? '回到基准' : i === 0 ? '承压' : '部分恢复'}</span>
            <b>{gm}%</b>
            <strong>{money(valueOf(m, gm))}</strong>
          </button>
        ))}
      </div>
      <div className="basis-heading row-between">
        <h3>基准假设</h3>
        <button className="mini-link" onClick={() => show('model')}>
          <IconAdjustments size={15} />
          批量修改
        </button>
      </div>
      <div className="basis-fields">
        {fields.map(([field, label, unit]) => (
          <NumericCell key={field} field={field} label={label} unit={unit} />
        ))}
      </div>
      <p className="basis-caption small">修改仅作用于测算副本。写入后，稿件会保留当时的假设。</p>
      <details className="method">
        <summary>
          <IconChartLine />
          测算公式与口径
        </summary>
        <p>每股估值 = 次年收入 ×（毛利率 − 费用率）×（1 − 税率）× 市盈率 ÷ 总股本。</p>
        <p>
          {m.revenue} 亿 × ({p.assumption}% − {m.costs}%) × (1 − {m.tax}%) × {m.pe} ÷ {m.shares} 亿股 ={' '}
          {money(val)}
        </p>
        <p className="small">简化情景仅用于演示，忽略非经营损益。这里的假设独立于历史实际值。</p>
      </details>
    </Pane>
  )
}

export function Notes() {
  const { p, show, panel } = useDesk()
  return (
    <Pane
      foot={
        <>
          <button className="plain" onClick={() => panel('draft')}>
            返回稿件
          </button>
          <button className="primary" onClick={() => show('private')}>
            <IconPlus />
            新备注
          </button>
        </>
      }
    >
      <div className="eyebrow">{p.name} / 仅自己可见</div>
      <h2>个人备注</h2>
      <p>单独保存在此浏览器，导出稿件时不会包含这些内容。</p>
      {!p.notes.length && <p className="empty-text">还没有个人备注。</p>}
      {p.notes.map((note, i) => (
        <div className="note" key={i}>
          <p>{note}</p>
          <button
            className="icon-btn"
            aria-label={'编辑备注 ' + (i + 1)}
            onClick={() => show('private', { text: note, index: i })}
          >
            <IconPencil />
          </button>
        </div>
      ))}
    </Pane>
  )
}

export function JobPane() {
  const { p, panel, tick, notify, save, go, show, runTask } = useDesk()
  const job = p.job
  if (!job) return <Overview />
  const waiting = job.status === 'waiting',
    done = job.status === 'done',
    running = job.status === 'running'
  const step = jobStep(p, tick)
  const result = job.result
  const docs = (result?.sources ?? job.binding?.sources)?.map((i) => p.docs[i]).filter(Boolean) ?? p.docs
  const conflict = jobConflict(p)
  const localOnly = docs.every((d) => d.local)
  const steps = localOnly
    ? [docs.length ? '查看材料摘录' : '记录待补充资料', '整理研究范围', '列出待核实问题', '准备研究提纲']
    : jobStages
  return (
    <Pane
      className="job-pane"
      foot={
        <>
          {done ? (
            <>
              <button className="plain" onClick={() => panel('sources')}>
                核对资料
              </button>
              <button className="primary" onClick={() => panel('draft')}>
                审阅{p.draft.kind}
                <IconArrowRight />
              </button>
            </>
          ) : (
            <>
              <button className="plain" onClick={() => go('dashboard')}>
                回到综合看板
              </button>
              {running ? (
                <button className="outline" onClick={() => save(pauseJob(p))}>
                  <IconPlayerPause />
                  暂停任务
                </button>
              ) : (
                !waiting && (
                  <button
                    className="primary"
                    onClick={() => save(job.status === 'paused' ? resumeJob(p) : startJob(p, job.title))}
                  >
                    <IconPlayerPlay />
                    {job.status === 'paused' ? '继续研究' : '重新开始'}
                  </button>
                )
              )}
            </>
          )}
        </>
      }
    >
      <div className="eyebrow">
        {p.name} / {jobLabels[job.status]} · 模拟任务
      </div>
      <h2>
        {waiting
          ? '这次用哪个续费口径？'
          : done
            ? localOnly
              ? '研究提纲已准备好'
              : '研究整理完成'
            : job.status === 'cancelled'
              ? '本次任务已取消'
              : job.status === 'paused'
                ? '研究已暂停'
                : localOnly
                  ? '正在准备研究提纲'
                  : '正在整理研究材料'}
      </h2>
      <p>{job.title}</p>
      {job.binding && (
        <p className="small">
          启动时 · {job.binding.scope} · {job.binding.version} · {docs.length} 份资料
        </p>
      )}
      {waiting ? (
        <>
          <p className="small">合同金额体现收入留存，客户数反映客户覆盖。上次你优先关注收入质量。</p>
          <div className="options">
            {['合同金额 · 93%', '客户数 · 88%'].map((choice, i) => (
              <button
                key={choice}
                onClick={() => {
                  const next = resumeJob(p, Date.now(), choice)
                  save(record(next, choice, '这次用' + choice + '，另一项作为对照。', 'job'))
                  notify('已确认，继续研究')
                }}
              >
                <b>{choice}</b>
                <span>{i ? '按到期客户数计算' : '沿用上次判断'}</span>
                <IconArrowRight />
              </button>
            ))}
          </div>
          <button className="text-link" onClick={() => panel('sources')}>
            查看两份依据 <IconArrowUpRight />
          </button>
        </>
      ) : (
        <>
          <div className="job-progress">
            <progress max={durationMs} value={elapsed(p, tick)} />
            <span>{Math.floor((elapsed(p, tick) * 100) / durationMs)}%</span>
          </div>
          <div className="stages">
            {steps.map((label, i) => (
              <div key={i} className={step >= i ? 'reached' : ''}>
                {step > i ? (
                  <IconCheck size={17} />
                ) : step === i ? (
                  <IconProgress size={17} />
                ) : (
                  <IconClock size={17} />
                )}
                {label}
                {i === 0 && <small>{docs.length} 条依据</small>}
                {i === 1 && job.decided && <small>{job.decided}</small>}
              </div>
            ))}
          </div>
          {done ? (
            <>
              <h3>本次结果</h3>
              <p>{result?.body}</p>
              {p.unread && conflict === 'draft' && job.binding && (
                <section className="task-conflict">
                  <h3>稿件已变化，原文已保留</h3>
                  <b>任务开始时 · {job.binding.version}</b>
                  <p>{job.binding.draft.body}</p>
                  <b>当前工作稿</b>
                  <p>{p.draft.body}</p>
                  {JSON.stringify(job.binding.draft.sources) !== JSON.stringify(p.draft.sources) && (
                    <p>引用资料已变化。追加时将一并加入本次任务所用的资料。</p>
                  )}
                  <p>采用后只会追加到当前判断，不会替换你写的内容。</p>
                </section>
              )}
              {p.unread && (conflict === 'owner' || conflict === 'sources') && (
                <p className="small">原始标的或引用已变化，本次结果仅供查阅。</p>
              )}
              {p.unread && (
                <div className="inline-links">
                  {(!conflict || conflict === 'draft') && (
                    <button className="text-link mt" onClick={() => runTask('追加任务结果')}>
                      追加到工作稿 <IconArrowRight />
                    </button>
                  )}
                  <button className="text-link" onClick={() => runTask('忽略本次结果')}>
                    保留原稿
                  </button>
                </div>
              )}
            </>
          ) : (
            <p className="small">演示按本机时间推进。离开页面后，回来时会按经过的时间恢复进度。</p>
          )}
        </>
      )}
      <details className="method">
        <summary>研究范围与记录</summary>
        <p>{p.framework}</p>
        {job.log.map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </details>
      {!done && job.status !== 'cancelled' && (
        <div className="inline-links">
          <button onClick={() => show('attach')}>
            <IconPlus />
            补充资料
          </button>
          <button onClick={() => show('confirm', { text: 'cancel' })}>取消任务</button>
        </div>
      )}
    </Pane>
  )
}

function Preview({ w }: { w: Watch }) {
  const { p, save, notify, go, review, show, panel, route, setHighlight, setRoute, seeSource } = useDesk()
  const [value, setValue] = useState(String(w.threshold + (w.direction === 'lt' ? -1 : 1)))
  const recent = (w.id === route.watchId ? w.events.find((e) => e.at === route.eventAt) : null) ?? w.events[0]
  const snap = snapshotFor(p)
  const basis =
    snap &&
    recent &&
    recent.metric === snap.signal.metric &&
    recent.value === snap.signal.value &&
    p.docs.find((d) => d.snapshot && d.name === snap.result.name)
  const received = recent && p.draft.observation.includes(watchUpdate(recent))
  function include() {
    const next = adoptUpdate(p, w.id, recent.at)
    const revised =
      next === p ? p : record(next, '', '已将这次模拟检查写进草稿。历史定稿和测算假设都保留。', 'draft')
    panel('draft', undefined, revised)
    setHighlight('draft')
  }
  const active = activeWatch(w)
  return (
    <section className="watch-detail">
      {recent && (
        <div className="readout">
          <div className="latest">
            <IconActivity size={18} />
            {watchUpdate(recent)}
          </div>
          <div className="inline-links">
            {basis && (
              <button onClick={() => seeSource(basis)}>
                核对依据
                <IconArrowUpRight />
              </button>
            )}
            {!recent.reviewed && !recent.seen && (
              <button onClick={() => review(p, w.id, w.events.indexOf(recent))}>
                查看跟踪变化
                <IconArrowUpRight />
              </button>
            )}
            <button
              onClick={() => {
                save(setResolved(p, w.id, recent.at, !recent.seen))
                notify(recent.seen ? '已放回待处理' : '已处理，跟踪规则保持不变')
              }}
            >
              <IconCheck size={16} />
              {recent.seen ? '放回待处理' : '标为已处理'}
            </button>
            <button onClick={include}>
              {received ? '查看稿件' : '写入' + p.draft.kind}
              <IconArrowRight />
            </button>
            <button onClick={() => go('dashboard')}>
              回到综合看板
              <IconArrowRight />
            </button>
          </div>
        </div>
      )}
      <div className="rule-title">
        <h3>{watchName(w)}</h3>
        <button
          aria-label={'编辑' + w.metric + '跟踪'}
          className="icon-btn"
          onClick={() => show('watch', { watchId: w.id })}
        >
          <IconPencil />
        </button>
      </div>
      <p>
        {w.frequency}检查 · {dateLabel(endDate(w))}结束
      </p>
      <div className="inline-links">
        <button
          onClick={() => save(changeWatch(p, w.id, { enabled: !w.enabled }))}
          disabled={endDate(w) <= Date.now()}
        >
          {active ? <IconPlayerPause /> : <IconPlayerPlay />}
          {endDate(w) <= Date.now() ? '已到期' : active ? '暂停跟踪' : '恢复跟踪'}
        </button>
        <button onClick={() => show('confirm', { text: 'remove', watchId: w.id })}>删除规则</button>
      </div>
      {active && (
        <form
          className="simulate"
          onSubmit={(e) => {
            e.preventDefault()
            const next = previewWatch(p, w.id, Number(value))
            save(next)
            setRoute((old) => ({ ...old, watchId: w.id, eventAt: undefined }))
            notify(
              next.watches.find((r) => r.id === w.id)?.events[0]?.triggered
                ? '已触发，综合看板会显示这条更新'
                : '已记录模拟检查',
            )
          }}
        >
          <label htmlFor={'sim-' + w.id}>预演下一次检查</label>
          <div className="input-pair">
            <input
              aria-label={'模拟' + w.metric}
              type="number"
              id={'sim-' + w.id}
              min={-1000000}
              max={1000000}
              step="any"
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
            <span>{w.unit ?? '%'}</span>
            <button className="outline">模拟检查</button>
          </div>
        </form>
      )}
      {w.events.length > 1 && (
        <details className="method">
          <summary>全部检查</summary>
          {w.events.map((v, i) => (
            <button className="text-link mt" onClick={() => review(p, w.id, i)} key={i}>
              {watchUpdate(v)} <IconArrowUpRight size={15} />
            </button>
          ))}
        </details>
      )}
    </section>
  )
}

export function Following() {
  const { p, route: r, show, panel, go } = useDesk()
  const list = [...p.watches].sort((a, b) => Number(b.id === r.watchId) - Number(a.id === r.watchId))
  return (
    <Pane
      key={r.watchId}
      foot={
        <>
          <button className="plain" onClick={() => go('today')}>
            通知中心
          </button>
          <button className="primary" onClick={() => show('watch')}>
            <IconPlus />
            添加跟踪
          </button>
        </>
      }
    >
      <div className="eyebrow">{p.name} / 持续观察</div>
      <h2>{list.length ? '后续跟踪' : '接下来，帮你盯什么？'}</h2>
      <p className="small">用模拟数据预演提醒。外部信源没有连接，浏览器不会在后台发出真实通知。</p>
      {!list.length && (
        <>
          <h3>根据这次研究</h3>
          <p>{p.gap}</p>
          <div className="options">
            <button onClick={() => show('watch')}>
              <IconBell />
              {p.id === 'cheng' ? '跟踪新产线良率' : p.id === 'lichuan' ? '跟踪续费率' : '设定观察指标'}
              <IconArrowRight />
            </button>
          </div>
        </>
      )}
      {list.map((w) => (
        <Preview key={w.id + ':' + w.threshold + ':' + w.direction} w={w} />
      ))}
      <button className="plain mt" onClick={() => panel('draft')}>
        <IconClipboardList />
        回到{p.draft.kind}
      </button>
    </Pane>
  )
}
