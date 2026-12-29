import { maxSize, readFile } from '../readFiles.ts'
import type { Evidence, Original, State } from '../types.ts'

export const acceptable =
  '.pdf,.docx,.xlsx,.csv,.tsv,.md,.txt,.png,.jpg,.jpeg,.webp,.gif,.mp3,.wav,.m4a,.mp4,.webm,.srt,.vtt'
export const extension = (name: string) => name.split('.').pop()!.toLowerCase()
export const sizeLabel = (n: number) =>
  n < 1024 ? n + ' B' : n < 1048576 ? Math.ceil(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB'
export const originalLabel = (file: Original) =>
  extension(file.name).toUpperCase() + ' · ' + sizeLabel(file.size)

type CatalogFile = Original & {
  refs: Record<string, number | string>
  personal?: boolean
  company?: string
  text?: string
  pages?: number
}
const local = new Map<string, Original[]>()
const projectFiles: Evidence[] = []
const personalFiles = new Set<string>()
// Only a local, explicitly prepared catalog opts in. A second workspace can
// always be opened with ?workspace=standard, without rewriting its history.
export function personalPreview() {
  return (
    local.has('cx-book') &&
    local.has('tx-base') &&
    new URLSearchParams(location.search).get('workspace') !== 'standard'
  )
}
export function workspaceKey(key: string) {
  return personalPreview() ? 'personal.' + key : key
}
export function catalogId(ref: string) {
  return local.get(ref)?.[0]?.id
}
const headers = { 'X-Workbench-Original': '1' }
export async function loadCatalog() {
  try {
    const response = await fetch('/__originals/index.json', { headers })
    const files: CatalogFile[] = await response.json()
    for (const { id, name, size, refs, company, text, pages, personal } of files) {
      if (!/^[a-f0-9]{64}$/.test(id)) continue
      const file = { id, name, size }
      for (const [ref, at] of Object.entries(refs)) {
        local.set(ref, [...(local.get(ref) ?? []), { ...file, at }])
      }
      if (company) {
        const ref = 'file-' + id
        local.set(ref, [file])
        if (personal && company === '长鑫科技') personalFiles.add(ref)
        projectFiles.push({
          name,
          filename: name,
          ref,
          entities: [company],
          type: extension(name) === 'mp3' ? 'call' : extension(name) === 'xlsx' ? 'sheet' : 'report',
          text: text ?? '',
          location: '项目原件 · ' + originalLabel(file) + (pages ? ' · ' + pages + ' 页' : ''),
          takeaway: text ? '索引来自文件开头，完整内容见原件。' : '未提取正文，请直接查看原件。',
        })
      }
    }
  } catch {
    /* No local catalog in a standalone or offline build. */
  }
}

export function withCatalog(state: State, documents: Evidence[] = projectFiles) {
  if (!documents.length) return state
  const known = new Map(
    [...state.projects.flatMap((p) => p.docs), ...(state.loose ?? [])].map((d) => [d.ref, d]),
  )
  const extra: Evidence[] = []
  let fileGroups = state.fileGroups
  for (const doc of documents) {
    const ref = doc.ref
    if (!ref || (state.personal && documents === projectFiles && !personalFiles.has(ref))) continue
    const existing = known.get(ref)
    if (!existing) {
      known.set(ref, doc)
      extra.push(doc)
    } else if (documents !== projectFiles) {
      // A deliberate import for a second issuer adds a filing, without
      // re-attributing the original or reverting a previous manual move.
      const current = fileGroups?.[ref]?.companies ?? existing.entities ?? []
      const companies = [...new Set([...current, ...(doc.entities ?? [])])]
      if (companies.length > current.length)
        fileGroups = { ...fileGroups, [ref]: { companies, at: Date.now() } }
    }
  }
  if (!extra.length && fileGroups === state.fileGroups) return state
  return { ...state, fileGroups, loose: [...(state.loose ?? []), ...extra] }
}
export function originalsFor(d: Evidence): Original[] {
  if (d.original) return [d.original]
  return local.get(d.ref ?? '') ?? []
}

async function digest(file: File) {
  const raw = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(raw), (b) => b.toString(16).padStart(2, '0')).join('')
}

