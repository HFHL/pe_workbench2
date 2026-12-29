import { unzipSync } from 'fflate'
import type { Evidence } from './types'
export const maxSize = 10 * 1024 * 1024
export const maxText = 18000
function xmlDoc(data: Uint8Array) {
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(data), 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('无法识别文档结构')
  return doc
}
function nodes(doc: Document | Element, name: string) {
  return Array.from(doc.getElementsByTagNameNS('*', name))
}
export function workbookSheets(workbook: Document, rels: Document) {
  return nodes(workbook, 'sheet').map((s) => {
    const id = s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
    const target =
      nodes(rels, 'Relationship')
        .find((r) => r.getAttribute('Id') === id)
        ?.getAttribute('Target') ?? ''
    return {
      name: s.getAttribute('name') ?? '',
      path: target.startsWith('/') ? target.slice(1) : 'xl/' + target,
    }
  })
}
// Follow the cover's actual cell reference. Do not run Excel formulas, read
// unrelated holdings as issuers, or retain contact details from research covers.
function modelExtract(
  fileName: string,
  cover: Document,
  workbook: Document,
  rels: Document,
  readSheets: (paths: string[]) => Record<string, Uint8Array>,
  shared: (string | null)[],
): Evidence | undefined {
  const sheets = workbookSheets(workbook, rels)
  const sum = sheets.find((s) => /^SOTP$/i.test(s.name))
  if (!sum || !sheets.some((s) => /^cover( page)?$/i.test(s.name) && s.path === 'xl/worksheets/sheet1.xml'))
    return
  const value = (c: Element) => {
    const v = nodes(c, 'v')[0]?.textContent ?? ''
    return (
      (c.getAttribute('t') === 's'
        ? shared[Number(v)]
        : c.getAttribute('t') === 'inlineStr'
          ? c.textContent
          : v
      )?.trim() ?? ''
    )
  }
  const formula = (c: Element) => nodes(c, 'f')[0]?.textContent ?? ''
  const coords = (c: Element) => c.getAttribute('r') ?? ''
  const cells = nodes(cover, 'c')
  const issuer = cells
    .map((c) => value(c).match(/^(.+?)\s*[(（]([0-9]{4,6}\.(?:HK|SH|SZ|BJ))[)）]$/i))
    .find(Boolean)
  if (!issuer) return
  const code = issuer[2].toUpperCase()
  const name = /^0?0700\.HK$/.test(code) && /Tencent|腾讯/i.test(issuer[1]) ? '腾讯控股' : issuer[1].trim()
  const currencyLabel = cells.find((c) => /^currency|^币种/i.test(value(c)))
  const currency = currencyLabel?.nextElementSibling ? value(currencyLabel.nextElementSibling) : ''
  const income = sheets.find((s) => /^IS$/i.test(s.name))
  const paths = [sum.path, ...(income ? [income.path] : [])].filter(
    (p) => /^xl\/worksheets\/sheet\d+\.xml$/.test(p) && p !== 'xl/worksheets/sheet1.xml',
  )
  const tables = readSheets(paths)
  if (!tables[sum.path]) return
  const rows = nodes(xmlDoc(tables[sum.path]), 'c')
  const numeric = (c?: Element) => {
    if (!c || !value(c)) return
    const n = Number(value(c))
    return Number.isFinite(n) ? n : undefined
  }
  const coverTarget = cells.find((c) => /target price|目标价/i.test(value(c)))?.nextElementSibling
  const expression = coverTarget ? formula(coverTarget) : ''
  const ref = expression.match(/^ROUND\(\s*'?SOTP'?!\$?([A-Z]+)\$?(\d+)\s*,\s*0\s*\)/i)
  const priceCell = ref && rows.find((c) => coords(c) === ref[1] + ref[2])
  const targetInput = priceCell ? numeric(priceCell) : undefined
  const target = targetInput === undefined ? undefined : Math.round(targetInput)
  const targetRef = priceCell ? 'SOTP!' + coords(priceCell) : undefined
  const period = expression.match(/(\d+)\s*Month/i)?.[1]
  const cut = rows.find((c) => /less holdco discount/i.test(value(c)))
  const discountCell = cut && rows.find((c) => c.parentNode === cut.parentNode && coords(c).startsWith('D'))
  const rate = numeric(discountCell)
  const discount = rate != null && rate <= 0 && rate >= -1 ? Number((-rate * 100).toFixed(2)) : undefined
  const nav = rows.find((c) => /^NAV$/i.test(value(c)))
  const hk = rows.find((c) => /^HK\$\/sh/i.test(value(c)))
  const navCell =
    nav &&
    hk &&
    rows.find(
      (c) =>
        c.parentNode === nav.parentNode && coords(c).replace(/\d/g, '') === coords(hk).replace(/\d/g, ''),
    )
  const navRef = navCell ? 'SOTP!' + coords(navCell) : undefined
  const cachedNav = numeric(navCell)
  const evidence = [
    ['项目', '工作簿内容', '位置'],
    ['证券', issuer[0], 'Cover Page!' + coords(cells.find((c) => value(c) === issuer[0])!)],
  ]
  if (target != null && coverTarget && targetRef)
    evidence.push([
      '封面目标价',
      target + ' ' + currency,
      'Cover Page!' + coords(coverTarget) + ' ← ' + targetRef,
    ])
  if (discount != null && discountCell)
    evidence.push(['控股公司折价', discount + '%', 'SOTP!' + coords(discountCell)])
  if (navRef)
    evidence.push(['每股净资产估值', cachedNav == null ? '无缓存结果' : cachedNav + ' HKD（缓存）', navRef])
  let actual: string | undefined, forecast: string | undefined
  if (income && tables[income.path]) {
    // Only the year header is needed from the large financial statement.
    const start = new TextDecoder().decode(tables[income.path].subarray(0, 128 * 1024))
    const end = start.lastIndexOf('</row>')
    if (end > 0 && start.includes('<sheetData>')) {
      const header = xmlDoc(new TextEncoder().encode(start.slice(0, end + 6) + '</sheetData></worksheet>'))
      for (const row of nodes(header, 'row').slice(0, 6)) {
        const dates = nodes(row, 'c')
        const idx = dates.findIndex(
          (c, i) => i > 0 && /^20\d\dE$/i.test(value(c)) && /^20\d\d$/.test(value(dates[i - 1])),
        )
        if (idx > 0) {
          actual = value(dates[idx - 1])
          forecast = value(dates[idx])
          evidence.push([
            '实际 / 预测',
            actual + ' / ' + forecast,
            'IS!' + coords(dates[idx - 1]) + ':' + coords(dates[idx]),
          ])
          break
        }
      }
    }
  }
  const currencyName = currency === 'HKD' ? '港元' : currency || '币种未标明'
  const imported = {
    name,
    code,
    method: '分部估值（SOTP）',
    currency: currencyName,
    target,
    targetRef,
    period,
    actual,
    forecast,
    discount,
    navRef,
    cachedNav,
    sheets: sheets.map((s) => s.name),
  }
  const text =
    name +
    '（' +
    code +
    '）采用分部估值法。' +
    (target != null
      ? '封面' + (period ? ' ' + period + ' 个月' : '') + '目标价为 ' + target + ' ' + currencyName + '。'
      : '') +
    (actual && forecast ? '实际数据截至 ' + actual + ' 年，预测从 ' + forecast.slice(0, 4) + ' 年开始。' : '')
  const takeaway =
    (targetRef ? '封面引用 ' + targetRef + '，' : '') +
    (navRef && cachedNav == null ? navRef + ' 没有缓存结果。' : '') +
    '本地只读提取，未重新计算工作簿。'
  return {
    type: 'sheet',
    local: true,
    filename: fileName,
    name: fileName,
    location: 'Cover Page · SOTP' + (actual ? ' · IS' : ''),
    text,
    takeaway,
    entities: [name],
    imported,
    rows: evidence,
  }
}

