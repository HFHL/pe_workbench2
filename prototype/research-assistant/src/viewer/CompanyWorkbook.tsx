import { useState, useRef } from 'react'
import { IconFileSpreadsheet } from '@tabler/icons-react'
import { bookFor } from '../personal'
import { useDesk } from '../useDesk'
import { originalIssuer } from '../filing'
import { latestWorkbook } from '../importedModel'
import type { Company } from '../board'
import type { Evidence } from '../types'
import { extension, originalsFor, prepareUpload, saveOriginals } from './originals'
import { OriginalView } from './OriginalView'

function workbooks(c: Company) {
  const books = new Map<string, Evidence>()
  const current = latestWorkbook(c.primary)
  const primary = c.primary?.docs.find((d) => d.ref?.endsWith('-snapshot-1'))
  // One workbook can be cited at several coordinates and alongside a PDF.
  // Use its actual model sheet and show the file only once.
  for (const doc of [bookFor(c.owner), current, primary, ...c.materials]) {
    if (!doc || (doc.imported && doc.imported.name !== c.name) || originalIssuer(doc, c.name)) continue
    const xlsx = originalsFor(doc).find((f) => extension(f.name) === 'xlsx')
    if (xlsx) {
      if (!books.has(xlsx.id)) books.set(xlsx.id, { ...doc, original: xlsx })
    } else if (doc.local && doc.filename?.toLowerCase().endsWith('.xlsx') && doc.ref) {
      const key = doc.ref.replace(/^(?:workbook|file)-/, '')
      if (!books.has(key)) books.set(key, doc)
    }
  }
  return books
}

export function CompanyWorkbook({ company }: { company: Company }) {
  const { archiveSources } = useDesk()
  const books = workbooks(company)
  // A background result may add a version while the reader is checking a cell.
  // Keep that file open until the user asks to see the current model.
  const [choice, choose] = useState(() => (company.owner.personal ? (books.keys().next().value ?? '') : ''))
  const [error, fail] = useState('')
  const [loading, busy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const id = books.has(choice) ? choice : books.keys().next().value
  const doc = id && books.get(id)
  async function add(file: File) {
    busy(true)
    fail('')
    try {
      if (extension(file.name) !== 'xlsx') throw Error('请选择 .xlsx 工作簿。')
      const uploaded = await prepareUpload(file)
      if (uploaded.imported && uploaded.imported.name !== company.name)
        throw Error('工作簿标的是' + uploaded.imported.name + '，请核对所属公司。')
      const original = uploaded.original!
      await saveOriginals(new Map([[original.id, file]]))
      archiveSources([{ ...uploaded, entities: [company.name] }])
      choose(original.id)
    } catch (e) {
      fail(e instanceof Error ? e.message : '未能保存工作簿。')
    } finally {
      busy(false)
    }
  }
  if (!doc || !id)
    return (
      <div className="model-empty">
        <IconFileSpreadsheet size={32} stroke={1.5} />
        <span>{company.name} 尚未关联 Excel 原件</span>
        <input
          type="file"
          ref={picker}
          accept=".xlsx"
          hidden
          onChange={(e) => {
            const f = e.currentTarget.files?.[0]
            if (f) void add(f)
            e.currentTarget.value = ''
          }}
        />
        <button className="outline" disabled={loading} onClick={() => picker.current?.click()}>
          {loading ? '正在打开…' : '选择 Excel 工作簿'}
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    )
  return (
    <OriginalView
      key={id}
      doc={doc}
      modelTitle={
        books.size === 1 ? (
          <strong title={doc.original?.name ?? doc.filename}>{doc.original?.name ?? doc.filename}</strong>
        ) : (
          <select aria-label="切换估值工作簿" value={id} onChange={(e) => choose(e.target.value)}>
            {Array.from(books, ([key, d]) => (
              <option value={key} key={key}>
                {d.original?.name ?? d.filename}
              </option>
            ))}
          </select>
        )
      }
    />
  )
}
