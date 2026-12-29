import { useDesk } from './useDesk'
import { cellReading } from './workFocus'
import type { Evidence } from './types'

export function EvidenceTable({ doc }: { doc: Evidence }) {
  const { focus } = useDesk()
  if (!doc.rows) return null
  return (
    <div
      className="data-wrap"
      style={doc.rows.length > 10 ? { maxHeight: 300, overflow: 'auto' } : undefined}
    >
      <table className="readable-table">
        <tbody>
          {doc.rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => {
                if (!i) return <th key={j}>{v}</th>
                const cell = cellReading(doc, i, j)
                const selected =
                  cell && focus.reading?.source === doc && focus.reading?.location === cell.location
                return (
                  <td key={j} className={selected ? 'reading-cell' : ''}>
                    <button type="button" aria-pressed={!!selected} onClick={() => focus.setReading(cell)}>
                      {v}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
