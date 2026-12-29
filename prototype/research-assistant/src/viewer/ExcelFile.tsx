import { lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { IconMinus, IconPlus } from '@tabler/icons-react'
import {
  XlsxViewer,
  useXlsxViewerController,
  setWasmSource,
  type XlsxDisplayedCell,
  type XlsxSheetData,
} from '@extend-ai/react-xlsx'
import wasm from '@extend-ai/react-xlsx/duke_sheets_wasm_bg.wasm?url'
import type { Evidence } from '../types'
import { useDesk } from '../useDesk'
import { cellReading } from '../workFocus'
import { checkArchive } from './office'
import { Loading, Unavailable } from './OriginalView'
import { chartRenderer, position, savedText, textResults } from './workbookView'

setWasmSource(wasm)
const GridFile = lazy(() => import('./GridFile'))
type Props = { file: File; doc: Evidence; at?: string; model: boolean }
export default function ExcelFile(props: Props) {
  const [data, load] = useState<ArrayBuffer>()
  const [error, fail] = useState(false)
  useEffect(() => {
    let cancelled = false
    props.file
      .arrayBuffer()
      .then((bytes) => {
        if (cancelled) return
        checkArchive(bytes)
        load(bytes)
      })
      .catch(() => {
        if (!cancelled) fail(true)
      })
    return () => {
      cancelled = true
    }
  }, [props.file])
  if (error) return <Unavailable />
  return data ? <Workbook {...props} data={data} /> : <Loading />
}

// A visible end cell contributes only the distance between the two
// offsets when every preceding cell in the drawing is hidden.
function collapsedEnd(
  hidden: number[] | undefined,
  from: number,
  to: number,
  startOffset: number,
  endOffset: number,
) {
  if (!hidden?.length || to < from) return
  const endHidden = endOffset > 0 && hidden.includes(to)
  if (!endHidden && endOffset > startOffset) return
  const last = endHidden ? to : to - 1
  if (last < from) return
  const count = hidden.filter((i) => i >= from && i <= last).length
  if (count === last - from + 1) return last
}

type Target = { index: number; cell?: string }
function Workbook({ data, file, doc, at, model }: Props & { data: ArrayBuffer }) {
  const {
    focus: { setReading },
  } = useDesk()
  useEffect(() => () => setReading(undefined), [setReading])
  const featured = doc.rows?.findIndex((row) => row[0] === '封面目标价') ?? -1
  const primary = at ?? doc.rows?.[featured]?.[2]?.split(' ← ')[0]
  const initial = model ? primary?.replace(/![^!]+$/, '!A1') : primary
  const sheets = useRef<XlsxSheetData[]>([])
  const isText = useMemo(() => textResults(data), [data])
  const display = useCallback(
    (cell: XlsxDisplayedCell) =>
      savedText(
        cell,
        sheets.current.find((s) => s.workbookSheetIndex === cell.workbookSheetIndex),
        isText,
      ),
    [isText],
  )
  const v = useXlsxViewerController({
    file: data,
    fileName: file.name,
    readOnly: true,
    allowHideInReadOnly: true,
    showHiddenSheets: true,
    maxFileSizeBytes: 50 * 1024 * 1024,
    deferLoadingAboveBytes: 0,
    formatDisplayedCell: display,
    locale: 'zh-CN',
  })
  sheets.current = v.sheets
  const sheet = v.activeSheet
  const [target, locate] = useState<Target>()
  const [revealed, reveal] = useState(new Set<string>())
  const renderChartAsync = useMemo(
    () => chartRenderer(v.renderChartAsync, revealed),
    [v.renderChartAsync, revealed],
  )
  const tabs = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  const interact = useRef(false)
  function go(next: Target) {
    if (next.index !== v.activeSheetIndex || v.activeTab?.kind !== 'sheet') v.setActiveSheetIndex(next.index)
    locate(next)
  }
  useEffect(() => {
    if (v.isLoading || !v.sheets.length || !first.current) return
    first.current = false
    const [name, cell] = initial?.split('!') ?? []
    const index = v.sheets.findIndex((s) => s.name === name)
    if (index >= 0) go({ index, cell })
  }, [v, initial])
  useLayoutEffect(() => {
    tabs.current
      ?.querySelector('[aria-pressed=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [v.activeTabIndex, v.tabs.length])
  useEffect(() => {
    if (!target || !sheet || v.isLoading || target.index !== v.activeSheetIndex) return
    const cell = position(target.cell ?? '')
    if (cell) {
      if (sheet.hiddenCols?.includes(cell.col)) v.unhideColumns(cell.col)
      if (sheet.hiddenRows?.includes(cell.row)) v.unhideRows(cell.row)
      v.revealRange({ start: cell, end: cell })
    }
    locate(undefined)
  }, [v, sheet, target])

  // A two-cell drawing can collapse to zero size in a hidden band. Give
  // only that axis its original extent in memory. Keep the current viewport.
  useEffect(() => {
    if (!sheet || v.isLoading || !v.canChangeVisibility) return
    const restored = new Set(revealed)
    for (const { id, anchor } of v.charts) {
      if (anchor.kind !== 'two-cell' || restored.has(id)) continue
      const { from, to } = anchor
      const lastCol = collapsedEnd(sheet.hiddenCols, from.col, to.col, from.colOffsetEmu, to.colOffsetEmu)
      const lastRow = collapsedEnd(sheet.hiddenRows, from.row, to.row, from.rowOffsetEmu, to.rowOffsetEmu)
      if (lastCol !== undefined) v.unhideColumns(from.col, lastCol)
      if (lastRow !== undefined) v.unhideRows(from.row, lastRow)
      if (lastCol !== undefined || lastRow !== undefined) restored.add(id)
    }
    if (restored.size !== revealed.size) reveal(restored)
  }, [v.charts, v.isLoading, v.canChangeVisibility, v.unhideColumns, v.unhideRows, sheet, revealed])

  const cell = v.activeCellAddress ?? ''
  const formula = v.getCellFormula(v.activeCell)
  const cached = sheet?.cachedFormulaValues[cell]
  const missing = formula && sheet && (cached == null || (cached === '' && !isText(sheet.name, cell)))
  const value = missing ? '无缓存值' : v.getCellDisplayValue(v.activeCell)
  const link = formula.match(/(?:^|[(,+*/=-])\s*(?:'([^']+)'|([\w.]+))!\$?([A-Z]{1,3})\$?(\d+)/i)
  const ref = link && v.sheets.findIndex((s) => s.name === (link[1] ?? link[2]))
  function cite() {
    setReading(
      sheet && cell && (value || formula)
        ? { source: doc, location: sheet.name + '!' + cell, text: value + (formula ? '　' + formula : '') }
        : undefined,
    )
  }
  useEffect(() => {
    if (interact.current) cite()
  }, [sheet?.name, cell, value, formula])
  if (v.error) return <GridFile doc={doc} file={file} at={at} ext="xlsx" />
  return (
    <div className="sheet-reader">
      <div className="viewer-tools excel-tools">
        <input
          className="cell-address"
          aria-label="跳转单元格"
          key={cell}
          placeholder="单元格"
          defaultValue={cell}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          onBlur={(e) => {
            const next = e.currentTarget.value.trim().toUpperCase()
            if (position(next)) {
              interact.current = true
              if (next === cell) cite()
              else go({ index: v.activeSheetIndex, cell: next })
            } else e.currentTarget.value = cell
          }}
        />
        <span className="fx">ƒx</span>
        <input className="cell-formula" readOnly aria-label="单元格内容" value={formula || value} />
        {formula && (
          <button className="cell-result" data-cell={cell} title={'引用保存值 ' + value} onClick={cite}>
            {value}
          </button>
        )}
        {link && ref != null && ref >= 0 && (
          <button
            className="cell-ref"
            title="跳转到引用单元格"
            onClick={() => {
              interact.current = true
              go({ index: ref, cell: link[3] + link[4] })
            }}
          >
            {v.sheets[ref].name + '!' + link[3] + link[4]}
          </button>
        )}
        {featured > 0 && !model && (
          <button onClick={() => setReading(cellReading(doc, featured, 1))}>{doc.rows?.[featured][1]}</button>
        )}
      </div>
      <div
        className="xlsx-surface"
        onPointerDownCapture={(e) => {
          interact.current = !(e.target as Element).closest('[data-xlsx-chart-id]')
        }}
        onClickCapture={() => {
          if (interact.current && v.activeCell) cite()
        }}
        onKeyDownCapture={() => (interact.current = true)}
      >
        <XlsxViewer
          controller={{ ...v, renderChartAsync }}
          readOnly
          height="100%"
          rounded={false}
          showDefaultToolbar={false}
          selectionColor="#058075"
          loadingState={<Loading />}
          errorState={<Unavailable />}
        />
      </div>
      <div className="sheet-footer">
        <div ref={tabs} className="sheet-tabs">
          {v.tabs.map((tab, i) => (
            <button
              key={tab.id}
              aria-pressed={v.activeTabIndex === i}
              onClick={() => {
                interact.current = false
                setReading(undefined)
                locate(undefined)
                v.setActiveTabIndex(i)
              }}
            >
              {tab.name}
              {tab.visibility && tab.visibility !== 'visible' ? '（隐藏）' : ''}
            </button>
          ))}
        </div>
        <div className="sheet-zoom">
          <button aria-label="缩小工作表" disabled={!v.canZoomOut} onClick={v.zoomOut}>
            <IconMinus size={15} />
          </button>
          <button title="恢复工作表缩放" onClick={v.resetZoom}>
            {v.zoomScale}%
          </button>
          <button aria-label="放大工作表" disabled={!v.canZoomIn} onClick={v.zoomIn}>
            <IconPlus size={15} />
          </button>
        </div>
      </div>
    </div>
  )
}
