import { useEffect, useRef, useState } from 'react'
import { IconChevronLeft, IconChevronRight, IconMinus, IconPlus, IconSearch } from '@tabler/icons-react'
import type { PDFViewer, EventBus } from 'pdfjs-dist/web/pdf_viewer.mjs'
import 'pdfjs-dist/web/pdf_viewer.css'
import { Loading, Unavailable } from './OriginalView'

export default function PdfFile({ file, initial }: { file: File; initial: number }) {
  const frame = useRef<HTMLDivElement>(null)
  const api = useRef<{ view: PDFViewer; bus: EventBus } | undefined>(undefined)
  const [page, current] = useState(initial)
  const [total, count] = useState(0)
  const [error, fail] = useState(false)
  const [zoom, scale] = useState(100)
  const [query, changeQuery] = useState('')
  const [matches, result] = useState('')
  useEffect(() => {
    const container = frame.current!
    const ac = new AbortController()
    let job: import('pdfjs-dist').PDFDocumentLoadingTask | undefined
    let observer: ResizeObserver | undefined
    async function init() {
      const pdf = await import('pdfjs-dist')
      const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
      pdf.GlobalWorkerOptions.workerSrc = worker
      const { EventBus, PDFLinkService, PDFViewer, PDFFindController } = await import(
        'pdfjs-dist/web/pdf_viewer.mjs'
      )
      const data = await file.arrayBuffer()
      if (ac.signal.aborted) return
      const base = import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : '/pdfjs/'
      job = pdf.getDocument({
        data,
        isEvalSupported: false,
        iccUrl: base + 'iccs/',
        cMapUrl: base + 'cmaps/',
        cMapPacked: true,
        standardFontDataUrl: base + 'standard_fonts/',
        wasmUrl: base + 'wasm/',
      })
      const doc = await job.promise
      if (ac.signal.aborted) return
      const bus = new EventBus()
      const linkService = new PDFLinkService({ eventBus: bus })
      const findController = new PDFFindController({ linkService, eventBus: bus })
      const options = {
        container,
        linkService,
        findController,
        eventBus: bus,
        abortSignal: ac.signal,
        annotationMode: pdf.AnnotationMode.DISABLE,
      }
      const view = new PDFViewer(options)
      api.current = { view, bus }
      linkService.setViewer(view)
      linkService.setDocument(doc)
      bus.on('pagesinit', () => {
        if (ac.signal.aborted) return
        count(doc.numPages)
        view.currentScaleValue = 'page-width'
        view.currentPageNumber = Math.min(initial, doc.numPages)
        observer = new ResizeObserver(() => {
          if (view.currentScaleValue === 'page-width') view.currentScaleValue = 'page-width'
        })
        observer.observe(container)
      })
      bus.on('pagechanging', ({ pageNumber }: { pageNumber: number }) => current(pageNumber))
      bus.on('scalechanging', ({ scale: value }: { scale: number }) => scale(Math.round(value * 100)))
      bus.on('pagerendered', ({ error }: { error?: Error }) => {
        if (error && !ac.signal.aborted) fail(true)
      })
      function update({ matchesCount: m }: { matchesCount?: { current: number; total: number } }) {
        if (m) result(m.current + ' / ' + m.total)
      }
      bus.on('updatefindmatchescount', update)
      bus.on('updatefindcontrolstate', update)
      view.setDocument(doc)
    }
    init().catch(() => {
      if (!ac.signal.aborted) fail(true)
    })
    return () => {
      observer?.disconnect()
      api.current?.view.setDocument(null!)
      api.current = undefined
      ac.abort()
      void job?.destroy().catch(() => {})
    }
  }, [file, initial])
  function find(text: string, again = false, previous = false) {
    changeQuery(text)
    api.current?.bus.dispatch('find', {
      source: frame.current,
      type: again ? 'again' : '',
      query: text,
      highlightAll: true,
      findPrevious: previous,
      caseSensitive: false,
      entireWord: false,
      matchDiacritics: false,
    })
  }
  function go(n: number) {
    if (api.current && Number.isInteger(n) && n >= 1 && n <= total) api.current.view.currentPageNumber = n
  }
  function zoomTo(value?: number) {
    const view = api.current?.view
    if (!view) return
    if (value) view.currentScale = Math.min(5, Math.max(0.25, value / 100))
    else view.currentScaleValue = 'page-width'
  }
  return (
    <div className="pdf-reader">
      {total > 0 && !error && (
        <div className="viewer-tools">
          <button aria-label="上一页" disabled={page === 1} onClick={() => go(page - 1)}>
            <IconChevronLeft size={16} />
          </button>
          <input
            className="pdf-number"
            aria-label="跳转页码"
            inputMode="numeric"
            key={page}
            defaultValue={page}
            onBlur={(e) => {
              go(Number(e.target.value))
              e.target.value = String(api.current?.view.currentPageNumber ?? page)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
          />
          <span>/ {total}</span>
          <button aria-label="下一页" disabled={page === total} onClick={() => go(page + 1)}>
            <IconChevronRight size={16} />
          </button>
          <i />
          <button aria-label="缩小" onClick={() => zoomTo(zoom / 1.2)}>
            <IconMinus size={16} />
          </button>
          <button title="适合宽度" aria-label="适合宽度" onClick={() => zoomTo()}>
            {zoom}%
          </button>
          <button aria-label="放大" onClick={() => zoomTo(zoom * 1.2)}>
            <IconPlus size={16} />
          </button>
          <label className="pdf-find">
            <IconSearch size={15} />
            <input
              type="search"
              aria-label="搜索 PDF"
              placeholder="搜索文档"
              value={query}
              onChange={(e) => find(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') find(query, true, e.shiftKey)
              }}
            />
            {query && <span>{matches}</span>}
          </label>
        </div>
      )}
      <div className="pdf-body">
        {error ? <Unavailable /> : !total && <Loading />}
        <div ref={frame} className="pdf-container" hidden={error}>
          <div className="pdfViewer" />
        </div>
      </div>
    </div>
  )
}
