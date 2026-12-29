import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { IconDownload, IconMaximize, IconMinimize, IconPaperclip } from '@tabler/icons-react'
import { sourceLabel } from '../companyModels'
import type { Evidence, Original } from '../types'
import { useDesk } from '../useDesk'
import { extension, originalLabel, originalsFor, readOriginal, restoreOriginal } from './originals'

const PdfFile = lazy(() => import('./PdfFile'))
const ExcelFile = lazy(() => import('./ExcelFile'))
const GridFile = lazy(() => import('./GridFile'))

export function materialLabel(d: Evidence) {
  const originals = originalsFor(d)
  if (originals.length) return originals.map((f) => extension(f.name).toUpperCase()).join(' / ') + ' 原件'
  if (d.sample) return '演示摘录'
  if (d.location === '粘贴的原文') return '粘贴原文'
  if (d.filename) return '本机资料'
  return sourceLabel(d)
}

export function OriginalView({
  doc,
  children,
  modelTitle,
  initialAt,
}: {
  doc: Evidence
  children?: ReactNode
  modelTitle?: ReactNode
  initialAt?: string | number
}) {
  const list = originalsFor(doc)
  const [index, select] = useState(0)
  const [wide, expand] = useState(false)
  const [excerpt, showExcerpt] = useState(false)
  const [file, load] = useState<File>()
  const [url, setUrl] = useState('')
  const [error, fail] = useState('')
  const [missing, setMissing] = useState(false)
  const [reading, busy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const original = list[index]
  const legacy = !!(doc.local && doc.filename && doc.ref)
  const key = original?.id
  useEffect(() => {
    if (!key && !legacy) return
    const ac = new AbortController()
    readOriginal(doc, original, ac.signal).then(
      (result) => {
        if (ac.signal.aborted) return
        if (result) load(result)
        else setMissing(true)
      },
      () => {
        if (!ac.signal.aborted) fail('无法读取原件，请检查本机服务或浏览器存储权限。')
      },
    )
    return () => ac.abort()
  }, [key, legacy, doc.ref])
  useEffect(() => {
    if (!file) return
    const href = URL.createObjectURL(file)
    setUrl(href)
    return () => URL.revokeObjectURL(href)
  }, [file])
  useEffect(() => {
    if (!wide) return
    function close(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        expand(false)
      }
    }
    window.addEventListener('keydown', close, true)
    return () => window.removeEventListener('keydown', close, true)
  }, [wide])
  async function restore(selected: File) {
    busy(true)
    try {
      await restoreOriginal(doc, original, selected)
      setMissing(false)
      fail('')
      load(selected)
    } catch (e) {
      fail(e instanceof Error ? e.message : '原件保存失败')
    } finally {
      busy(false)
    }
  }
  if (!original && !legacy) {
    const reference = doc.sample
      ? '演示资料，仅有摘录。'
      : doc.snapshot && doc.ref?.includes('-snapshot-')
        ? '仅有资料摘录，未关联原文件。'
        : ''
    return (
      <>
        {reference && <div className="original-message">{reference}</div>}
        {children}
      </>
    )
  }
  const name = original?.name ?? doc.filename!
  return (
    <div className={'original-panel' + (wide ? ' enlarged' : '')}>
      <div className="original-bar">
        <div className="original-title">
          {modelTitle ??
            (list.length > 1 ? (
              <select
                aria-label="切换关联原件"
                value={index}
                onChange={(e) => {
                  load(undefined)
                  setUrl('')
                  setMissing(false)
                  fail('')
                  select(Number(e.target.value))
                  showExcerpt(false)
                }}
              >
                {list.map((f, i) => (
                  <option key={f.id} value={i}>
                    {f.name}
                  </option>
                ))}
              </select>
            ) : (
              <strong title={name}>{name}</strong>
            ))}
          {file && <small>{originalLabel(original ?? file)}</small>}
        </div>
        {file && !modelTitle && (
          <div className="segmented">
            <button aria-pressed={!excerpt} onClick={() => showExcerpt(false)}>
              原件
            </button>
            <button aria-pressed={excerpt} onClick={() => showExcerpt(true)}>
              {doc.text ? '摘录与引用' : '引用记录'}
            </button>
          </div>
        )}
        {url && (
          <a
            href={url}
            download={name}
            role="button"
            className="icon-btn"
            aria-label="下载原件"
            title="下载原件"
          >
            <IconDownload size={18} />
          </a>
        )}
        <button
          className="icon-btn"
          aria-label={wide ? '退出全屏' : '全屏阅读'}
          title={wide ? '退出全屏' : '全屏阅读'}
          onClick={() => expand(!wide)}
        >
          {wide ? <IconMinimize size={17} /> : <IconMaximize size={17} />}
        </button>
      </div>
      {missing && (
        <div className="original-message">
          <span>
            {original ? '本机找不到原件。' : '此记录只保存了摘录。'}
            {!original && !doc.ref?.startsWith('workbook-') && '补充时仅能核对文件名和摘录，请确认版本。'}
          </span>
          <input
            hidden
            type="file"
            ref={input}
            accept={'.' + extension(name)}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void restore(f)
              e.target.value = ''
            }}
          />
          <button disabled={reading} className="text-link" onClick={() => input.current?.click()}>
            <IconPaperclip size={15} />
            补充原件
          </button>
        </div>
      )}
      {error && (
        <div role="alert" className="original-message">
          {error}
        </div>
      )}
      {((!file && (missing || error)) || excerpt) && children}
      {(file || (!missing && !error)) && (
        <div className="original-viewport raw-source" hidden={excerpt}>
          <Suspense fallback={<Loading />}>
            {file && url ? (
              <Preview
                file={file}
                url={url}
                doc={doc}
                name={name}
                at={index === 0 ? (initialAt ?? original?.at) : original?.at}
                model={!!modelTitle}
              />
            ) : (
              <Loading />
            )}
          </Suspense>
        </div>
      )}
    </div>
  )
}

