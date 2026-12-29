import {
  IconArrowUpRight,
  IconChevronDown,
  IconMessage,
  IconNews,
  IconFileSpreadsheet,
} from '@tabler/icons-react'
import { useDesk } from './useDesk'
import { changes, events, sources } from './personalEvidence'
import type { Dialogue } from './types'

export function NewsSource({ m }: { m: Dialogue }) {
  const { followNews } = useDesk()
  if (!m.event || m.owner !== 'cx' || !Object.hasOwn(events, m.event)) return null
  const item = events[m.event]
  const source = sources[m.event]
  return (
    <div className="news-source">
      <a href={source.url} rel="noopener noreferrer" target="_blank" title={item.title}>
        <IconNews size={14} />
        {source.name}
        <IconArrowUpRight size={13} />
      </a>
      {m.notice === 'news' && (
        <button
          className="news-follow"
          title={item.prompt}
          aria-label={'追问：' + item.prompt}
          onClick={() => followNews(item.prompt)}
        >
          <IconMessage size={14} />
          追问
        </button>
      )}
    </div>
  )
}

export function ModelBasis({ m }: { m: Dialogue }) {
  const { openMessage } = useDesk()
  if (!m.basis || m.basis !== m.owner + '-20261228' || !Object.hasOwn(changes, m.basis)) return null
  const rows = changes[m.basis]
  return (
    <details className="model-basis" open={!m.notice}>
      <summary>
        <IconChevronDown size={14} />
        <strong>更新依据</strong>
        <span>{m.owner === 'cx' ? '财报、回购公告与行业动态' : '业绩、发债公告与股本月报'}</span>
      </summary>
      <ol>
        {rows.map((row) => (
          <li key={row.at}>
            <div>
              <span className={row.kind === '假设' ? 'forecast' : ''}>{row.kind}</span>
              <strong>{row.title}</strong>
            </div>
            <p>{row.detail}</p>
            <div className="basis-links">
              {row.from.map((id) => {
                const src = sources[id]
                return 'url' in src ? (
                  <a
                    href={src.url}
                    key={id}
                    rel="noopener noreferrer"
                    target="_blank"
                    title={src.date + ' · ' + src.name}
                  >
                    {src.name}
                    <IconArrowUpRight size={13} />
                  </a>
                ) : (
                  <button
                    key={id}
                    onClick={() => openMessage(m, src.ref, src.page)}
                    title={src.date + ' · ' + src.name}
                  >
                    {src.name}第 {src.page} 页
                  </button>
                )
              })}
              <button
                className="basis-cell"
                onClick={() => openMessage(m, m.owner + '-book', row.at)}
                title="查看复核版工作簿"
              >
                <IconFileSpreadsheet size={14} />
                {row.at}
              </button>
            </div>
          </li>
        ))}
      </ol>
    </details>
  )
}
