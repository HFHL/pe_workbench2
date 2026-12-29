import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { IconArrowUp, IconFileSpreadsheet, IconPaperclip, IconUpload, IconX } from '@tabler/icons-react'
import { useDesk } from './useDesk'
import { maxText } from './readFiles'
import {
  acceptable,
  demoOriginal,
  prepareUpload,
  readDemoOriginal,
  saveIntake,
  sizeLabel,
  snapshotWorkbook,
} from './viewer/originals'
import { wantsStorage } from './intent'
import type { Evidence } from './types'
import { CompanyIcon } from './CompanyIcon'
import { DocIcon } from './Navigation'

export { acceptable }

// Minimum stage times keep the file name, parsed workbook and company legible.
// File access and saving can take longer. Neither is inferred from a timer.
const demoStages = [1750, 2700, 1950, 2400]
const standardStages = [480, 740, 600]
function WorkbookProgress({
  file,
  stage,
  doc,
  saving,
}: {
  file: string
  stage: number
  doc?: Evidence
  saving: boolean
}) {
  const { firms, overlay, state } = useDesk()
  const demo = state.personal && !overlay?.replay
  const model = stage >= 2 ? doc?.imported : undefined
  const existing = !overlay?.replay && model && firms.find((c) => c.name === model.name)
  const action = saving
    ? '保存资料'
    : existing
      ? existing.docs.some((d) => d.ref === doc?.ref)
        ? '沿用记录'
        : '更新资料'
      : model
        ? '加入标的'
        : '识别标的'
  const steps = demo
    ? ['读取文件', '解析表格', '识别标的', model || saving ? action : '保存原件']
    : ['上传文件', '解读模型', action]
  const title =
    stage === 4
      ? '正在保存原件…'
      : stage === 3 && model
        ? '正在准备' + action
        : model
          ? model.name + ' · ' + model.code
          : stage === 0
            ? demo
              ? '正在读取工作簿'
              : '正在上传文件'
            : '正在解读工作簿'
  const detail = model
    ? stage >= 3
      ? model.name + ' · ' + model.method
      : model.method + ' · ' + model.sheets.length + ' 张工作表'
    : demo && stage === 1 && doc?.imported
      ? doc.imported.sheets.length + ' 张工作表 · ' + doc.imported.sheets.slice(0, 3).join('、')
      : file
  const times = demo ? demoStages : standardStages
  return (
    <div className={'workbook-progress' + (demo ? ' demo-upload' : '')} role="status" aria-live="polite">
      <div className="progress-source">
        <div className="progress-icon" key={stage}>
          {model ? (
            <CompanyIcon name={model.name} />
          ) : stage === 0 ? (
            <IconUpload size={21} />
          ) : (
            <IconFileSpreadsheet size={22} />
          )}
        </div>
        <div key={title}>
          <b>{title}</b>
          <small>{detail}</small>
        </div>
      </div>
      <div className="progress-steps">
        {steps.map((label, i) => (
          <span
            key={i}
            style={{ '--step-time': times[i] + 'ms' } as CSSProperties}
            className={i < stage ? 'done' : i === stage ? 'running' : ''}
          >
            <i />
            {label}
          </span>
        ))}
      </div>
    </div>
  )
}

