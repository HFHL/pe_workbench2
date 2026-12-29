import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  IconArrowLeft,
  IconArrowUpRight,
  IconCheck,
  IconChevronDown,
  IconLock,
  IconRestore,
} from '@tabler/icons-react'
import type { Change, Result, ReviewProps, Source } from '../api'
import {
  amount,
  outputAmount,
  priceOf,
  targetLabel,
  batchFor,
  batchStatus,
  compare,
  decide,
  head,
  keyFor,
  latest,
  openReview,
  preview,
  restored,
  version,
} from './history'
import './review.css'

type Locate = Pick<ReviewProps, 'onSource' | 'onInspect'>

function Sources({ sources, onSource }: { sources: Source[]; onSource: Locate['onSource'] }) {
  return (
    <div className="mr-sources">
      {(['fact', 'assumption'] as const).map((kind) =>
        sources
          .filter((s) => s.kind === kind)
          .map((s, i) => (
            <button key={kind + i} onClick={() => onSource(s)}>
              <b className={kind}>{kind === 'fact' ? '事实' : '待验证假设'}</b>
              <span>{s.excerpt}</span>
              <small>
                {s.label} · {s.location} <IconArrowUpRight size={14} />
              </small>
            </button>
          )),
      )}
      {!sources.length && <p>未提供来源</p>}
    </div>
  )
}

function ChangeRow({
  change,
  checked,
  toggle,
  expanded,
  onInspect,
  onSource,
}: Locate & {
  change: Change
  checked?: boolean
  toggle?: () => void
  expanded?: boolean
}) {
  const [open, setOpen] = useState(!!expanded)
  return (
    <div className="mr-row">
      <div className="mr-line">
        {toggle && <input type="checkbox" aria-label={change.label} checked={checked} onChange={toggle} />}
        <button className="mr-cell" onClick={() => onInspect(change.ref)}>
          {change.ref}
        </button>
        <button className="mr-item" aria-expanded={open} onClick={() => setOpen(!open)}>
          <strong>
            {change.label}
            {toggle && change.optional ? ' · 可选情景' : ''}
          </strong>
          <span>
            {amount(change.before, change.unit)} → <b>{amount(change.after, change.unit)}</b>
          </span>
          <IconChevronDown size={15} />
        </button>
      </div>
      {open && <Sources sources={change.sources} onSource={onSource} />}
    </div>
  )
}

function Outputs({
  before,
  after,
  currency,
  onInspect,
}: Pick<Locate, 'onInspect'> & {
  before?: Result
  after: Result
  currency: string
}) {
  const previous = new Map(before?.outputs.map((o) => [o.ref, o]))
  return (
    <div className="mr-calc">
      <div className="mr-split">
        {after.target !== undefined && (
          <strong>
            {targetLabel(currency)}　
            {before?.target !== undefined && <>{priceOf(before.target, currency)} → </>}
            <b>{priceOf(after.target, currency)}</b>
          </strong>
        )}
        <span>{after.balance === undefined ? '未提供三表差额' : '三表差额 ' + after.balance.toFixed(2)}</span>
      </div>
      {after.outputs.map((o) => {
        const old = previous.get(o.ref)
        return (
          <div className="mr-line" key={o.ref}>
            <button className="mr-cell" onClick={() => onInspect(o.ref)}>
              {o.ref}
            </button>
            <span>{o.label}</span>
            <span className="mr-number">
              {old && outputAmount(old.value, old.unit) + ' → '}
              <b>{outputAmount(o.value, o.unit)}</b>
            </span>
          </div>
        )
      })}
    </div>
  )
}

export function ModelReview(props: ReviewProps) {
  // Scope transient selection, confirmation and errors to this one proposal.
  return <ReviewPanel key={keyFor(props.model) + batchFor(props.model) + props.initialVersion} {...props} />
}

