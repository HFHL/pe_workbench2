import type { Detail, Evidence, Lens } from './types.ts'
import { lenses, normalizedCompany } from './intent.ts'

function delimited(line: string, sep: string) {
  const values: string[] = []
  let token = '',
    quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        token += '"'
        i++
      } else quoted = !quoted
    } else if (!quoted && c === sep) {
      values.push(token.trim())
      token = ''
    } else token += c
  }
  return [...values, token.trim()]
}
// XLSX extraction includes cell addresses. Match by column even when a row has gaps.
function columns(line: string, ext: string) {
  const cells = new Map<string, string>()
  if (ext === 'xlsx') {
    for (const point of line.split(' · ')) {
      const m = point.match(/^([A-Z]+)\d+\s+(.*)$/)
      if (m) cells.set(m[1], m[2].trim())
    }
  } else {
    const values = delimited(line, ext === 'tsv' ? '\t' : ',')
    for (const [i, value] of values.entries()) cells.set(String(i), value)
  }
  return cells
}

export function readTable(doc: Evidence, topic: Lens, subject: string): Detail | undefined {
  const ext = doc.name.split('.').at(-1)?.toLowerCase()
  if (!ext || !['csv', 'tsv', 'xlsx'].includes(ext)) return
  const lines = doc.text.split(/\r?\n/).filter(Boolean)
  if (lines.length < 2) return
  const rows = lines.slice(0, 101).map((line) => columns(line, ext))
  const first = rows.findIndex((row) => row.size >= 2)
  if (first < 0) return
  const header = rows[first]
  const pattern = lenses[topic].pattern
  const companyCol = [...header].find(([, v]) => /公司|企业|标的|证券简称|company/i.test(v))?.[0]
  const companyTable = companyCol !== undefined
  const selected = rows
    .slice(first + 1)
    .filter((r) => !companyTable || normalizedCompany(r.get(companyCol) ?? '') === normalizedCompany(subject))
  const details: string[] = []
  for (const row of selected) {
    const entries = [...row].filter(([, v]) => !!v)
    const horizontal = entries.some(([, value]) => pattern.test(value))
    if (!horizontal && topic !== 'overview' && ![...header.values()].some((v) => pattern.test(v))) continue
    const values = entries
      .filter(([col]) => col !== companyCol)
      .map(([col, v]) => {
        const label = header.get(col)
        return label ? label + ' ' + v : v
      })
    if (values.length) details.push(values.join('，'))
  }
  if (!details.length) return
  return { ref: doc.ref!, name: subject, excerpt: details.slice(-3).join('；').slice(0, 290) }
}