export async function storeSource(file: File, signal: AbortSignal): Promise<Original> {
  const id = await digest(file)
  await saveOriginals(new Map([[id, file]]), signal)
  return { id, name: file.name, size: file.size }
}

// File handles from the OS can lose access after the picker closes. Read the
// source once. Parsing, fingerprinting and persistence all use the same bytes.
export async function snapshotWorkbook(file: File) {
  if (!personalPreview() || extension(file.name) !== 'xlsx' || !file.size || file.size > maxSize) return file
  const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader()
    const fail = () => reject(new Error('没有读到工作簿，请重新选择文件。'))
    const timer = setTimeout(() => {
      reject(new Error('读取工作簿超时，请重新选择文件。'))
      reader.abort()
    }, 8000)
    reader.onloadend = () => clearTimeout(timer)
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer && reader.result.byteLength === file.size)
        resolve(reader.result)
      else fail()
    }
    reader.onerror = reader.onabort = fail
    try {
      reader.readAsArrayBuffer(file)
    } catch {
      clearTimeout(timer)
      fail()
    }
  })
  return new File([bytes], file.name, {
    type: file.type,
    lastModified: file.lastModified,
  })
}

export function demoOriginal() {
  return personalPreview() ? local.get('tx-base')?.[0] : undefined
}

// Only local catalog entries may use this endpoint. The local server validates
// the content hash before returning the binary. Verify it here, too, on recovery.
export async function readDemoOriginal() {
  const original = demoOriginal()
  if (!original) throw new Error('未找到本机留存的腾讯原表。')
  const file = await fromCatalog(original)
  if (!file) throw new Error('本机留存的腾讯原表未通过校验。')
  return file
}

async function fromCatalog(file: Original, signal?: AbortSignal) {
  const demo = personalPreview()
  if (demo) {
    const deadline = AbortSignal.timeout(6000)
    signal = signal && AbortSignal.any ? AbortSignal.any([signal, deadline]) : deadline
  }
  const response = await fetch('/__originals/' + file.id, { headers, signal })
  if (!response.ok) return
  const copy = new File([await response.blob()], file.name)
  if (demo && (copy.size !== file.size || (await digest(copy)) !== file.id)) return
  return copy
}

export async function prepareUpload(file: File): Promise<Evidence> {
  const ext = extension(file.name)
  if (!file.size) throw new Error('文件为空')
  if (file.size > 50 * 1024 * 1024) throw new Error('文件超过 50 MB')
  if (!acceptable.split(',').includes('.' + ext)) throw new Error('请选择支持的文件格式')
  let evidence: Evidence | undefined
  if (file.size <= maxSize && ['pdf', 'docx', 'xlsx', 'csv', 'tsv', 'txt', 'md'].includes(ext)) {
    try {
      evidence = await readFile(file)
    } catch {
      // A scan or a workbook without a readable first sheet is still an original.
    }
  }
  const id = evidence?.ref?.match(/^workbook-([a-f0-9]{64})$/)?.[1] ?? (await digest(file))
  const original = { id, name: file.name, size: file.size }
  return {
    name: file.name,
    filename: file.name,
    type: 'local',
    text: '',
    local: true,
    takeaway: '未提取可检索的文字，请查看原件。',
    ...evidence,
    original,
    ref: evidence?.ref ?? 'file-' + id,
    location: evidence?.imported ? evidence.location : originalLabel(original),
  }
}