async function office(data: Uint8Array, word: boolean, fileName: string) {
  let size = 0
  const readSheets = (paths: string[]) =>
    unzipSync(data, {
      filter: (f) => {
        if (!paths.includes(f.name)) return false
        size += f.originalSize
        if (size > 12 * 1024 * 1024) throw new Error('展开后文件过大，请粘贴关键段落')
        return true
      },
    })
  const files = readSheets(
    word
      ? ['word/document.xml']
      : ['xl/worksheets/sheet1.xml', 'xl/sharedStrings.xml', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels'],
  )
  if (word)
    return nodes(xmlDoc(files['word/document.xml']), 'p')
      .map((p) => p.textContent)
      .join('\n')
  const shared = files['xl/sharedStrings.xml']
    ? nodes(xmlDoc(files['xl/sharedStrings.xml']), 'si').map((e) => e.textContent)
    : []
  if (!files['xl/worksheets/sheet1.xml']) throw new Error('找不到第一张表，请另存为 CSV')
  const first = xmlDoc(files['xl/worksheets/sheet1.xml'])
  if (files['xl/workbook.xml'] && files['xl/_rels/workbook.xml.rels']) {
    const imported = modelExtract(
      fileName,
      first,
      xmlDoc(files['xl/workbook.xml']),
      xmlDoc(files['xl/_rels/workbook.xml.rels']),
      readSheets,
      shared,
    )
    if (imported) return imported
  }
  return nodes(first, 'row')
    .slice(0, 100)
    .map((row) =>
      nodes(row, 'c')
        .map((c) => {
          const value = nodes(c, 'v')[0]?.textContent ?? ''
          const type = c.getAttribute('t')
          return (
            (c.getAttribute('r') || '') +
            ' ' +
            (type === 's' ? shared[Number(value)] || '' : type === 'inlineStr' ? c.textContent : value)
          )
        })
        .join(' · '),
    )
    .join('\n')
}
// Read the stored numeric value from a catalogued workbook without running formulas.
export function savedNumber(data: Uint8Array, address: string) {
  const [name, cell] = address.split('!')
  const parts = (...names: string[]) => unzipSync(data, { filter: (entry) => names.includes(entry.name) })
  const headers = parts('xl/workbook.xml', 'xl/_rels/workbook.xml.rels')
  const sheet = workbookSheets(
    xmlDoc(headers['xl/workbook.xml']),
    xmlDoc(headers['xl/_rels/workbook.xml.rels']),
  ).find((s) => s.name === name)
  if (!sheet) return
  const target = nodes(xmlDoc(parts(sheet.path)[sheet.path]), 'c').find((c) => c.getAttribute('r') === cell)
  if (!target || !['n', null].includes(target.getAttribute('t'))) return
  const value = nodes(target, 'v')[0]?.textContent?.trim()
  return value && Number.isFinite(Number(value)) ? Number(value) : undefined
}
export async function* pdfPages(data: Uint8Array, startAt = 1) {
  const pdf = await import('pdfjs-dist')
  const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdf.GlobalWorkerOptions.workerSrc = worker
  const base = import.meta.env?.DEV ? '/node_modules/pdfjs-dist/' : '/pdfjs/'
  const job = pdf.getDocument({
    data,
    isEvalSupported: false,
    stopAtErrors: true,
    cMapUrl: base + 'cmaps/',
    cMapPacked: true,
  })
  try {
    const doc = await job.promise
    for (let i = startAt; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const part = await page.getTextContent()
      const line = part.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .trim()
      page.cleanup()
      yield { number: i, text: line, total: doc.numPages }
    }
  } finally {
    await job.destroy()
  }
}
export async function readFile(file: File): Promise<Evidence> {
  if (!file.size) throw new Error('文件为空')
  if (file.size > maxSize) throw new Error('文件超过 10 MB，请粘贴关键段落')
  const ext = file.name.split('.').at(-1)?.toLowerCase() || ''
  let text = '',
    location = '文本摘录'
  if (ext === 'pdf') {
    for await (const page of pdfPages(new Uint8Array(await file.arrayBuffer()))) {
      if (page.text) text += '第 ' + page.number + ' 页\n' + page.text + '\n'
      if (page.number === 12 || text.length >= maxText) break
    }
    location = '前 12 页内'
  } else if (ext === 'docx' || ext === 'xlsx') {
    const bytes = await file.arrayBuffer()
    const result = await office(new Uint8Array(bytes), ext === 'docx', file.name)
    if (typeof result !== 'string') {
      const digest = await crypto.subtle.digest('SHA-256', bytes)
      return {
        ...result,
        ref:
          'workbook-' + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(''),
      }
    }
    text = result
    location = ext === 'docx' ? '正文摘录' : '首表前 100 行内'
  } else if (['txt', 'md', 'csv', 'tsv'].includes(ext)) {
    text = await file.text()
  } else throw new Error('请选择支持的文件格式')
  text = text.trim()
  if (!text) throw new Error('没有提取到文字。请粘贴原文摘录')
  return {
    name: file.name,
    type: 'local',
    filename: file.name,
    text: text.slice(0, maxText),
    location,
    takeaway: '本机提取的部分文本，表格格式与原文可能有差异。请核对原件。',
    local: true,
  }
}
