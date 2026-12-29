import { lastApproval } from '../review/history.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import { IconFileSpreadsheet, IconLock, IconUpload } from '@tabler/icons-react'
import type { BookProps, Change, Source } from '../api.ts'
import { editValue, matchingFacts } from './edits.ts'
import { readBook, makeCase, exportCopy, modelId, verifyBook } from './xlsx.ts'
import type { Book } from './xlsx.ts'
import { Sheet, display, firstCell, selectRange } from './Sheet.tsx'
import './workbook.css'

function errorText(e: unknown) {
  return e instanceof Error ? e.message : '工作簿解析失败'
}

export function Workbook(props: BookProps) {
  const picker = useRef<HTMLInputElement>(null)
  const [picked, setPicked] = useState<{ previous?: File; current: File }>()
  const file = !props.onFile && picked && picked.previous === props.file ? picked.current : props.file
  const [result, setResult] = useState<{ file: File; book?: Book; error?: string }>()
  const loaded = result?.file === file ? result : undefined
  const book = loaded?.book,
    error = loaded?.error,
    loading = !!file && !loaded
  useEffect(() => {
    if (!file) return
    let active = true
    readBook(file)
      .then((data) => {
        if (active) setResult({ file, book: data })
      })
      .catch((e) => {
        if (active) setResult({ file, error: '无法读取 ' + file.name + ' · ' + errorText(e) })
      })
    return () => {
      active = false
    }
  }, [file])
  return (
    <section className="bk" aria-label="本机工作簿">
      <div className="bk-title">
        <IconFileSpreadsheet />
        <strong>{book?.title ?? '打开本机 Excel 模型'}</strong>
        <span>
          <IconLock size={14} /> 原底稿只读
        </span>
        <input
          ref={picker}
          type="file"
          accept=".xlsx"
          hidden
          onChange={(e) => {
            const item = e.target.files?.[0]
            if (item) {
              if (props.onFile) props.onFile(item)
              else setPicked({ current: item, previous: props.file })
            }
            e.target.value = ''
          }}
        />
        <button onClick={() => picker.current?.click()} disabled={loading}>
          <IconUpload size={15} />
          {book ? '更换文件' : '选择 .xlsx'}
        </button>
      </div>
      {error && (
        <p role="alert" className="bk-alert">
          {error}
        </p>
      )}
      {loading ? (
        <p>正在读取工作表和公式…</p>
      ) : book ? (
        <Desk {...props} book={book} key={modelId(book, props.notice)} />
      ) : (
        <p>选择 10 MB 以内的 .xlsx 文件，在此查看公式、试算并下载确认后的副本。文件仅在本机解析。</p>
      )}
    </section>
  )
}