export function Intake() {
  const { state, overlay, receive, privateRequest, finishReplay, storeOnly, selected, route } = useDesk()
  const deliverBatch = useRef(receive)
  deliverBatch.current = receive
  const [paste, setPaste] = useState('')
  const [message, setMessage] = useState(overlay?.text ?? '')
  const [uploads, setUploads] = useState<Evidence[]>([])
  const [error, setError] = useState('')
  const [canRecover, offerRecovery] = useState(false)
  const [busy, setBusy] = useState(!!overlay?.files?.length)
  const [pending, submitBatch] = useState<{ text: string; files: Evidence[] }>()
  const input = useRef<HTMLInputElement>(null)
  const staged = useRef(new Map<string, File>())
  const started = useRef(false)
  const only = !!route.talking && storeOnly
  const extra = route.talking ? selected.length : 0
  const replay = overlay?.replay
  const file =
    overlay?.auto && overlay.files?.length === 1 && !overlay.text?.trim() && !extra
      ? overlay.files[0]
      : undefined
  const workbook = replay ?? pending?.files.find((d) => d.imported)
  const preview = workbook?.name ?? (file && /[.]xlsx$/i.test(file.name) ? file.name : undefined)
  const [stage, setStage] = useState(0)
  const demo = state.personal && !replay
  const times = demo ? demoStages : standardStages
  // Use the same steps for an automatic upload and a confirmed question.
  // A preview never delivers files. Closing the dialog cancels the remaining steps.
  const processing = !!preview && (busy || !!pending || !!replay) && !error
  const waitingForFile = (stage === 1 && busy) || (stage >= 2 && !workbook?.imported)
  useEffect(() => {
    if (!processing || stage >= times.length || waitingForFile) return
    const timer = window.setTimeout(() => setStage(stage + 1), times[stage])
    return () => window.clearTimeout(timer)
  }, [stage, processing, waitingForFile, times])
  async function load(files: File[], first = false) {
    if (!files.length) return
    if (files.length + uploads.length > 12) {
      setError('一次可以读取 12 份文件。请分批添加，我会接着上次的内容整理。')
      setBusy(false)
      return
    }
    setBusy(true)
    setError('')
    offerRecovery(false)
    const messages: string[] = []
    const result: Evidence[] = []
    for (const file of files) {
      try {
        const snapshot = await snapshotWorkbook(file)
        const evidence = await prepareUpload(snapshot)
        staged.current.set(evidence.original!.id, snapshot)
        result.push(evidence)
      } catch (e) {
        const saved = demoOriginal()
        // A filename only offers an explicit choice. It never authenticates a version.
        if (saved && files.length === 1 && !uploads.length && file.name === saved.name) offerRecovery(true)
        messages.push(file.name + ' · ' + (e instanceof Error ? e.message : '文件无法读取'))
      }
    }
    setUploads((old) => [...old, ...result])
    setError(messages.join('\n'))
    setBusy(false)
    if (first && !messages.length && !message.trim() && !extra) submitBatch({ text: '', files: result })
  }
  async function recover() {
    setStage(0)
    setBusy(true)
    setError('')
    offerRecovery(false)
    try {
      const copy = await readDemoOriginal()
      await load([copy], !!overlay?.auto && !paste.trim())
    } catch {
      setBusy(false)
      setError('本机留存的原表未能读取或校验，请重新选择文件。')
    }
  }
  useEffect(() => {
    if (started.current || !overlay?.files?.length) return
    started.current = true
    void load(overlay.files, overlay.auto)
  }, [])
  useEffect(() => {
    if (processing && stage < times.length && !(stage >= 2 && !workbook?.imported)) return
    if (replay?.imported) finishReplay(replay.imported.name)
    if (!pending || privateRequest(pending.text)) return
    const saving = new AbortController()
    const files = new Map<string, File>()
    for (const doc of pending.files) {
      const id = doc.original?.id
      if (id && staged.current.has(id)) files.set(id, staged.current.get(id)!)
    }
    // No presentation delay after committing the file. Until this point
    // closing the dialog can still abort the upload without leaving a copy.
    saveIntake(files, saving.signal).then(
      () => {
        if (!saving.signal.aborted) deliverBatch.current(pending.text, pending.files, overlay?.previousId)
      },
      () => {
        if (saving.signal.aborted) return
        setError('原件未能保存，请检查浏览器的可用空间与存储权限后重试。')
        submitBatch(undefined)
      },
    )
    return () => saving.abort()
  }, [pending, stage])
  async function submit(save: boolean) {
    const text = paste.trim()
    const batch = [...uploads]
    if (text.length > maxText) {
      setBusy(true)
      try {
        const file = new File([paste], '粘贴原文 · ' + text.slice(0, 18) + '.txt', { type: 'text/plain' })
        const doc = await prepareUpload(file)
        staged.current.set(doc.original!.id, file)
        batch.push(doc)
      } catch (e) {
        setError(e instanceof Error ? e.message : '原文读取失败')
        return
      } finally {
        setBusy(false)
      }
    } else if (text)
      batch.push({
        type: 'local',
        local: true,
        name: '摘录 · ' + text.split(/[\r\n，。：]/)[0].slice(0, 22),
        location: '粘贴的原文',
        text,
        takeaway: '直接粘贴的文本，请核对来源。',
      })
    if (!batch.length && !extra) return
    const question = save ? '只保存资料' : message
    setError('')
    setStage(0)
    submitBatch({ text: question, files: batch })
  }
  if (processing && (stage < 3 || (demo && workbook?.imported)))
    return (
      <WorkbookProgress
        file={preview}
        stage={stage}
        doc={workbook}
        saving={!replay && (only || wantsStorage(pending?.text ?? ''))}
      />
    )
  if (pending || (overlay?.auto && busy && !uploads.length))
    return (
      <div className="intake-reading" role="status">
        <IconPaperclip />
        {pending ? '正在保存原件…' : '正在本机读取文件…'}
      </div>
    )
  return (
    <form
      className="standard-form intake"
      onSubmit={(e) => {
        e.preventDefault()
        submit(only)
      }}
    >
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {canRecover && !busy && (
        <button type="button" className="outline" onClick={recover}>
          使用本机留存的腾讯原表
        </button>
      )}
      <input
        ref={input}
        hidden
        type="file"
        multiple
        accept={acceptable}
        onChange={(e) => {
          void load(Array.from(e.currentTarget.files ?? []))
          e.currentTarget.value = ''
        }}
      />
      <button
        type="button"
        className="dropzone"
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          if (!busy) void load(Array.from(e.dataTransfer.files))
        }}
      >
        <IconUpload />
        {busy ? '正在本机提取文字…' : '选择文件，或拖到这里'}
        <small>PDF、DOCX、XLSX、CSV、TSV、文本、图片、音视频 · 每份最多 50 MB</small>
      </button>
      {!!uploads.length && (
        <div className="samples">
          {uploads.map((d, i) => (
            <div key={i} className="row-between">
              <DocIcon doc={d} />
              <span>
                {d.name} · {d.original ? sizeLabel(d.original.size) : d.text.length + ' 字'}
              </span>
              <button
                type="button"
                aria-label={'移除 ' + d.name}
                className="icon-btn"
                onClick={() => setUploads((all) => all.filter((_, index) => index !== i))}
              >
                <IconX size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
      <label>
        粘贴原文
        <textarea
          aria-label="粘贴原文"
          placeholder="把电话会纪要、财报段落或笔记贴在这里…"
          rows={5}
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
        />
      </label>
      {!only && (
        <label>
          想了解什么？（选填）
          <textarea
            rows={2}
            placeholder="不填也可以，我会结合之前的讨论来整理"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={800}
          />
        </label>
      )}
      <p className="small">
        原件保存在当前浏览器。助理仅检索提取的文字，超过 10 MB 的文件仅供查看。
        {extra ? '另有 ' + extra + ' 份已选资料。' : ''}
      </p>
      <div className="form-actions">
        {!only && !wantsStorage(message) && (
          <button
            type="button"
            className="plain"
            disabled={busy || (!uploads.length && !paste.trim())}
            onClick={() => submit(true)}
          >
            只存资料
          </button>
        )}
        <button className="primary" disabled={busy || (!uploads.length && !paste.trim())}>
          {only || wantsStorage(message) ? '保存资料' : '交给助理'}
          <IconArrowUp size={16} />
        </button>
      </div>
    </form>
  )
}