function ReviewPanel({ model, initialVersion, onSource, onInspect, onInputs, onDone }: ReviewProps) {
  const [review, setReview] = useState(() => openReview(model))
  const [refs, setRefs] = useState(() => model.changes.filter((c) => !c.optional).map((c) => c.ref))
  const [index, pick] = useState<number | undefined>(() => {
    const i = review.versions.findIndex((_, j) => version(j) === initialVersion)
    return i < 0 ? head(review) : i
  })
  const [retry, setRetry] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = useRef(false)
  const current = head(review)
  const comparing = index !== undefined && index !== current
  const status = batchStatus(model, review)
  const stale = !!model.baseVersion && model.baseVersion !== version(current)
  const pending = !stale && !comparing && !!model.changes.length && (status === 'pending' || retry)
  const events = review.events.filter((e) => 'restore' in e || e.accepted.length)
  const selected = comparing ? index : current
  const base = useMemo(() => restored(model, review, selected), [model, review, selected])
  const trial = useMemo(
    () => (pending ? preview(model, review, refs) : comparing ? restored(model, review, current) : base),
    [model, review, current, refs, pending, comparing, base],
  )
  const locate = { onInspect, onSource }

  useLayoutEffect(() => {
    active.current = true
    function changed(event: StorageEvent) {
      if (!event.key || event.key === review.key) setError('模型历史已更新，请返回模型并重新打开审批。')
    }
    window.addEventListener('storage', changed)
    return () => {
      active.current = false
      window.removeEventListener('storage', changed)
    }
  }, [review.key])

  async function submit(action: Parameters<typeof decide>[2]) {
    setBusy(true)
    try {
      const next = await decide(model, review, action, () => active.current)
      if (!active.current) return
      setReview(next)
      setRetry(false)
      pick(undefined)
      setConfirming(false)
      if (!('reject' in action)) {
        const { inputs, version } = latest(model)
        onInputs(inputs, version)
      }
    } catch (e) {
      if (active.current) setError((e as Error).message)
    } finally {
      if (active.current) setBusy(false)
    }
  }

  const blocked = busy || !!error || !!review.error
  const diff = comparing ? compare(model, review, index) : []
  const visibleVersion = version(selected)
  const currentVersion = version(current)

  return (
    <div className="model-review">
      <div className="mr-split">
        <div>
          <h3>
            {model.name} · {model.period}　模型审批
          </h3>
          <small>
            {model.demo ? '演示 · ' : ''}
            {model.title} · 当前 {currentVersion}
          </small>
        </div>
        <button className="outline" onClick={onDone}>
          <IconArrowLeft size={15} />
          返回模型
        </button>
      </div>
      <div className="mr-timeline" aria-label="模型版本">
        {review.versions.map((_, i) => {
          const event = events[i - 1]
          return (
            <button
              key={i}
              aria-label={version(i)}
              aria-pressed={selected === i}
              disabled={busy}
              onClick={() => {
                pick(i)
                setConfirming(false)
              }}
            >
              <strong>
                {!i ? <IconLock size={14} /> : i === current ? <IconCheck size={14} /> : null}
                {version(i)}
              </strong>
              <small>
                {!event
                  ? '原底稿 · 只读'
                  : 'restore' in event
                    ? '回滚自 ' + version(event.restore)
                    : '人工确认'}
              </small>
              {event && (
                <time title={new Date(event.date).toLocaleString()}>
                  {new Date(event.date).toLocaleDateString('zh-CN')}
                </time>
              )}
            </button>
          )
        })}
      </div>
      {(review.error || error) && (
        <p className="mr-alert" role="alert">
          {review.error || error}
        </p>
      )}
      {stale && status === 'pending' && !!model.changes.length && !comparing && (
        <p>原建议基于 {model.baseVersion}，请返回模型重新生成。</p>
      )}
      {comparing ? (
        <>
          <div className="mr-split">
            <h3>
              版本对比　{visibleVersion} → {currentVersion}
            </h3>
            <button
              className="mr-link"
              onClick={() => {
                pick(undefined)
                setConfirming(false)
              }}
            >
              回到当前版
            </button>
          </div>
          {!diff.length && <p>两版输入相同。</p>}
          {diff.map((c) => (
            <ChangeRow key={index + c.ref} change={c} {...locate} />
          ))}
        </>
      ) : pending ? (
        <>
          <div className="mr-split">
            <h3>
              输入建议　{refs.length} / {model.changes.length}
            </h3>
            <small>点击指标看依据，点击单元格定位</small>
          </div>
          <div className="mr-group">
            {model.changes.map((c, i) => (
              <ChangeRow
                key={c.ref + i}
                change={c}
                expanded={i === 0}
                checked={refs.includes(c.ref)}
                {...locate}
                toggle={() =>
                  !busy &&
                  setRefs((prev) =>
                    prev.includes(c.ref) ? prev.filter((r) => r !== c.ref) : [...prev, c.ref],
                  )
                }
              />
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="mr-split" role="status">
            <strong>
              {status === 'rejected'
                ? '已拒绝本批，模型未变'
                : current
                  ? '已保存 · ' + currentVersion
                  : '原底稿只读'}
            </strong>
            {status === 'rejected' && !stale && (
              <button className="mr-link" onClick={() => setRetry(true)}>
                重新审阅
              </button>
            )}
          </div>
          {!!review.versions[current].size && (
            <div className="mr-group">
              {[...review.versions[current].values()].map((c, i) => (
                <ChangeRow key={current + c.ref} change={c} expanded={i === 0} {...locate} />
              ))}
            </div>
          )}
        </>
      )}
      {trial.error || (base.error && comparing) ? (
        <p className="mr-alert" role="alert">
          {trial.error || base.error}
        </p>
      ) : (
        <>
          <h3>{pending ? '勾选项重算' : comparing ? '公式结果对比' : '当前公式结果'}</h3>
          <Outputs
            before={pending || comparing ? base.result : undefined}
            after={trial.result}
            currency={model.currency}
            onInspect={onInspect}
          />
        </>
      )}
      {!!review.events.length && (
        <details className="mr-log">
          <summary>审批记录 · {review.events.length}</summary>
          {review.events
            .map((e, i) => (
              <div key={i}>
                <p>
                  {new Date(e.date).toLocaleString('zh-CN')}　
                  {'restore' in e
                    ? '回滚至 ' + version(e.restore)
                    : e.accepted.length
                      ? '采纳 ' + e.accepted.length + ' 项'
                      : '拒绝本批'}
                </p>
                {'changes' in e &&
                  e.changes.map((c, j) => (
                    <details key={j}>
                      <summary>
                        {e.accepted.includes(c.ref) ? '已采纳' : '未采纳'} · {c.label} · {c.ref}　
                        {amount(c.before, c.unit)} → {amount(c.after, c.unit)}
                      </summary>
                      <Sources sources={c.sources} onSource={onSource} />
                    </details>
                  ))}
              </div>
            ))
            .reverse()}
        </details>
      )}
      {pending && (
        <div className="mr-actions">
          <small>仅保存勾选项，其余建议不采纳。原文件不变。</small>
          <button className="outline" disabled={blocked || stale} onClick={() => submit({ reject: true })}>
            拒绝本批
          </button>
          <button
            className="primary"
            disabled={blocked || !!trial.error}
            onClick={() => submit({ accept: refs })}
          >
            <IconCheck size={16} />
            确认替换 {refs.length} 项
          </button>
        </div>
      )}
      {comparing && (
        <div className="mr-actions">
          <small>
            将 {visibleVersion} 保存为 {version(current + 1)}，保留全部历史。
          </small>
          {confirming && (
            <button className="outline" onClick={() => setConfirming(false)}>
              取消
            </button>
          )}
          <button
            className="primary"
            disabled={blocked || !!base.error}
            onClick={() => (confirming ? submit({ restore: index }) : setConfirming(true))}
          >
            <IconRestore size={16} />
            {confirming ? '确认回滚' : '回滚至 ' + visibleVersion}
          </button>
        </div>
      )}
    </div>
  )
}
