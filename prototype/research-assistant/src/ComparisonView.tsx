import { IconArrowUpRight } from '@tabler/icons-react'
import type { Comparison } from './comparison'
import { useDesk } from './useDesk'

export function ComparisonView({ data }: { data: Comparison }) {
  const { seeSource } = useDesk()
  return (
    <div className="work-comparison">
      <div className="eyebrow">本机资料 · 只读对照</div>
      <h2>{data.title}</h2>
      {data.rows && (
        <>
          <p>{data.summary}</p>
          <div className="data-wrap">
            <table>
              <tbody>
                {data.rows.map((row, i) => (
                  <tr key={i}>
                    {row.map((cell, j) => (i && j ? <td key={j}>{cell}</td> : <th key={j}>{cell}</th>))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="compare-items">
        {data.items.map(({ title, detail, doc }, i) => (
          <section className="compare-item" key={i}>
            <h3>{title}</h3>
            <p>{detail}</p>
            {doc && (
              <button className="text-link" onClick={() => seeSource(doc)}>
                {doc.location} <IconArrowUpRight size={14} />
              </button>
            )}
          </section>
        ))}
      </div>
      {!data.rows && <p className="small">按资料并列展示原文摘录，期间、币种或口径不同的数字请分别核对。</p>}
    </div>
  )
}