export const Loading = () => (
  <div className="reader-notice" role="status">
    正在打开原件…
  </div>
)
export const Unavailable = () => (
  <div className="reader-notice" role="alert">
    无法预览这份文件。请下载原件，用本机应用打开。
  </div>
)

function Preview({
  doc,
  file,
  name,
  url,
  at,
  model,
}: {
  doc: Evidence
  file: File
  name: string
  url: string
  at?: Original['at']
  model: boolean
}) {
  const ext = extension(name)
  const [error, fail] = useState(false)
  const [text, show] = useState<string>()
  useEffect(() => {
    if (['txt', 'md', 'srt', 'vtt'].includes(ext)) file.text().then(show, () => fail(true))
  }, [ext, file])
  if (error) return <Unavailable />
  if (ext === 'pdf') return <PdfFile file={file} initial={typeof at === 'number' ? at : 1} />
  if (ext === 'docx') return <WordFile file={file} doc={doc} />
  if (ext === 'xlsx')
    return <ExcelFile file={file} doc={doc} model={model} at={typeof at === 'string' ? at : undefined} />
  if (['csv', 'tsv'].includes(ext))
    return <GridFile doc={doc} file={file} ext={ext} at={typeof at === 'string' ? at : undefined} />
  if (['txt', 'md', 'srt', 'vtt'].includes(ext))
    return text === undefined ? <Loading /> : <pre className="viewer-text">{text}</pre>
  const props = { src: url, onError: () => fail(true) }
  return (
    <div className="viewer-media">
      {['mp4', 'webm'].includes(ext) ? (
        <video controls {...props} />
      ) : ['mp3', 'wav', 'm4a'].includes(ext) ? (
        <audio controls {...props} />
      ) : (
        <img alt={name} {...props} />
      )}
    </div>
  )
}

function WordFile({ file, doc }: { file: File; doc: Evidence }) {
  const { focus } = useDesk()
  const frame = useRef<HTMLIFrameElement>(null)
  const [state, set] = useState('loading')
  useEffect(() => {
    let closed = false
    const inner = frame.current!.contentDocument!
    function capture() {
      const text = inner.getSelection()?.toString().trim()
      focus.setReading(text ? { source: doc, text } : undefined)
    }
    async function render() {
      const { renderAsync } = await import('docx-preview')
      const { checkArchive } = await import('./office')
      const data = await file.arrayBuffer()
      checkArchive(data)
      if (closed) return
      await renderAsync(data, inner.body, inner.head, {
        useBase64URL: true,
        renderAltChunks: false,
        ignoreLastRenderedPageBreak: false,
      })
      if (!closed) set('done')
    }
    inner.head.innerHTML =
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data: blob:"><style>body{margin:0;background:#eee}.docx-wrapper{align-items:safe center!important}</style>'
    const prevent = (e: Event) => e.preventDefault()
    inner.addEventListener('click', prevent)
    inner.addEventListener('selectionchange', capture)
    render().catch(() => {
      if (!closed) set('failed')
    })
    return () => {
      closed = true
      inner.removeEventListener('selectionchange', capture)
      inner.removeEventListener('click', prevent)
    }
  }, [file])
  return (
    <>
      {state === 'loading' ? <Loading /> : state === 'failed' ? <Unavailable /> : null}
      <iframe
        title="Word 原件"
        sandbox="allow-same-origin"
        ref={frame}
        className="viewer-word"
        hidden={state !== 'done'}
      />
    </>
  )
}