// Keep binaries outside React, localStorage, chat history and exports.
// Wait for transaction completion, not just a successful put request.
function transact<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | void,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    const demo = personalPreview()
    const request = indexedDB.open(demo ? 'personal-originals-v1' : 'research-originals-v1', 1)
    let tx: IDBTransaction | undefined
    let finished = false
    const timeout = () => fail(new DOMException('浏览器存储响应超时。', 'TimeoutError'))
    let timer = demo ? setTimeout(timeout, 3500) : undefined
    const cancel = () => fail(signal?.reason)
    function finish() {
      finished = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', cancel)
    }
    function fail(reason: unknown) {
      if (finished) return
      finish()
      try {
        tx?.abort()
      } catch {
        // Already aborted or committed.
      }
      reject(reason)
    }
    signal?.addEventListener('abort', cancel, { once: true })
    if (demo) request.onblocked = timeout
    request.onupgradeneeded = () => {
      if (finished) request.transaction?.abort()
      else request.result.createObjectStore('files')
    }
    request.onerror = () => fail(request.error)
    request.onsuccess = () => {
      const db = request.result
      try {
        if (finished) return
        clearTimeout(timer)
        if (demo) timer = setTimeout(timeout, 30000)
        tx = db.transaction('files', mode)
        tx.onabort = () => fail(tx?.error)
        const result = run(tx.objectStore('files'))
        tx.oncomplete = () => {
          if (finished) return
          finish()
          resolve(result ? result.result : (undefined as T))
        }
      } catch (error) {
        fail(error)
      } finally {
        db.close()
      }
    }
  })
}
export function saveOriginals(files: Map<string, File>, signal?: AbortSignal) {
  if (!files.size) return Promise.resolve()
  return transact(
    'readwrite',
    (store) => {
      for (const [key, file] of files) store.put(file, key)
    },
    signal,
  )
}
// If the browser cannot write the uploaded file, accepting it is safe only
// when a second, readable copy of these exact bytes is already on this Mac.
export async function saveIntake(files: Map<string, File>, signal: AbortSignal) {
  try {
    await saveOriginals(files, signal)
  } catch (error) {
    const source = demoOriginal()
    if (signal.aborted || !source || files.size !== 1 || !files.has(source.id)) throw error
    await readDemoOriginal()
    signal.throwIfAborted()
  }
}
export const clearOriginals = () => transact('readwrite', (store) => store.clear())
export const legacyKey = (d: Evidence) =>
  d.ref?.match(/^(?:file|workbook)-([a-f0-9]{64})$/)?.[1] ?? 'legacy:' + d.ref

export async function readOriginal(
  doc: Evidence,
  file?: Original,
  signal?: AbortSignal,
): Promise<File | undefined> {
  const key = file?.id ?? legacyKey(doc)
  const localFile =
    local.get(doc.ref ?? '')?.some((f) => f.id === key) ||
    (key === demoOriginal()?.id && (doc.ref === 'workbook-' + key || doc.ref === 'file-' + key))
  if (localFile && file && personalPreview()) {
    // The original is already available locally even when IndexedDB is blocked.
    const copy = await fromCatalog(file, signal).catch(() => undefined)
    signal?.throwIfAborted()
    if (copy) return copy
  }
  const result = await transact<File | undefined>('readonly', (store) => store.get(key), signal).catch((e) => {
    if (!localFile) throw e
  })
  if (result) return result
  if (localFile && file && !signal?.aborted && !personalPreview()) return fromCatalog(file, signal)
}
export async function restoreOriginal(doc: Evidence, expected: Original | undefined, file: File) {
  const id = expected?.id ?? legacyKey(doc)
  if (id.startsWith('legacy:')) {
    const evidence = await readFile(file)
    if (file.name !== doc.filename || !doc.text || doc.text !== evidence.text)
      throw new Error('文件名或摘录不一致，请核对版本。')
  } else if ((await digest(file)) !== id) throw new Error('所选文件与原文件不一致，请核对版本。')
  await saveOriginals(new Map([[id, file]]))
}
