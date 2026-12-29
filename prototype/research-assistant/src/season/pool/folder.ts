import type { Kind } from './extract.ts'
import type { Company } from './report.ts'

export type Issuers = Pick<Company, 'name' | 'code'>[]
type Entry =
  | { kind: 'file'; name: string; getFile: () => Promise<File> }
  | { kind: 'directory'; name: string }
export type Directory = { name: string; values: () => AsyncIterable<Entry> }
const types = new Map<string, Kind>([
  ['公告', '交易所公告'],
  ['交易所公告', '交易所公告'],
  ['财报', '财务报告'],
  ['财务报告', '财务报告'],
  ['访谈', '访谈转写'],
  ['访谈转写', '访谈转写'],
  ['行业研报', '行业研报'],
  ['研报', '行业研报'],
  ['底稿', '底稿说明'],
  ['底稿说明', '底稿说明'],
  ['协作导出', '协作导出'],
  ['飞书', '协作导出'],
  ['钉钉', '协作导出'],
  ['notion', '协作导出'],
])
// Reject partial company matches before asking a file handle for its contents.
export function matchFile(filename: string, issuers: Issuers): { company: Company; kind: Kind } | undefined {
  const parts = filename.match(
    /^(.+?)[_ -](20\d\d(?:Q[1-4]|H[12]|FY)?)[_ -]([^._-]+)\.(?:pdf|txt|md|docx|csv|tsv|vtt|srt)$/i,
  )
  if (!parts) return
  const kind = types.get(parts[3].toLowerCase())
  if (!kind) return
  const key = parts[1].toLowerCase()
  const matches = issuers.filter(({ name, code }) =>
    [name, code, code.split('.')[0]].some((s) => s.toLowerCase() === key),
  )
  if (matches.length !== 1) return
  const { name, code } = matches[0]
  return { company: { name, code, period: parts[2].toUpperCase(), demo: false }, kind }
}
export function fromFiles(files: File[]): Directory {
  return {
    name: '单次导入',
    async *values() {
      for (const file of files) {
        if ((file.webkitRelativePath ?? '').split('/').length > 2) continue
        yield { name: file.name, kind: 'file', getFile: async () => file }
      }
    },
  }
}
