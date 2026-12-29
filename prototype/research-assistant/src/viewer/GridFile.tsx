import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Evidence } from '../types'
import type { Sheet } from './sheets.worker'
import { useDesk } from '../useDesk'
import { cellReading } from '../workFocus'
import { Loading, Unavailable } from './OriginalView'

const height = 27
const gutter = 48
function letter(index: number): string {
  return (
    (index > 26 ? letter(Math.floor((index - 1) / 26)) : '') + String.fromCharCode(65 + ((index - 1) % 26))
  )
}
function position(value: string, s: Sheet) {
  const parts = value
    .toUpperCase()
    .replaceAll('$', '')
    .match(/^([A-Z]{1,3})([1-9]\d*)$/)
  if (!parts) return
  const col = Array.from(parts[1]).reduce((n, v) => 26 * n + v.charCodeAt(0) - 64, 0)
  const row = Number(parts[2])
  if (row <= s.rows && col <= s.cols) return { row, col }
}
const start = { row: 1, col: 1 }

export default function GridFile({
  doc,
  file,
  ext,
  at,
}: {
  doc: Evidence
  file: File
  ext: string
  at?: string
}) {
  const { focus } = useDesk()
  const [book, setBook] = useState<Sheet[]>()
  const [tab, switchTab] = useState(0)
  const [cell, select] = useState(start)
  const grid = useRef<HTMLDivElement>(null)
  const [box, resize] = useState({ top: 0, left: 0, width: 900, height: 700 })
  const [target, jump] = useState(start)
  const featured = doc.rows?.findIndex((row) => row[0] === '封面目标价') ?? -1
  const link = at ?? doc.rows?.[featured]?.[2]?.split(' ← ')[0]
  useEffect(() => {
    const worker = new Worker(new URL('./sheets.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<Sheet[]>) => {
      const [name, address] = link?.split('!') ?? []
      const index = Math.max(
        0,
        data.findIndex((s) => s.name === name),
      )
      const initial = (address && data[index] && position(address, data[index])) || start
      select(initial)
      jump(initial)
      switchTab(index)
      setBook(data)
      worker.terminate()
    }
    worker.onerror = () => setBook([])
    worker.postMessage({ file, ext })
    return () => worker.terminate()
  }, [file, ext, link])
  const sheet = book?.[tab]
  const tabs = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const bar = tabs.current
    const visible = bar?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (bar && visible)
      bar.scrollLeft +=
        visible.getBoundingClientRect().left -
        bar.getBoundingClientRect().left -
        (bar.clientWidth - visible.offsetWidth) / 2
  }, [sheet])
  const offsets = useMemo(() => {
    const offsets = [gutter]
    if (sheet) for (let i = 0; i < sheet.cols; i++) offsets.push(offsets[i] + (sheet.widths[i] ?? 138))
    return offsets
  }, [sheet])
  useLayoutEffect(() => {
    const panel = grid.current
    if (!panel || !sheet) return
    function measure() {
      resize({
        left: panel!.scrollLeft,
        top: panel!.scrollTop,
        width: panel!.clientWidth,
        height: panel!.clientHeight,
      })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(panel)
    panel.addEventListener('scroll', measure)
    measure()
    return () => {
      observer.disconnect()
      panel.removeEventListener('scroll', measure)
    }
  }, [sheet])
  useLayoutEffect(() => {
    const panel = grid.current
    if (panel && sheet) {
      panel.scrollTop = target.row * height - panel.clientHeight / 2
      panel.scrollLeft = offsets[target.col] - panel.clientWidth + 22
    }
  }, [sheet, target, offsets])
  if (!book) return <Loading />
  if (!sheet) return <Unavailable />
  const s = sheet
  const address = letter(cell.col) + cell.row
  const active = s.data[cell.row]?.[cell.col]
  // Jump to a saved input on a different sheet, without evaluating the formula.
  const reference = active?.formula?.match(
    /(?:^|[(,+*/=-])\s*(?:'([^']+)'|([\w.]+))!\$?([A-Z]{1,3})\$?(\d+)/i,
  )
  const linkedSheet = reference ? book.findIndex((t) => t.name === (reference[1] ?? reference[2])) : -1
  const targetCell =
    linkedSheet >= 0 && reference ? position(reference[3] + reference[4], book[linkedSheet]) : undefined
  function choose(row: number, col: number) {
    const cell = s.data[row]?.[col]
    select({ row, col })
    focus.setReading(
      cell?.text
        ? {
            source: doc,
            location: s.name + '!' + letter(col) + row,
            text: cell.text + (cell.formula ? '　=' + cell.formula : ''),
          }
        : undefined,
    )
  }
  const rows: number[] = []
  for (
    let r = Math.max(1, Math.floor(box.top / height) - 4);
    r <= Math.min(s.rows, (box.top + box.height) / height + 4);
    r++
  )
    rows.push(r)
  const cols: number[] = []
  for (let c = 1; c <= s.cols && offsets[c - 1] < box.left + box.width + 150; c++)
    if (offsets[c] > box.left - 100) cols.push(c)
  const style = (col: number, row: number) => ({
    top: row * height,
    left: offsets[col - 1],
    width: offsets[col] - offsets[col - 1],
  })
  return (
    <div className="sheet-reader">
      <div className="viewer-tools">
        <input
          className="cell-address"
          aria-label="跳转单元格"
          key={address}
          defaultValue={address}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          onBlur={(e) => {
            const pos = position(e.target.value.trim(), s)
            if (pos) {
              choose(pos.row, pos.col)
              jump(pos)
            }
            e.target.value = pos ? letter(pos.col) + pos.row : address
          }}
        />
        <span className="fx">ƒx</span>
        <input
          className="cell-formula"
          readOnly
          aria-label="单元格内容"
          value={active?.formula ? '=' + active.formula : (active?.raw ?? active?.text ?? '')}
        />
        {targetCell && (
          <button
            title="跳转到引用单元格"
            onClick={() => {
              switchTab(linkedSheet)
              select(targetCell)
              jump(targetCell)
            }}
          >
            {book[linkedSheet].name + '!' + letter(targetCell.col) + targetCell.row}
          </button>
        )}
        {featured > 0 && (
          <button onClick={() => focus.setReading(cellReading(doc, featured, 1))}>
            {doc.rows?.[featured][1]}
          </button>
        )}
      </div>
      <div className="grid-scroll" ref={grid} tabIndex={0} aria-label={s.name + ' 数据'}>
        <div className="grid-plane" style={{ height: (s.rows + 1) * height, width: offsets[s.cols] }}>
          {rows.map((r) => (
            <div key={r}>
              {cols.map((c) => {
                const data = s.data[r]?.[c]
                const code = letter(c) + r
                return (
                  <button
                    key={c}
                    data-cell={code}
                    title={data?.text}
                    aria-label={code + ' ' + (data?.text ?? '')}
                    aria-pressed={cell.row === r && cell.col === c}
                    style={{
                      ...style(c, r),
                      color: data?.fg,
                      backgroundColor: data?.bg,
                      fontWeight: data?.bold ? 650 : 400,
                      textAlign: data?.center ? 'center' : data?.right ? 'right' : 'left',
                    }}
                    onClick={() => choose(r, c)}
                  >
                    {data?.text}
                  </button>
                )
              })}
            </div>
          ))}
          <div className="grid-head">
            {cols.map((c) => (
              <span className={c === cell.col ? 'active' : ''} key={c} style={style(c, 0)}>
                {letter(c)}
              </span>
            ))}
          </div>
          <div className="grid-rows">
            {rows.map((r) => (
              <span className={r === cell.row ? 'active' : ''} key={r} style={{ top: r * height }}>
                {r}
              </span>
            ))}
          </div>
          <span className="grid-corner" />
        </div>
      </div>
      <div ref={tabs} className="sheet-tabs" aria-label="工作表">
        {book.map((item, i) => (
          <button
            key={i}
            aria-pressed={tab === i}
            onClick={() => {
              switchTab(i)
              select(start)
              jump({ ...start })
            }}
          >
            {item.name}
            {item.hidden ? '（隐藏）' : ''}
          </button>
        ))}
      </div>
      <div className="grid-status">
        <span>
          {book.length} 张表 · {s.rows} 行 × {s.cols} 列
        </span>
        {ext === 'xlsx' && <span>兼容视图 · 仅显示单元格和公式</span>}
      </div>
    </div>
  )
}
