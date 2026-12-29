import { useEffect, useRef, useState } from 'react'
import { address, point, rectangle } from './formula.ts'
import type { Book, Cell } from './xlsx.ts'
import type { Inputs } from '../api.ts'

const format = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 7 })
export function display(value: number | string | undefined, cell?: Cell) {
  if (value === undefined) return '—'
  if (typeof value === 'string') return value
  if (value !== 0 && Math.abs(value) < 1e-7) return value.toExponential(5)
  return cell?.percent ? format.format(value * 100) + '%' : format.format(value)
}
function splitRef(ref: string) {
  const i = ref.lastIndexOf('!')
  return [ref.slice(0, i), ref.slice(i + 1)]
}

export function selectRange(book: Book, ref: string) {
  const [name, range] = splitRef(ref)
  const sheet = book.sheets.find((s) => s.name === name)
  if (!sheet) throw new Error('找不到该工作表')
  const [start, end = start, ...rest] = range.toUpperCase().split(':')
  if (rest.length) throw new Error('请输入单元格或矩形选区')
  const refs = rectangle(start, end, 2000).map((addr) => name + '!' + addr)
  if (sheet.rows.length && !refs.some((key) => book.cells.has(key))) throw new Error('该位置没有数据')
  return { sheet, start, end, refs, ref: name + '!' + start + (start === end ? '' : ':' + end) }
}

export function firstCell(book: Book, name?: string) {
  const sheet = book.sheets.find((s) => s.name === name) ?? book.sheets.find((s) => s.rows.length)!
  const col = sheet.columns.find((c) => book.cells.has(sheet.name + '!' + address(sheet.rows[0], c)))
  return selectRange(book, sheet.name + '!' + address(sheet.rows[0] ?? 1, col ?? 1))
}

export type Selection = ReturnType<typeof selectRange>
type Props = {
  book: Book
  selected: Selection
  run: ReturnType<Book['engine']['run']>
  inputs: Inputs
  changed: Set<string>
  jump: (ref: string) => void
}

function Links({ label, refs = [], jump }: { label: string; refs?: string[]; jump: Props['jump'] }) {
  const [open, setOpen] = useState(false)
  if (!refs.length) return null
  return (
    <div className="bk-links">
      <span>{label}</span>
      {(open ? refs.slice(0, 200) : refs.slice(0, 4)).map((ref) => (
        <button key={ref} onClick={() => jump(ref)}>
          {ref}
        </button>
      ))}
      {refs.length > 4 && (
        <button onClick={() => setOpen(!open)}>{open ? '收起' : '共 ' + refs.length + ' 处'}</button>
      )}
    </div>
  )
}

const pageRows = 40,
  pageCols = 20
function pageFor(items: number[], target: number, size: number) {
  return Math.max(0, Math.floor(items.indexOf(target) / size) * size)
}

