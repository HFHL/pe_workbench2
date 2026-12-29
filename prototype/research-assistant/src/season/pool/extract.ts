import type { Evidence } from '../../types.ts'
import { accounts } from './actuals.ts'
import { maxSize, maxText, pdfPages, readFile } from '../../readFiles.ts'
import type { Notice, Source } from '../api.ts'

export const kinds = ['交易所公告', '财务报告', '访谈转写', '行业研报', '协作导出', '底稿说明'] as const
export type Kind = (typeof kinds)[number]
export type Field = Notice['facts'][number]
export type Packet = {
  kind: Kind
  name: string
  pages: number
  fields: Field[]
  sample: Source
  limited?: boolean
}
type Page = { number: number; text: string }
const labels: Record<string, string> = {
  总资产: '资产总计',
  资产总额: '资产总计',
  总负债: '负债合计',
  股东权益合计: '所有者权益合计',
  营收: '营业收入',
  营业总收入: '营业收入',
  grossmargin: '毛利率',
  经营活动产生的现金流量净额: '经营现金流',
  资本性支出: '资本开支',
  归属于上市公司股东的净利润: '归母净利润',
}
const ratios = ['毛利率', '二期产能利用率', '高端产品收入占比', '良率']
const metrics = Array.from(
  new Set([...ratios, ...Object.values(accounts).flat(), ...Object.keys(labels)]),
).sort((a, b) => b.length - a.length)
const expression = new RegExp(
  '(' +
    metrics.map((s) => s.split('').join('\\s*')).join('|') +
    ')\\s*(?:(?:为|已达|达到|达|约|是|：|:|=|,|，|预期|预计|预测|实际|披露)\\s*)*([+-]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?)\\s*(亿元|万元|元|%|％)',
  'gi',
)
const timestamp = /(?:^|[\s[（(])((?:\d{1,2}:)?\d{1,2}:[0-5]\d)(?:\b|[\]）)])/u
const forecast = /预计|预期|目标|预测|估计|假设|指引|预算|预估/

// Keep only short quotes. A second distinct value is enough to block a metric.
function scan(kind: Kind, name: string) {
  const fields: Field[] = []
  let sample: Source | undefined,
    stamp = '',
    pages = 0
  const assumption = kind === '行业研报' || kind === '底稿说明'
  function append(page: Page) {
    pages++
    const lines = page.text.split(/\r?\n/)
    for (const [index, line] of lines.entries()) {
      if (!line.trim()) continue
      if (kind === '访谈转写') stamp = line.match(timestamp)?.[1] ?? stamp
      const location = [
        page.number ? '第 ' + page.number + ' 页' : '',
        lines.length > 1 || !page.number ? '第 ' + (index + 1) + ' 行' : '',
        stamp,
      ]
        .filter(Boolean)
        .join(' · ')
      const source: Source = {
        kind: assumption ? 'assumption' : 'fact',
        label: kind + ' · ' + name,
        location,
        excerpt: line.trim().slice(0, 140),
      }
      sample ??= source
      if (kind === '访谈转写' && !stamp) continue
      for (const match of line.matchAll(expression)) {
        const prefix = line.slice(0, match.index).trimEnd()
        if (/(?:非|不|其他|其中非|剔除|扣除|减少|增加|递延|上期|上年|去年|同期|上一年|上季)$/.test(prefix))
          continue
        const key = match[1].replace(/\s/g, '').toLowerCase()
        const label = labels[key] ?? key
        const unit = match[3]
        const ratio = ratios.includes(label)
        if (ratio !== /[%％]/.test(unit)) continue
        const raw = Number(match[2].replace(/,/g, ''))
        if (!Number.isFinite(raw) || (ratio && (raw > 100 || (raw < 0 && label !== '毛利率')))) continue
        const value = raw / (ratio ? 100 : unit === '元' ? 1e8 : unit === '万元' ? 1e4 : 1)
        const before =
          line
            .slice(Math.max(0, match.index - 25), match.index)
            .split(/[。；;，,]/)
            .at(-1) ?? ''
        const category = assumption || forecast.test(before + match[0]) ? 'assumption' : 'fact'
        const existing = fields.filter((f) => f.label === label && f.source.kind === category)
        if (existing.length >= 2 || existing.some((f) => f.value === value)) continue
        const excerpt = line.slice(Math.max(0, match.index - 38), match.index + match[0].length + 60).trim()
        fields.push({
          label,
          value,
          unit: ratio ? '%' : '亿元',
          source: { ...source, kind: category, excerpt },
        })
      }
    }
  }
  function finish(): Packet {
    if (!sample) throw Error('没有可提取的文字，请粘贴文本。扫描件需要先转文字。')
    if (kind === '访谈转写' && !stamp) throw Error('访谈转写需附时间戳，如 [08:12]。')
    return { kind, name, pages, fields, sample: fields[0]?.source ?? sample }
  }
  return { append, finish }
}
export function extract(kind: Kind, name: string, pages: Page[]) {
  const stream = scan(kind, name)
  pages.forEach(stream.append)
  return stream.finish()
}
export function summarize(packet: Packet) {
  const count = packet.pages === 1 && !packet.sample.location.includes('页') ? '文本' : packet.pages + ' 页'
  return count + ' · ' + packet.fields.length + ' 项' + (packet.limited ? ' · 正文摘录' : '')
}
export async function readPacket(kind: Kind, file: File, progress: (i: number, n: number) => void) {
  if (!file.size) throw Error('文件为空')
  if (file.size > maxSize) throw Error('单个文件不能超过 10 MB')
  const stream = scan(kind, file.name)
  if (/\.pdf$/i.test(file.name)) {
    for await (const page of pdfPages(new Uint8Array(await file.arrayBuffer()))) {
      stream.append(page)
      progress(page.number, page.total)
    }
    return stream.finish()
  }
  const docx = /\.docx$/i.test(file.name)
  if (!docx && !/\.(txt|csv|tsv|md|vtt|srt)$/i.test(file.name))
    throw Error('请选择 PDF、DOCX、TXT、Markdown、CSV、TSV、SRT 或 VTT。')
  const text = docx ? (await readFile(file)).text : await file.text()
  stream.append({ number: 0, text })
  progress(1, 1)
  return { ...stream.finish(), limited: docx && text.length >= maxText }
}

export function filingEvidence(packet: Packet, company: string): Evidence {
  const original = packet.sample.original
  return {
    original,
    ref: original ? 'file-' + original.id : undefined,
    entities: [company],
    name: packet.name,
    filename: packet.name,
    local: true,
    type: 'local',
    location: packet.kind + ' · ' + packet.sample.location,
    text: [...new Set([packet.sample.excerpt, ...packet.fields.map((f) => f.source.excerpt)])].join('\n'),
    takeaway: '公告核对提取的指标，完整上下文见原件。',
  }
}
