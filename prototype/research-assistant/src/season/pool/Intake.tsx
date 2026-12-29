import { useRef, useState, useSyncExternalStore } from 'react'
import type { Notice } from '../api'
import type { Issuers } from './folder'
import { kinds, type Kind } from './extract'
import { ingest, snapshot, subscribe } from './monitor'
import { Folder } from './FolderPanel'
import { Alerts } from './Alerts'
import { Filing } from './Filing'
import './filing.css'

type Props = { companies: Issuers; onWorkbook: (file: File, notice: Notice) => void }
export function Intake({ companies, onWorkbook }: Props) {
  const { local, checking, reading, feedback, storageError } = useSyncExternalStore(subscribe, snapshot)
  const panel = useRef<HTMLDetailsElement>(null)
  const [showAlerts, setShowAlerts] = useState(false)
  const [name, setName] = useState(companies[0]?.name ?? '')
  const [period, setPeriod] = useState('2026Q3')
  const [kind, setKind] = useState<Kind>(kinds[0])
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<File[]>([])
  const input = useRef<HTMLInputElement>(null)
  // A restored listing may add a ticker to a formerly manual issuer.
  // Keep the original identity of each saved filing and its evidence.
  const [choice, setChoice] = useState<string>()
  const currentName = name.trim()
  const currentPeriod = period.trim().toUpperCase()
  const samePeriod = (item: { name: string; period: string }) =>
    item.name === currentName && item.period === currentPeriod
  const saved = local.rows.filter(samePeriod)
  const pastAlerts = local.alerts.filter(samePeriod)
  const codes = [...new Set([...saved, ...pastAlerts].map((item) => item.code))]
  const known = companies.find((c) => c.name === currentName)
  const code = codes.length > 1 ? codes.find((value) => value === choice) : (codes[0] ?? known?.code ?? '')
  const company = { name: currentName, code: code ?? '' }
  const row = saved.find((r) => r.code === code)
  const alerts = pastAlerts.filter((item) => item.code === code)
  async function add() {
    if (code === undefined) return
    const files = [...picked]
    if (text.trim()) files.push(new File([text.trim()], '粘贴摘录.txt'))
    const ok = await ingest({ ...company, period: currentPeriod, demo: false }, kind, files)
    if (ok) {
      setText('')
      setPicked([])
      if (input.current) input.current.value = ''
    }
  }
  return (
    <details ref={panel} className="filing-check">
      <summary>核对单家公司公告</summary>
      {storageError && (
        <p role="alert" className="rp-negative">
          {storageError}
        </p>
      )}
      <div className="rp-box">
        <fieldset disabled={checking || !!reading}>
          <div className="rp-fields">
            <label>
              公司
              <input
                list="rp-companies"
                value={name}
                onChange={(e) => {
                  setChoice(undefined)
                  setName(e.target.value)
                }}
                placeholder="输入或选择公司"
              />
              <datalist id="rp-companies">
                {[...new Set([...companies, ...local.rows, ...local.alerts].map((c) => c.name))].map(
                  (option) => (
                    <option key={option} value={option} />
                  ),
                )}
              </datalist>
            </label>
            <label>
              报告期
              <input
                value={period}
                onChange={(e) => {
                  setChoice(undefined)
                  setPeriod(e.target.value)
                }}
                placeholder="2026Q3"
              />
            </label>
            {codes.length > 1 && (
              <label>
                公告公司代码
                <select value={code ?? 'unselected'} onChange={(e) => setChoice(e.target.value)}>
                  <option disabled value="unselected">
                    请选择
                  </option>
                  {codes.map((value) => (
                    <option key={value} value={value}>
                      {value || '手动录入（无代码）'}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              资料类型
              <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
                {kinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
          </div>
          <textarea
            aria-label="粘贴原文"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={2}
            placeholder={
              kind === '访谈转写'
                ? '[08:12] 二期产能利用率 91%'
                : '粘贴单公司、单期摘录，例如“营业收入 9 亿元，毛利率 36%”'
            }
          />
          <div className="rp-bar">
            <input
              ref={input}
              aria-label="选择本地资料"
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.md,.csv,.tsv,.srt,.vtt"
              onChange={(e) => setPicked(Array.from(e.target.files ?? []))}
            />
            <button
              className="rp-primary"
              disabled={
                code === undefined || !currentName || !currentPeriod || (!picked.length && !text.trim())
              }
              onClick={add}
            >
              导入并核对
            </button>
          </div>
        </fieldset>
        <details>
          <summary>支持哪些文件与指标？</summary>
          <small>
            每份 ≤ 10 MB。PDF 逐页提取文字，DOCX 最多 1.8 万字，另支持 TXT、MD、CSV、TSV、SRT 和
            VTT。协作导出可用飞书、钉钉或 Notion 导出的文本。访谈请提供带时间戳的转写稿。接入后在下方绑定
            Excel 底稿。
          </small>
          <small>
            原件同步保存到当前浏览器的资料库。按所选公司和期间归组，请核对归属。仅匹配指标名紧跟数值、单位的摘录。支持营业收入、归母净利润、经营现金流、资本开支、资产总计、负债合计、所有者权益合计和货币资金（人民币元、万元、亿元），毛利率、高端产品收入占比、二期产能利用率和良率（%）。行业研报、底稿说明按预期处理。文本抽取可能遗漏表格、跨行内容或误判口径，请核对原件。
          </small>
        </details>
        <p role="status" className={feedback.includes('失败') ? 'rp-negative' : ''}>
          {checking ? '正在检查本地目录…' : reading || feedback}
        </p>
      </div>
      {row && (
        <Filing
          key={row.id}
          row={row}
          onWorkbook={(file, notice) => {
            if (panel.current) panel.current.open = false
            onWorkbook(file, notice)
          }}
        />
      )}
      <div className="rp-bar">
        <button aria-expanded={showAlerts} onClick={() => setShowAlerts(!showAlerts)}>
          预警记录
        </button>
      </div>
      {showAlerts && <Alerts alerts={alerts} limit={local.threshold} />}
      <Folder companies={company.name && code !== undefined ? [company] : []} />
    </details>
  )
}