function Desk({
  book,
  initialSheet,
  notice,
  inspect,
  command,
  onSelection,
  onReply,
  onReview,
  onModel,
  stale,
  onFile,
  onDirty,
  confirmed,
}: BookProps & { book: Book }) {
  const { cells, engine } = book
  const approved = confirmed?.id === modelId(book, notice) ? confirmed : undefined
  const version = approved?.version ?? 'v1.0'
  const base = approved?.inputs ?? book.initial
  const [selected, setSelected] = useState(() => firstCell(book, initialSheet))
  const [previousApproval] = useState(() => lastApproval(makeCase(book, book.goal, [], notice)))
  const [goal, setGoal] = useState(() =>
    previousApproval?.goal && engine.reads.has(previousApproval.goal) ? previousApproval.goal : book.goal,
  )
  const initialized = useRef<string | undefined>(undefined)
  const matches = useMemo(() => (notice ? matchingFacts(cells, notice, base) : []), [cells, notice, base])
  const [draft, setDraft] = useState<Change[]>([])
  const [message, setMessage] = useState('')
  const [text, setText] = useState('')
  const [allowUnknown, setAllowUnknown] = useState(false)
  const [mapping, setMapping] = useState(false)
  const [factIndex, setFactIndex] = useState(0)
  const [previous, setPrevious] = useState('')
  const seen = useRef(command?.id)
  const { refs, ref } = selected
  const single = refs.length === 1 ? refs[0] : ''
  const cell = cells.get(single)
  const fact = notice?.facts[factIndex]
  const unknown = new Set(refs.filter((r) => cells.get(r)?.lock === '期间未识别'))
  const editable = refs.filter((r) => Object.hasOwn(book.initial, r) && (!unknown.has(r) || allowUnknown))
  const model = useMemo(() => makeCase(book, goal, draft, notice), [book, goal, draft, notice])
  const inputs = useMemo(
    () => ({ ...base, ...Object.fromEntries(draft.map((c) => [c.ref, c.after])) }),
    [base, draft],
  )
  const original = useMemo(
    () => (base === book.initial ? book.original : engine.run(base)),
    [engine, base, book],
  )
  const run = useMemo(
    () => (draft.length ? engine.run(inputs) : original),
    [engine, inputs, original, draft.length],
  )
  const changed = useMemo(() => {
    const keys = new Set(draft.map((c) => c.ref))
    for (const key of engine.reads.keys()) if (original.values.get(key) !== run.values.get(key)) keys.add(key)
    return keys
  }, [engine, original, run, draft])
  const broken = [...run.errors.keys()].find((key) => original.values.has(key))
  const check = useMemo(() => verifyBook(book, run, inputs), [book, run, inputs])
  const valid =
    !stale && !check.error && !!goal && original.values.has(goal) && run.values.has(goal) && !broken
  const canSelect = cell?.formula !== undefined && run.values.has(single) && original.values.has(single)

  useEffect(() => {
    onModel?.(makeCase(book, goal, [], notice))
  }, [book, goal, notice?.id])
  useEffect(() => {
    onSelection?.(ref)
  }, [ref])
  useEffect(() => {
    setDraft([])
    setMessage('')
    setMapping(false)
  }, [version])
  useEffect(() => {
    if (notice && onFile && onModel && !approved) return
    if (notice && initialized.current === notice.id) return
    initialized.current = notice?.id
    setFactIndex(0)
    setMapping(false)
    setDraft((old) => {
      const kept = old.filter((c) => !c.sources.some((s) => s.kind === 'fact'))
      if (previousApproval && 'noticeId' in previousApproval && previousApproval.noticeId === notice?.id)
        return kept
      return [...kept, ...matches.filter((m) => !kept.some((c) => c.ref === m.ref))]
    })
  }, [notice?.id, approved?.id])
  useEffect(() => {
    if (inspect) jump(inspect.ref)
  }, [inspect?.id])
  useEffect(() => {
    if (!command || seen.current === command.id) return
    seen.current = command.id
    const q = command.text
    if (/询问|解释|公式|什么|怎样|多少|影响|为何|为什么|[吗呢么？?]/.test(q)) ask()
    else preview(q)
  }, [command?.id])

  function revise(next: Change[]) {
    setDraft(next)
    onDirty?.()
    setMessage('')
  }
  function jump(next: string) {
    try {
      const range = selectRange(book, next)
      if (range.ref === ref) return
      if (range.sheet.name !== selected.sheet.name) setPrevious(ref)
      setSelected(range)
      setAllowUnknown(false)
      setMapping(false)
      setMessage('')
    } catch (e) {
      setMessage(errorText(e))
    }
  }
  function respond(msg: string) {
    setMessage(msg)
    onReply?.(msg)
  }
  function ask() {
    const summary = refs.slice(0, 12).map((key) => {
      const item = cells.get(key)
      const value = item?.formula !== undefined ? run.values.get(key) : (inputs[key] ?? item?.value)
      const formula = item?.formula !== undefined ? '（=' + item.formula + '）' : ''
      return (
        key +
        ' ' +
        (run.errors.get(key) ?? display(value, item)) +
        formula +
        (item?.lock ? ' · ' + item.lock : '')
      )
    })
    const affected = [...new Set(refs.flatMap((key) => engine.feeds.get(key) ?? []))]
    respond(
      summary.join('，') +
        (refs.length > 12 ? ' 等 ' + refs.length + ' 格' : '') +
        '。' +
        (affected.length
          ? '直接影响 ' + affected.slice(0, 8).join('、') + '。'
          : '未发现直接引用此选区的可解析公式。'),
    )
  }
  function preview(command: string, source?: Source) {
    try {
      if (!editable.length) throw new Error('选区中没有可修改的输入。请选预测期数值，实际期和公式受保护。')
      const after =
        source && fact
          ? fact.value
          : editValue(
              command,
              editable.map((key) => cells.get(key)!.label),
            )
      if (!Number.isFinite(after)) throw new Error('无效数值')
      const next = new Map(draft.map((c) => [c.ref, c]))
      for (const key of editable) {
        const item = cells.get(key)!
        const before = base[key] ?? book.initial[key]
        if (before === after) {
          next.delete(key)
          continue
        }
        next.set(key, {
          ref: key,
          label: [item.label, item.period].filter(Boolean).join(' · '),
          before,
          after,
          unit: item.percent ? '%' : source ? fact?.unit : undefined,
          sources: source
            ? [
                source,
                {
                  kind: 'assumption',
                  label: '手动映射',
                  location: key,
                  excerpt:
                    notice?.period +
                    ' ' +
                    fact?.label +
                    ' → ' +
                    (item.period ?? '期间待核对') +
                    ' ' +
                    item.label +
                    '，使用原数值，不换算单位。',
                },
              ]
            : [
                {
                  kind: 'assumption',
                  label: '选区调整',
                  location: ref,
                  excerpt: command,
                },
              ],
        })
      }
      revise([...next.values()])
      setMapping(false)
      setText('')
      respond(
        '已试算 ' +
          editable.length +
          ' 格' +
          (editable.length < refs.length
            ? '，跳过 ' + (refs.length - editable.length) + ' 个受保护或空白单元格'
            : '') +
          '。原文件保持只读。',
      )
    } catch (e) {
      respond(errorText(e))
    }
  }
  function download() {
    if (!approved) return
    try {
      const file = new Blob([new Uint8Array(exportCopy(book, approved.inputs))], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = book.title.replace(/\.xlsx$/i, '') + '-工作副本-' + version + '.xlsx'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e) {
      setMessage(errorText(e))
    }
  }

  return (
    <>
      <div className="bk-info">
        <span>{book.sheets.length} 张工作表</span>
        <span>
          可重算 {engine.reads.size - run.errors.size} / {engine.reads.size} 条公式
        </span>
        {run.errors.size > 0 && (
          <button className="bk-error" onClick={() => jump([...run.errors.keys()][0])}>
            {run.errors.size} 条待核算
          </button>
        )}
        {check.balance === 0 && <span>配平差额 0.00</span>}
        {check.error && (
          <button className="bk-error" onClick={() => check.ref && jump(check.ref)}>
            {check.ref} · {check.error}
          </button>
        )}
        {previous && <button onClick={() => jump(previous)}>返回 {previous}</button>}
      </div>
      <Sheet book={book} selected={selected} run={run} inputs={inputs} changed={changed} jump={jump} />
      <div className="bk-tools">
        {!!notice?.facts.length && (
          <div className="bk-notice">
            {notice.demo ? '演示公告 · ' : ''}
            {notice.name} · {notice.period}　{notice.facts.length} 项事实，{matches.length} 项匹配。
            {draft.some((c) => matches.some((m) => m.ref === c.ref && m.sources[0] === c.sources[0]))
              ? '同期间同单位的唯一匹配已进入预览，请逐项复核。'
              : '选中一个可调整的数值后可手动映射。'}
          </div>
        )}
        <div className="bk-line">
          <span>
            已选 {refs.length} 格 · 可调整 {editable.length} 格
          </span>
          <button onClick={ask}>询问选区</button>
          {canSelect && goal !== single && (
            <button
              onClick={() => {
                setGoal(single)
                onDirty?.()
              }}
            >
              设为重算目标
            </button>
          )}
          {!!notice?.facts.length && (
            <button disabled={!single || !editable.length} onClick={() => setMapping(!mapping)}>
              映射公告
            </button>
          )}
        </div>
        {!!unknown.size && (
          <label className="bk-line">
            <input
              type="checkbox"
              checked={allowUnknown}
              onChange={(e) => setAllowUnknown(e.target.checked)}
            />
            有 {unknown.size} 格期间未识别，我确认这些是预测输入
          </label>
        )}
        {mapping && fact && notice && (
          <div className="bk-map">
            <b>
              {notice.demo ? '演示公告 · ' : ''}
              {notice.name} · {notice.period}
            </b>
            <select
              aria-label="公告事实"
              value={factIndex}
              onChange={(e) => setFactIndex(Number(e.target.value))}
            >
              {notice.facts.map((f, i) => (
                <option value={i} key={i}>
                  {f.label} · {f.unit === '%' ? display(f.value * 100) + '%' : display(f.value) + f.unit}
                </option>
              ))}
            </select>
            <span>
              {fact.source.label} · {fact.source.location}　{fact.source.excerpt}
            </span>
            <div className="bk-line">
              <span>
                请核对期间与单位 · {cell?.period ?? '期间未识别'} {cell?.label} {single}　
                {display(inputs[single], cell)} → {display(fact.value, cell)}（原值写入，不换算）
              </span>
              <button disabled={!editable.length} onClick={() => preview('', fact.source)}>
                确认映射
              </button>
            </div>
          </div>
        )}
        <form
          className="bk-line"
          onSubmit={(e) => {
            e.preventDefault()
            preview(text)
          }}
        >
          <input
            aria-label="修改选区"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="输入数值，或说「把选区改为 91%」"
          />
          <button className="bk-primary" disabled={!text.trim()}>
            预览修改
          </button>
        </form>
        {message && <p role="status">{message}</p>}
        <div className="bk-goal">
          <span>重算目标</span>
          {goal ? (
            <>
              <button onClick={() => jump(goal)}>
                {cells.get(goal)?.label} · {goal}
              </button>
              {draft.length > 0 && <s>{display(original.values.get(goal), cells.get(goal))}</s>}
              <b>{display(run.values.get(goal), cells.get(goal))}</b>
            </>
          ) : (
            <span>选中可重算的公式，设为目标</span>
          )}
        </div>
        {broken && (
          <span className="bk-error">
            {broken} · {run.errors.get(broken)}，请修正输入
          </span>
        )}
        {!!draft.length && (
          <div className="bk-changes">
            {draft.map((c) => (
              <div key={c.ref} className="bk-line">
                <button onClick={() => jump(c.ref)}>
                  {c.label} · {c.ref}
                </button>
                <span>
                  {c.sources[0].kind === 'fact' ? '公告' : '假设'}　{display(c.before, cells.get(c.ref))} →{' '}
                  <b>{display(c.after, cells.get(c.ref))}</b>
                </span>
                <button onClick={() => revise(draft.filter((d) => d.ref !== c.ref))}>撤回</button>
              </div>
            ))}
          </div>
        )}
        <div className="bk-line">
          <span>
            {version} · {draft.length ? '待复核 ' + draft.length + ' 处' : '暂无修改'}
          </span>
          {approved && version !== 'v1.0' && (
            <button title={'下载已确认的 ' + version + '，不含待复核修改'} onClick={download}>
              下载工作副本
            </button>
          )}
          <button
            className="bk-primary"
            disabled={!draft.length || !valid}
            onClick={() => {
              const review = { ...model, baseVersion: version }
              onReview(review)
            }}
          >
            提交复核
          </button>
        </div>
        <details>
          <summary>本机重算范围与限制</summary>
          <p>
            选中单元格，拖动或按 Shift 扩展选区。也可以在公式栏输入 C2:D2
            后按回车定位。仅解析数值、四则运算、乘方、百分比、跨表引用和
            SUM、AVERAGE、MIN、MAX、ROUND、ABS、POWER、NPV。空白引用、数组和不支持的函数均标为待核算。仅显示有数据的行列，日期按底层数字显示。识别实际期、预测期表头，无法识别时须手动确认。
          </p>
          <p>
            修改只保留在当前预览，下载仅包含确认版。待核算公式的原缓存会清除，请在 Excel
            中重新计算并核对。切换文件将丢弃未确认修改。
          </p>
        </details>
      </div>
    </>
  )
}
