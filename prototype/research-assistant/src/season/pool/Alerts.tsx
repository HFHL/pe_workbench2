import { useState } from 'react'
import { handle, threshold } from './monitor'
import { message, type Alert } from './report'

function exportText(alert: Alert, channel: string) {
  const content = message(alert, channel)
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = (channel + '-' + alert.name + '-' + alert.period + '-预警.txt').replace(/[/\\:*?"<>|]/g, '-')
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 60000)
}
function Item({ alert }: { alert: Alert }) {
  const [open, setOpen] = useState(false)
  const [channel, setChannel] = useState('飞书')
  const [copy, setCopy] = useState('')
  async function copyText() {
    try {
      await navigator.clipboard.writeText(message(alert, channel))
      setCopy('已复制' + channel + '文案')
    } catch {
      setCopy('无法自动复制，可选中上文手动复制。')
    }
  }
  return (
    <article>
      <div className="rp-bar">
        <div>
          <b className={alert.handled ? '' : 'rp-negative'}>
            {alert.name} · 毛利率低于预期 {alert.drop} 个百分点
          </b>
          <small>
            {alert.period} · {new Date(alert.at).toLocaleString('zh-CN')} ·{' '}
            {alert.handled ? '已处理' : '未处理'}
          </small>
        </div>
        <div className="rp-actions">
          <button aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? '收起依据' : '查看依据'}
          </button>
          <button onClick={() => handle(alert.id)}>{alert.handled ? '重新打开' : '标记已处理'}</button>
        </div>
      </div>
      {open && (
        <>
          <p className="rp-quote">{message(alert, channel)}</p>
          <div className="rp-actions">
            <select
              aria-label="通知渠道"
              value={channel}
              onChange={(e) => {
                setChannel(e.target.value)
                setCopy('')
              }}
            >
              <option>飞书</option>
              <option>钉钉</option>
            </select>
            <button onClick={copyText}>复制文案</button>
            <button onClick={() => exportText(alert, channel)}>导出通知</button>
            <span role="status">{copy}</span>
          </div>
        </>
      )}
    </article>
  )
}
export function Alerts({ alerts, limit }: { alerts: Alert[]; limit: number }) {
  const [input, setInput] = useState(String(limit))
  const value = Number(input)
  return (
    <section className="rp-box">
      <div className="rp-bar">
        <b>毛利率预警</b>
        <div className="rp-actions">
          <label>
            低于预期至少{' '}
            <input
              aria-label="毛利率预警阈值"
              type="number"
              min={0.01}
              max={100}
              step="any"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />{' '}
            个百分点
          </label>
          <button disabled={!(value > 0 && value <= 100) || limit === value} onClick={() => threshold(value)}>
            应用阈值
          </button>
        </div>
      </div>
      <small>
        本地公告统一阈值 {limit}{' '}
        个百分点。仅显示所选公司和报告期的预警，修改阈值会重新核对所有已导入资料。飞书、钉钉未连接，仅生成本地通知文案。
      </small>
      {!alerts.length && <p>暂无预警。请同时提供实际毛利率与预期毛利率。</p>}
      {alerts.map((alert) => (
        <Item key={alert.id} alert={alert} />
      ))}
    </section>
  )
}