export function Sheet({ book, selected, run, inputs, changed, jump }: Props) {
  const grid = useRef<HTMLDivElement>(null)
  const { sheet, refs, start, end, ref } = selected
  const { name, rows, columns } = sheet
  const [where, setWhere] = useState(ref)
  const [row, setRow] = useState(0),
    [col, setCol] = useState(0)
  const active = name + '!' + end
  const cell = book.cells.get(active)
  const selectedSet = new Set(refs)
  const focus = point(end)
  useEffect(() => {
    setWhere(ref)
    setRow(pageFor(rows, focus.row, pageRows))
    setCol(pageFor(columns, focus.column, pageCols))
  }, [ref])
  useEffect(() => {
    const area = grid.current
    if (!area) return
    const match = Array.from(area.querySelectorAll<HTMLElement>('[data-cell]')).find(
      (el) => el.dataset.cell === active,
    )
    if (!match) return
    const x = match.offsetLeft,
      y = match.offsetTop
    if (x < area.scrollLeft + 44 || x + match.offsetWidth > area.scrollLeft + area.clientWidth)
      area.scrollLeft = Math.max(0, x + match.offsetWidth - area.clientWidth)
    if (y < area.scrollTop + 32 || y + match.offsetHeight > area.scrollTop + area.clientHeight)
      area.scrollTop = Math.max(0, y + match.offsetHeight - area.clientHeight)
  }, [active, row, col])
  function show(key: string) {
    const item = book.cells.get(key)
    if (!item) return ''
    if (item.formula !== undefined) return run.errors.has(key) ? '待核算' : display(run.values.get(key), item)
    return display(inputs[key] ?? item.value, item)
  }
  const value = cell?.formula !== undefined ? '=' + cell.formula : show(active)
  const error = run.errors.get(active)
  const cols = columns.slice(col, col + pageCols)
  function extend(addr: string) {
    jump(name + '!' + start + ':' + addr)
  }
  return (
    <>
      <form
        className="bk-fx"
        onSubmit={(e) => {
          e.preventDefault()
          jump(where.includes('!') ? where.trim() : name + '!' + where.trim())
        }}
      >
        <input
          aria-label="定位单元格或选区"
          title="输入 C2 或 B2:D2，按回车定位"
          value={where}
          onChange={(e) => setWhere(e.target.value)}
        />
        <i>ƒx</i>
        <code>{value || '空白'}</code>
        <span>{cell ? (cell.lock ?? '可调整') : '空白'}</span>
      </form>
      {!!error && (
        <p className="bk-alert">
          {error}
          {cell?.value !== '' && cell?.value != null
            ? ' · 原缓存 ' + display(cell.value, cell) + '，未参与重算'
            : ''}
        </p>
      )}
      <Links label="引用" refs={book.engine.reads.get(active)} jump={jump} />
      <Links label="影响" refs={book.engine.feeds.get(active)} jump={jump} />
      {(rows.length > pageRows || columns.length > pageCols) && (
        <div className="bk-pages">
          <button disabled={!row} onClick={() => setRow(row - pageRows)}>
            上页
          </button>
          第 {rows[row]}–{rows[Math.min(row + pageRows, rows.length) - 1]} 行
          <button disabled={row + pageRows >= rows.length} onClick={() => setRow(row + pageRows)}>
            下页
          </button>
          {columns.length > pageCols && (
            <>
              <button disabled={!col} onClick={() => setCol(col - pageCols)}>
                前 20 列
              </button>
              <button disabled={col + pageCols >= columns.length} onClick={() => setCol(col + pageCols)}>
                后 20 列
              </button>
            </>
          )}
        </div>
      )}
      <div ref={grid} className="bk-grid">
        {rows.length ? (
          <table aria-label={name + ' 工作表'}>
            <thead>
              <tr>
                <th>行</th>
                {cols.map((c) => (
                  <th className={c === focus.column ? 'bk-mark' : ''} key={c}>
                    {address(1, c).slice(0, -1)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(row, row + pageRows).map((r) => (
                <tr key={r}>
                  <th className={r === focus.row ? 'bk-mark' : ''}>
                    <button
                      title="选中本行"
                      onClick={() =>
                        jump(name + '!' + address(r, columns[0]) + ':' + address(r, columns.at(-1)!))
                      }
                    >
                      {r}
                    </button>
                  </th>
                  {cols.map((c) => {
                    const addr = address(r, c)
                    const key = name + '!' + addr
                    const item = book.cells.get(key)
                    const shown = show(key)
                    return (
                      <td key={key} className={selectedSet.has(key) ? 'bk-mark' : ''}>
                        <button
                          data-cell={key}
                          aria-pressed={selectedSet.has(key)}
                          aria-label={addr + ' ' + shown}
                          className={[
                            key === active ? 'bk-active' : '',
                            changed.has(key) ? 'bk-diff' : '',
                            run.errors.has(key) ? 'bk-error' : '',
                            item && typeof item.value === 'string' && item.formula === undefined
                              ? 'bk-text'
                              : '',
                          ].join(' ')}
                          title={
                            key +
                            ' · ' +
                            (item?.formula !== undefined ? '=' + item.formula : shown) +
                            ' · ' +
                            (item ? (item.lock ?? '可调整') : '空白')
                          }
                          onMouseDown={(e) => {
                            if (e.button === 0) {
                              e.preventDefault()
                              if (e.shiftKey) extend(addr)
                              else jump(key)
                            }
                          }}
                          onMouseEnter={(e) => {
                            if (e.buttons === 1) extend(addr)
                          }}
                          onClick={(e) => {
                            if (e.detail === 0) {
                              if (e.shiftKey) extend(addr)
                              else jump(key)
                            }
                          }}
                        >
                          <span>{shown}</span>
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>工作表为空</p>
        )}
      </div>
      <div className="bk-tabs">
        {book.sheets.map((s) => (
          <button
            aria-pressed={name === s.name}
            key={s.name}
            onClick={() => jump(firstCell(book, s.name).ref)}
          >
            {s.name}
          </button>
        ))}
      </div>
    </>
  )
}
