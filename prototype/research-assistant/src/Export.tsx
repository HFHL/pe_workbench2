import { useRef, useState } from 'react'
import {
  IconCopy,
  IconDownload,
  IconFileSpreadsheet,
  IconFileText,
  IconPresentation,
  IconPrinter,
} from '@tabler/icons-react'
import { useDesk } from './useDesk'
import { currentRelease, memoText, scenarioLine, modelBasis, versionForExport } from './domain'
import { downloadProject } from './download'

export default function Export() {
  const { p: current, overlay } = useDesk()
  const p = overlay?.index != null ? versionForExport(current, overlay.index) : current
  const [format, choose] = useState(overlay?.text === 'model' ? 'xlsx' : 'docx')
  const [status, msg] = useState('')
  const [busy, setBusy] = useState(false)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const isModel = format === 'xlsx'
  const text =
    isModel && p.model
      ? p.name +
        ' · 当前测算副本\n\n' +
        scenarioLine(p) +
        '\n\n' +
        modelBasis(p.model) +
        '\n\n每股估值 = 收入 ×（毛利率 − 费用率）×（1 − 税率）× 市盈率 ÷ 股本'
      : memoText(p)
  async function download() {
    msg('正在准备文件…')
    setBusy(true)
    try {
      await downloadProject(p, format)
      msg('已请求下载。如浏览器不支持，可直接复制文本。')
    } catch {
      msg('文件生成失败，请重试或复制下方文本。')
    } finally {
      setBusy(false)
    }
  }
  async function copy() {
    textarea.current?.select()
    try {
      await navigator.clipboard.writeText(text)
      msg('已复制全文')
    } catch {
      msg('已选中全文，请用系统复制功能。')
    }
  }
  return (
    <div className="standard-form export">
      <p>
        {p.name} ·{' '}
        {isModel ? '当前估值副本' : p.draft.kind + (currentRelease(p) ? ' V' + p.releases.length : '草稿')}
      </p>
      <div className="format-row">
        {[
          { type: 'docx', label: 'Word', Icon: IconFileText },
          { type: 'pptx', label: 'PPT', Icon: IconPresentation },
          ...(p.model ? [{ type: 'xlsx', label: 'Excel', Icon: IconFileSpreadsheet }] : []),
          { type: 'txt', label: '文本', Icon: IconFileText },
        ].map(({ type, Icon, label }) => (
          <button
            key={type}
            disabled={busy}
            aria-pressed={format === type}
            onClick={() => {
              choose(type)
              msg('')
            }}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
      <p className="small">
        {isModel ? '导出当前测算副本，包含可重新计算的公式。' : '以下是稿件内容，个人备注已排除。'}
        {!isModel && p.model && !p.draft.scenario ? '仅包含已写入的情景。' : ''}
      </p>
      <textarea rows={9} ref={textarea} readOnly value={text} aria-label="导出内容" />
      <p className="small" role="status">
        {status}
      </p>
      <div className="form-actions">
        <button className="plain" onClick={copy}>
          <IconCopy />
          复制全文
        </button>
        <button className="plain" onClick={() => window.print()} title="打印或保存为 PDF">
          <IconPrinter />
          打印
        </button>
        <button className="primary" disabled={busy} onClick={download}>
          <IconDownload />
          {busy ? '生成中' : '下载 ' + format.toUpperCase()}
        </button>
      </div>
      <div className="print-copy">{text}</div>
    </div>
  )
}
