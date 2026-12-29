import { useDesk } from '../../useDesk'
import { entries, gap } from './actuals'
import { useState } from 'react'
import { IconAlertTriangle } from '@tabler/icons-react'
import type { Notice } from '../api'
import { classify, format, type Report } from './report'
import { summarize, filingEvidence } from './extract'
import { removePacket, snapshot } from './monitor'

type Props = { row: Report; onWorkbook: (file: File, notice: Notice) => void }
function eligible(row: Report) {
  return row.triggered && !!row.notice.facts.length && !row.conflicts.length && !row.error
}
function headline(row: Report) {
  if (row.error) return '试算失败'
  if (row.conflicts.length) return '数据冲突'
  if (!row.triggered) return '等待披露'
  if (!row.notice.facts.length) return '缺少指标'
  return { Beat: '超预期', Miss: '低于预期', 'In-Line': '符合预期', 待比较: '待比较' }[classify(row.gap)]
}
function Explanation({ row }: { row: Report }) {
  const actual = row.notice.facts.find((f) => f.label === '营业收入')
  const expected = row.expected.find((f) => f.label === '营业收入')
  if (row.error) return <p className="rp-negative">计算失败 · {row.error}</p>
  if (row.conflicts.length)
    return (
      <p className="rp-negative">
        <IconAlertTriangle size={14} /> {row.conflicts.join('、')}
        存在冲突。请核对下方原文，移除口径有误的来源后重算。
      </p>
    )
  if (!row.triggered) return <p>已暂存，等待导入同一期间的公告或财报。</p>
  if (!row.notice.facts.length) return <p>未找到可用的实际指标，请补充带有数值和单位的原文。</p>
  if (!actual || !expected || expected.value <= 0)
    return <p>比较收入偏差还需{!actual ? '实际营业收入' : '正的营业收入预期'}，可补充公告或底稿说明。</p>
  return (
    <p>
      营业收入 {format(actual)}，预期 {format(expected)}，偏差 {gapLabel(row)}。
      {row.gap! < -2 ? '请优先复核收入假设及对现金流的影响。' : '请核对本期表现能否延续。'}
    </p>
  )
}
function gapLabel(row: Report) {
  return row.gap == null ? '' : (row.gap > 0 ? '+' : '') + Number(row.gap.toFixed(3)) + '%'
}
export function Filing({ row, onWorkbook }: Props) {
  const { seeSource } = useDesk()
  const cells = entries(row.notice)
  const balance = gap(row.notice)
  const [remove, setRemove] = useState<number>()
  return (
    <div className="rp-detail">
      <div className="rp-bar">
        <b>
          {row.name} · {headline(row)} {gapLabel(row)} · {row.period} · {row.packets.length} 份资料 ·{' '}
          {row.notice.facts.length} 项实际指标
        </b>
        {eligible(row) && (
          <label className="rp-book">
            绑定 Excel 底稿
            <input
              type="file"
              accept=".xlsx"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) onWorkbook(file, row.notice)
                e.target.value = ''
              }}
            />
          </label>
        )}
      </div>
      <Explanation row={row} />
      <small>
        {row.checked.length ? '多源一致 · ' + row.checked.join('、') : '暂无可交叉核对的实际指标'}
        {row.balance != null ? ' · 三表差额 ' + row.balance.toFixed(2) + ' 亿元' : ''}
        {row.elapsed != null ? ' · 用时 ' + row.elapsed + ' ms' : ''}
      </small>
      {row.triggered && cells.length > 0 && (
        <details className="rp-record">
          <summary>
            披露三表 · {cells.length} 格 ·{' '}
            {balance == null ? '缺少完整资产负债项' : '资产负债差额 ' + balance + ' 亿元'}
          </summary>
          <small>
            生成独立的 {row.period} 实际期摘录。未匹配的项目留空，绑定底稿后再按该文件的坐标核对。
          </small>
          {cells.map((f) => (
            <div key={f.ref} className="rp-bar">
              <span>
                {f.ref}　{f.label}
              </span>
              <b>{format(f)}</b>
              <small>{f.source.location}</small>
            </div>
          ))}
          {eligible(row) && (
            <button
              onClick={async () => {
                const { downloadBook, actualsFile } = await import('../forecastFile')
                downloadBook(actualsFile(row.notice), row.name + '-' + row.period + '-披露摘录.xlsx')
              }}
            >
              下载三表摘录
            </button>
          )}
        </details>
      )}
      <div className="rp-sources">
        {row.packets.map((p, i) => {
          const facts = p.fields.length ? p.fields.map((f) => f.source) : [p.sample]
          const excerpts = facts.filter(
            (s, j) =>
              facts.findIndex(
                (t) => s.location === t.location && s.excerpt === t.excerpt && s.kind === t.kind,
              ) === j,
          )
          const disputed = p.fields.some((f) =>
            row.conflicts.includes((f.source.kind === 'assumption' ? '预期' : '') + f.label),
          )
          return (
            <details key={i} open={disputed || undefined}>
              <summary>
                <b>{p.kind}</b> <span>{summarize(p)}</span>
                <small className={disputed ? 'rp-negative' : ''}>
                  {p.fields.map((f) => f.label + ' ' + format(f)).join(' · ') || '仅保留原文摘录'}
                </small>
              </summary>
              {p.sample.original && (
                <button onClick={() => seeSource(filingEvidence(p, row.name))}>查看原件</button>
              )}
              {excerpts.map((s, j) => (
                <div className="rp-quote" key={j}>
                  <small>
                    {p.name} · {s.location} · {s.kind === 'fact' ? '原文' : '预期 / 假设'}
                  </small>
                  {s.excerpt}
                </div>
              ))}
              {remove === i ? (
                <div className="rp-actions">
                  <button
                    disabled={!!snapshot().reading || snapshot().checking}
                    onClick={() => removePacket(row, p)}
                  >
                    确认移除并重算
                  </button>
                  <button onClick={() => setRemove(undefined)}>取消</button>
                </div>
              ) : (
                <button onClick={() => setRemove(i)}>移除此来源</button>
              )}
            </details>
          )
        })}
      </div>
    </div>
  )
}
