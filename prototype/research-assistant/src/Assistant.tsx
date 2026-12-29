import {
  IconArrowRight,
  IconCheck,
  IconArrowUpRight,
  IconChevronDown,
  IconChartLine,
  IconFileDescription,
  IconMessage,
  IconQuote,
  IconSparkles,
} from '@tabler/icons-react'
import { sourceLabel } from './companyModels'
import { useDesk, panelNames } from './useDesk'
import { Popover } from './Popover'
import { EvidenceTable } from './EvidenceTable'
import { DocIcon } from './Navigation'
import {
  adopt,
  includeExcerpt,
  includeQuestion,
  money,
  numberLabel,
  valueOf,
  scenarioLine,
  modelBasis,
} from './core'
import { scenarioChoices, marginContext, insertMetric } from './workspace'
import { periods } from './examples'
import type { Project, Turn } from './types'

export function SourceViewer({ index }: { index: number }) {
  const {
    p,
    firms,
    modelFor,
    askSource,
    panel,
    inspect,
    notify,
    command,
    rememberAssistantChange,
    inspectedQuarter: quarter,
    setHighlight,
  } = useDesk()
  const doc = p.docs[index]
  const issuer = doc.snapshot ? firms.find((c) => c.name === doc.entities?.[0]) : undefined
  const call = doc.type === 'call'
  const series = p.id === 'cheng' && (index === 0 || index === 1)
  const metric = marginContext(p, index, quarter)
  const updated = metric && quarter != null ? insertMetric(p, index, quarter) : includeExcerpt(p, index)
  const exists = call ? !!p.draft.quote : updated === p
  function add() {
    if (exists) {
      panel('draft')
      setHighlight(call ? 'quote' : 'body')
      return
    }
    if (call) {
      command('加上管理层原话', p, true)
      return
    }
    rememberAssistantChange(p, updated)
    panel('draft', undefined, updated)
    setHighlight('body')
    notify('已将摘录加入当前判断，可撤销')
  }
  return (
    <div className="source-view">
      <div className="source-scroll">
        <Popover
          label="切换资料"
          className="source-picker"
          trigger={
            <>
              <DocIcon doc={doc} size={19} />
              <b>{doc.name}</b>
              <IconChevronDown size={16} />
            </>
          }
        >
          {p.docs.map((d, i) => (
            <button key={i} aria-pressed={index === i} onClick={() => inspect(i)}>
              <DocIcon doc={d} />
              <span>
                {d.name} · {d.location}
              </span>
            </button>
          ))}
        </Popover>
        <div className="source-loc">
          {sourceLabel(doc)} · {metric?.location ?? doc.location}
        </div>
        <div className="raw-source">
          <p>{doc.text}</p>
          {series ? (
            <div className="source-metrics">
              <div>
                <span>报告期</span>
                <span>{index === 0 ? '实际毛利率' : '模型预期毛利率'}</span>
              </div>
              {periods.map((_, i) => {
                const m = marginContext(p, index, i)!
                return (
                  <button
                    key={i}
                    onClick={() => inspect(index, i)}
                    aria-pressed={quarter === i}
                    title={'定位到' + m.location}
                  >
                    <span>{m.period}</span>
                    <b>{m.value}</b>
                  </button>
                )
              })}
              {index === 1 && (
                <details>
                  <summary>查看盈利预测表</summary>
                  <EvidenceTable doc={doc} />
                </details>
              )}
            </div>
          ) : (
            <EvidenceTable doc={doc} />
          )}
        </div>
        <h3>
          <IconSparkles size={15} />
          核对要点
        </h3>
        <p>{doc.takeaway}</p>
        {doc.type === 'sheet' && (
          <button className="text-link" onClick={() => (issuer ? modelFor(issuer) : panel('model'))}>
            打开情景测算
            <IconArrowUpRight size={14} />
          </button>
        )}
        <div className="source-other">
          <h3>相关资料</h3>
          {p.docs.map(
            (other, i) =>
              i !== index && (
                <button key={i} onClick={() => inspect(i)}>
                  <DocIcon doc={other} />
                  <span>{other.name}</span>
                  <small>{other.location}</small>
                </button>
              ),
          )}
          {p.docs.length === 1 && <span className="small">暂无其他资料</span>}
        </div>
      </div>
      <footer>
        <button
          className="plain"
          onClick={add}
          title={doc.text.length > 320 ? '仅引用前 320 个字符' : undefined}
        >
          <IconQuote />
          {exists ? '查看稿中引用' : metric ? '引用这条数据' : '引用到稿件'}
        </button>
        <button className="primary" onClick={() => askSource(index, quarter)}>
          <IconMessage />
          就此提问
        </button>
      </footer>
    </div>
  )
}

