import { useState, useEffect, useRef } from 'react'
import {
  IconArrowRight,
  IconArrowUpRight,
  IconCircleCheck,
  IconRestore,
  IconDownload,
} from '@tabler/icons-react'
import type { Inputs, Notice, Source } from './api'
import { calculate, changesFrom, labels, pct, refs, runDCF, salesBase, salesFactor, sensitivity } from './dcf'

type Props = {
  notice: Notice
  base: Inputs
  draft: Inputs
  version: string
  change: (inputs: Inputs) => void
  review: () => void
  inspect: (ref: string) => void
  focus: string
  source: (s: Source) => void
}
const fixed = (n: number) => n.toFixed(2)
function Field({
  index,
  draft,
  change,
  focus,
  inspect,
}: Pick<Props, 'draft' | 'change' | 'focus' | 'inspect'> & { index: number }) {
  const name = refs[index]
  const [error, setError] = useState('')
  const [value, setValue] = useState<string>()
  const label = labels[index]
  function commit() {
    if (value === undefined) return
    const next = { ...draft, [name]: Number(value) / 100 }
    const message = value.trim() === '' ? '请输入百分数' : calculate(next).error
    setError(message || '')
    setValue(undefined)
    if (!message) change(next)
  }
  return (
    <label data-forecast={name} className={name === focus ? 'forecast-focus' : ''}>
      <span>{label}</span>
      <div>
        <input
          aria-label={label + '（%）'}
          inputMode="decimal"
          value={value ?? String(Number((draft[name] * 100).toFixed(4)))}
          onFocus={() => inspect(name)}
          onChange={(e) => setValue(e.currentTarget.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') {
              e.stopPropagation()
              setValue(undefined)
              setError('')
            }
          }}
        />
        %
      </div>
      {error && <small role="alert">{error}</small>}
    </label>
  )
}
export function Forecast(props: Props) {
  const { notice: n, base, draft, version, change, review, source } = props
  const [scenario, selectScenario] = useState(4)
  const [tab, setTab] = useState(props.focus.startsWith('BS!') ? 1 : props.focus.startsWith('CF!') ? 2 : 0)
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!props.focus) return
    const el = root.current?.querySelector('.forecast-focus')
    el?.scrollIntoView({ block: 'center' })
  }, [])
  const places: Record<string, string> = { margin: 'IS!@24', assets: 'BS!@14', fcff: 'CF!@42' }
  const coordinate = (id: string, index: number) => places[id]?.replace('@', index ? 'D' : 'C')
  const core = n.facts.filter((f) => /毛利率|利用率|高端产品/.test(f.label))
  const rest = n.facts.filter((f) => !core.includes(f))

  const a = runDCF(draft),
    prior = runDCF(base)
  const diff = changesFrom(base, draft, n)
  const matrix = sensitivity(draft)
  const trial = matrix[scenario]
  const first = a.statements[0]
  const edit = (next: Inputs) => {
    selectScenario(4)
    change(next)
  }
  const groups = [
    [
      ['营业收入', 'revenue'],
      ['营业成本', 'cost'],
      ['毛利率 · 24', 'margin'],
      ['期间费用', 'expense'],
      ['息税前利润', 'ebit'],
      ['税后经营利润', 'earnings'],
    ],
    [
      ['期末现金', 'cash'],
      ['净营运资本', 'nwc'],
      ['固定资产净额', 'fixed'],
      ['资产合计 · 14', 'assets'],
      ['有息负债', 'debt'],
      ['权益', 'equity'],
      ['配平差额', 'gap'],
    ],
    [
      ['经营现金流', 'ocf'],
      ['折旧摊销', 'da'],
      ['营运资本增加', 'wc'],
      ['资本开支', 'capex'],
      ['自由现金流 · 42', 'fcff'],
    ],
  ] as const
  const amt = (y: typeof first, k: (typeof groups)[number][number][1]) =>
    k === 'margin' ? pct(y.margin) : k === 'debt' ? '36.80' : fixed(Math.abs(y[k]) < 1e-9 ? 0 : y[k])
  return (
    <section ref={root} className="forecast" aria-label="三表联动与估值">
      <div className="earn-meta">
        演示数据　/　{n.code}　·　{n.period}　·　{version} {version === 'v1.0' ? '原底稿' : '已确认'}
      </div>
      <div className="earn-title">
        <h2>{n.name} · 估值草案</h2>
        <button
          className="text-link"
          onClick={async () => {
            const { exportDCF } = await import('./forecastFile')
            exportDCF(n, base, version)
          }}
        >
          <IconDownload size={15} />
          下载{version}
        </button>
      </div>
      <div className="forecast-result">
        <div>
          <span>每股估值 · 元</span>
          <strong>
            {prior.target.toFixed(1)} <IconArrowRight size={19} /> {a.target.toFixed(1)}
          </strong>
        </div>
        <div>
          <span>2026E 毛利率</span>
          <strong>{pct(a.margin)}</strong>
        </div>
        <div>
          <span>自由现金流 · 亿元</span>
          <strong>{a.fcff.toFixed(1)}</strong>
        </div>
        <div>
          <span>三表差额</span>
          <strong>
            {a.balance === 0 && <IconCircleCheck size={17} />}
            {fixed(a.balance)}
          </strong>
        </div>
      </div>
      <h3>披露与经营驱动</h3>
      <div className="forecast-facts">
        {core.map(({ label, value, unit, source: s }, i) => (
          <button key={i} onClick={() => source(s)}>
            <span>
              {label} <IconArrowUpRight size={13} />
            </span>
            <b>{unit === '%' ? pct(value) : value + ' ' + unit}</b>
            <small>{s.location}</small>
          </button>
        ))}
      </div>
      {rest.length > 0 && (
        <details>
          <summary>其他披露指标 · {rest.length} 项</summary>
          <div className="forecast-facts">
            {rest.map((f) => (
              <button key={f.label} onClick={() => source(f.source)}>
                <span>
                  {f.label}
                  <IconArrowUpRight size={13} />
                </span>
                <b>
                  {f.value} {f.unit}
                </b>
                <small>{f.source.location}</small>
              </button>
            ))}
          </div>
        </details>
      )}
      <div className="earn-title">
        <h3>调整预测</h3>
        <button className="text-link" onClick={() => edit({ ...base })}>
          <IconRestore size={15} />
          恢复当前基准
        </button>
      </div>
      <div className="forecast-fields">
        {refs.map((r, i) => (
          <Field key={r} {...props} index={i} change={edit} />
        ))}
      </div>
      <p>
        2025A 收入 {fixed(salesBase)} 亿元 ×（1 ＋ {pct(draft[refs[4]])}）×（1 ＋ {pct(draft[refs[5]])}）＝{' '}
        {fixed(first.revenue)} 亿元。2027E 假设收入增长 {pct(salesFactor - 1)}。
      </p>
      <div className="forecast-check">
        <span>{diff.length ? '已调整 ' + diff.length + ' 项，等待确认' : '输入与当前版本一致'}</span>
        <button className="primary" onClick={review}>
          {diff.length ? '复核模型改动' : '查看模型版本'} <IconArrowRight size={16} />
        </button>
      </div>
      <div className="earn-title">
        <h3>三表联动</h3>
        <small>演示简表 · 亿元</small>
      </div>
      <div className="earn-tabs">
        {['利润表', '资产负债表', '现金流量表'].map((t, i) => (
          <button
            key={t}
            aria-pressed={tab === i}
            onClick={() => {
              props.inspect('')
              setTab(i)
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <table>
        <thead>
          <tr>
            <th>科目</th>
            <th>2026E 变更前</th>
            <th>2026E</th>
            <th>2027E</th>
          </tr>
        </thead>
        <tbody>
          {groups[tab].map(([label, k]) => (
            <tr key={k}>
              <th>{label}</th>
              <td>{amt(prior.statements[0], k)}</td>
              {a.statements.map((y, i) => (
                <td
                  key={i}
                  data-forecast={coordinate(k, i)}
                  title={coordinate(k, i)}
                  className={
                    props.focus === coordinate(k, i)
                      ? 'forecast-focus'
                      : amt(prior.statements[i], k) !== amt(y, k)
                        ? 'earn-delta'
                        : ''
                  }
                >
                  {amt(y, k)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <details>
        <summary>查看公式与配平口径</summary>
        <p>
          两年毛利率基准为 34.2% 和 35%。利用率每增 1 个百分点，分别带动 0.3714 和 0.8
          个百分点的毛利率变化。仅为本例假设，披露期与预测期分列。
        </p>
        <p>
          简化模型按正营业利润的 20%
          计税，不含融资流、利息或分红。现金增加额等于自由现金流，固定资产净增额为资本开支减折旧。期末资产减负债和权益须等于零。
        </p>
      </details>
      <h3>DCF 估值过程</h3>
      <p>
        税后经营利润 {fixed(first.earnings)} ＋ 折旧 {first.da} − 资本开支 {first.capex} − 营运资本增加{' '}
        {first.wc} ＝ {fixed(a.fcff)} 亿元
      </p>
      <div className="forecast-bridge">
        {[
          ['企业价值', fixed(a.ev)],
          ['减净债务', '−26.80'],
          ['减少数股权', '−6.80'],
          ['股权价值', fixed(a.equityValue)],
          ['每股 · 元', a.target.toFixed(1)],
        ].map(([label, val]) => (
          <div key={label}>
            <small>{label}</small>
            <b>{val}</b>
          </div>
        ))}
      </div>
      <details>
        <summary>现金流折现与终值</summary>
        <p>
          显性两年现金流现值 {fixed(a.pv1)}、{fixed(a.pv2)} 亿元。2028 年假设税后经营利润增长
          27%，净再投资回落至 2.51 亿元，得到终值期首年现金流 {fixed(a.terminalFlow)} 亿元。
        </p>
        <p>
          终值现值 = {fixed(a.terminalFlow)} ÷（{pct(draft[refs[2]])} − {pct(draft[refs[3]])}）÷（1 +{' '}
          {pct(draft[refs[2]])}）² = {fixed(a.terminal)} 亿元。每股价值按 6 亿股计算。
        </p>
      </details>
      <div className="earn-title">
        <h3>毛利率 × WACC</h3>
        <b aria-live="polite">
          {Number.isFinite(trial.target) ? trial.target.toFixed(1) + ' 元 / 股' : '无法计算'}
        </b>
      </div>
      <table className="forecast-matrix">
        <thead>
          <tr>
            <th>2026E</th>
            {matrix.slice(0, 3).map((m) => (
              <th key={m.rate}>{pct(m.rate)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[0, 3, 6].map((row) => (
            <tr key={row}>
              <th>{pct(matrix[row].margin)}</th>
              {[row, row + 1, row + 2].map((i) => (
                <td key={i}>
                  <button
                    aria-pressed={scenario === i}
                    disabled={!Number.isFinite(matrix[i].target)}
                    aria-label={'毛利率 ' + pct(matrix[i].margin) + ' 折现率 ' + pct(matrix[i].rate)}
                    onClick={() => selectScenario(i)}
                  >
                    {Number.isFinite(matrix[i].target) ? matrix[i].target.toFixed(1) : '—'}
                  </button>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {Number.isFinite(trial.target) && (
          <>
            相对当前试算 {trial.target >= a.target ? '+' : ''}
            {(trial.target - a.target).toFixed(2)} 元。
          </>
        )}
        两年毛利率同步变动 {Number((trial.shock * 100).toFixed(2))} 个百分点，折现率 {pct(trial.rate)}
        。仅作敏感性试算，不修改待审草案。
      </p>
    </section>
  )
}
