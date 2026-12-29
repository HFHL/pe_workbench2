import type {
  XlsxCellAddress,
  XlsxChart,
  XlsxDisplayedCell,
  XlsxSheetData,
  XlsxViewerController,
} from '@extend-ai/react-xlsx'
import { format } from 'ssf'
import { strFromU8, unzipSync } from 'fflate'
import { workbookSheets } from '../readFiles'

function letters(n: number): string {
  return (n > 26 ? letters(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + ((n - 1) % 26))
}
export function address(cell: XlsxCellAddress) {
  return letters(cell.col + 1) + (cell.row + 1)
}
export function position(value: string) {
  const parts = value
    .trim()
    .toUpperCase()
    .replaceAll('$', '')
    .match(/^([A-Z]{1,3})([1-9]\d{0,6})$/)
  if (!parts) return
  const col = Array.from(parts[1]).reduce((n, c) => 26 * n + c.charCodeAt(0) - 64, 0)
  const row = Number(parts[2])
  if (col <= 16384 && row <= 1048576) return { col: col - 1, row: row - 1 }
}

// The viewer stores every formula result as a string. Only for ambiguous
// values, look up the original OOXML cell type once per worksheet. This
// distinguishes a deliberate empty text result from an empty numeric cache.
export function textResults(bytes: ArrayBuffer) {
  const read = (path: string) =>
    unzipSync(new Uint8Array(bytes), { filter: (entry) => entry.name === path })[path]
  const xml = (path: string) => new DOMParser().parseFromString(strFromU8(read(path)), 'application/xml')
  const sheets = new Map<string, Set<string>>()
  let paths: ReturnType<typeof workbookSheets> | undefined
  return (name: string, ref: string) => {
    let refs = sheets.get(name)
    if (!refs) {
      refs = new Set<string>()
      sheets.set(name, refs)
      try {
        paths ??= workbookSheets(xml('xl/workbook.xml'), xml('xl/_rels/workbook.xml.rels'))
        const path = paths.find((s) => s.name === name)?.path
        if (!path) return false
        // Avoid a second DOM of the entire worksheet, which can be very large.
        const cells = strFromU8(read(path)).matchAll(/<(?:[\w.-]+:)?c\s[^<>]*>/g)
        for (const [tag] of cells) {
          if (!/\st\s*=\s*['"]str['"]/.test(tag)) continue
          const addr = tag.match(/\sr\s*=\s*['"]([A-Z]+\d+)['"]/i)?.[1]
          if (addr) refs.add(addr)
        }
      } catch {
        /* Non-standard packages may lack a worksheet relationship. */
      }
    }
    return refs.has(ref)
  }
}

// A viewer must not replace an analyst's saved value with the engine's recalculation.
export function savedText(
  cell: XlsxDisplayedCell,
  sheet: XlsxSheetData | undefined,
  isText: ReturnType<typeof textResults>,
) {
  if (!cell.formula || !sheet) return cell.formatted
  const ref = address(cell)
  const cached = sheet.cachedFormulaValues[ref]
  if (cached == null) return '无缓存值'
  if (cached === '') return isText(sheet.name, ref) ? '' : '无缓存值'
  if (cell.numberFormat === '@' || (typeof cell.raw !== 'number' && isText(sheet.name, ref))) return cached
  if (typeof cell.raw === 'boolean' && (cached === '1' || cached === '0')) return String(cached === '1')
  const value = Number(cached)
  if (!Number.isFinite(value)) return cached
  if (
    typeof cell.raw === 'number' &&
    cell.raw === value &&
    !(value === 0 && cell.numberFormat?.includes(';'))
  )
    return cell.formatted
  try {
    return cell.numberFormat ? format(cell.numberFormat, value) : cached
  } catch {
    return cached
  }
}

// The Office renderer uses legendPos even when Excel overrides it with a
// custom, full-width layout below the plot. Honor those stored coordinates.
function legendLayout(xml: string, chart: XlsxChart, width: number) {
  if (!xml.includes('manualLayout') || !xml.includes('legendPos')) return xml
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const legend = doc.getElementsByTagNameNS('*', 'legend')[0]
  const layout = legend?.getElementsByTagNameNS('*', 'manualLayout')[0]
  const pos = legend?.getElementsByTagNameNS('*', 'legendPos')[0]
  if (!layout || !pos) return xml
  const n = (tag: string) => Number(layout.getElementsByTagNameNS('*', tag)[0]?.getAttribute('val'))
  if (n('w') >= 0.8 && n('y') >= 0.8 && pos.getAttribute('val') !== 'b') {
    pos.setAttribute('val', 'b')
    // Size long horizontal category labels to the space between ticks.
    const labels = chart.series[0]?.categories ?? []
    const axis = doc.getElementsByTagNameNS('*', 'catAx')[0]
    const font = axis?.getElementsByTagNameNS('*', 'defRPr')[0]
    const size = Number(font?.getAttribute('sz'))
    if (font && size && labels.length) {
      const fit = (width * 100) / Math.max(1, labels.join('').length * 10)
      if (fit < size) font.setAttribute('sz', String(Math.max(Math.round(size * 0.76), Math.round(fit))))
    }
    return new XMLSerializer().serializeToString(doc)
  }
  return xml
}

// react-xlsx 0.27 snapshots exclusions when parsing. Its read-only unhide changes
// the grid layout but leaves a fully hidden series empty. Reproject only those
// series whose chart occupied a fully collapsed row or column band.
export function chartRenderer(
  render: XlsxViewerController['renderChartAsync'],
  revealed: Set<string>,
): XlsxViewerController['renderChartAsync'] {
  if (!render) return render
  return (chart, source, w, h) => {
    const xml = legendLayout(source.xml, chart, w)
    if (xml !== source.xml) source = { ...source, xml }
    if (!revealed.has(chart.id)) return render(chart, source, w, h)
    const sourceSeries = (source.sourceSeries ?? chart.series).map((series) => {
      const excluded = series.raw?.chartExcludedPointIndices
      if (!Array.isArray(excluded) || !excluded.length || excluded.length !== series.values.length)
        return series
      return { ...series, raw: { ...series.raw, chartExcludedPointIndices: [] } }
    })
    return render(chart, { ...source, sourceSeries }, w, h)
  }
}