export function Scenario() {
  const { p, save, writeScenario, panel, route } = useDesk()
  const m = p.model
  if (!m) return null
  const price = valueOf(m, p.assumption),
    base = valueOf(m, m.base)
  const diff = base > 0 ? (price / base - 1) * 100 : 0
  const included = adopt(p) === p
  if (route.panel === 'model')
    return (
      <section className="scenario-widget scenario-preview" aria-label="测算写入预览">
        <div className="row-between">
          <b>
            <IconFileDescription size={15} />
            {included ? '稿中测算' : '写入预览'}
          </b>
          <button className="mini-link" onClick={() => panel('draft')}>
            打开稿件
            <IconArrowUpRight size={14} />
          </button>
        </div>
        <p>{scenarioLine(p)}</p>
        <small>{modelBasis(m)}</small>
        {!included && !!p.draft.scenario && (
          <details>
            <summary>对比稿件中的测算</summary>
            <p>{p.draft.scenario}</p>
          </details>
        )}
      </section>
    )
  const sizes = scenarioChoices(m)
  if (!sizes.includes(p.assumption)) sizes.push(p.assumption)
  sizes.sort((a, b) => a - b)
  return (
    <section className="scenario-widget" aria-label="快速情景测算">
      <div className="row-between">
        <b>
          <IconChartLine size={16} />
          情景测算
        </b>
        <button className="mini-link" onClick={() => panel('model')}>
          打开模型
          <IconArrowUpRight size={14} />
        </button>
      </div>
      <div className="adjust">
        <span>次年毛利率</span>
        <div className="percent-options">
          {sizes.map((g) => (
            <button key={g} aria-pressed={g === p.assumption} onClick={() => save({ ...p, assumption: g })}>
              {g}%
            </button>
          ))}
        </div>
      </div>
      <div className="scenario-result" aria-live="polite">
        <span>每股估值</span>
        <b>{money(price)}</b>
        <small className={diff < 0 ? 'loss' : ''}>
          {base > 0 ? (diff > 0 ? '+' : '') + numberLabel(diff) + '%' : '—'}
        </small>
      </div>
      <div className="widget-actions">
        <span>基准 {money(base)}</span>
        <button onClick={writeScenario}>
          {included ? <IconCheck size={14} /> : <IconFileDescription size={14} />}
          {included ? '已写入，查看' : '写入' + p.draft.kind}
          <IconArrowRight size={14} />
        </button>
      </div>
    </section>
  )
}

export function Reply({ project: p, turn }: { project: Project; turn: Turn }) {
  const { open, go, seeSource, setHighlight, notify, rememberAssistantChange } = useDesk()
  const included = !!turn.probe && p.draft.questions.split('\n').some((x) => x.trim() === turn.probe)
  const action = turn.action,
    source = turn.evidence
  function addQuestion() {
    const next = includeQuestion(p, turn)
    rememberAssistantChange(p, next)
    open(next, 'draft')
    setHighlight('questions')
    if (p !== next) notify('已加入稿件，可以撤销')
  }
  return (
    <article className="exchange reply">
      {!!turn.question && <p className="user-ask">{turn.question}</p>}
      <div className="agent-line">
        <IconSparkles size={16} />
        投研助理 · {p.name}
      </div>
      <p className="answer-text">{turn.answer}</p>
      {turn.probe && (
        <div className="probe">
          <p>{turn.probe}</p>
          <button className="text-link" onClick={addQuestion}>
            {included ? '查看稿件中的问题' : p.draft.kind === '晨会稿' ? '加入晨会追问' : '加入待核实问题'}
            <IconArrowRight size={15} />
          </button>
        </div>
      )}
      <div className="reply-actions">
        {action &&
          (action === 'sources' && source != null && p.docs[source] ? (
            <button onClick={() => seeSource(p.docs[source])}>
              <DocIcon doc={p.docs[source]} size={15} />
              <span>
                {p.docs[source].name} ·{' '}
                {marginContext(p, source, turn.quarter)?.location ?? p.docs[source].location}
              </span>
              <IconArrowUpRight size={13} />
            </button>
          ) : (
            <button onClick={() => open(p, action, { source })}>
              查看{action === 'draft' ? p.draft.kind : panelNames[action]}
              <IconArrowUpRight size={14} />
            </button>
          ))}
        {turn.answer.startsWith('这句请求超出') && (
          <button onClick={() => go('dashboard')}>
            回到综合看板
            <IconArrowRight size={14} />
          </button>
        )}
      </div>
    </article>
  )
}
