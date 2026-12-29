import { workspaceKey, storeSource } from '../../viewer/originals.ts'
import { matchFile, type Directory, type Issuers } from './folder.ts'
import { readPacket, type Kind, type Packet } from './extract.ts'
import { stage, warnings, type Alert, type Company, type Report } from './report.ts'

type Channel = { rows: Report[]; threshold: number; alerts: Alert[] }
// Retain old notices for saved model references. Only local filings are editable.
type Saved = { demo: Channel; local: Channel }
const key = workspaceKey('research.season.pool.v1')
const empty = (): Channel => ({ rows: [], threshold: 3, alerts: [] })
function unpack(raw: string | null): Saved {
  const parsed = JSON.parse(raw ?? 'null')
  const fallback: Saved = { demo: empty(), local: empty() }
  if (!parsed) return fallback
  for (const channel of [parsed.demo, parsed.local]) {
    if (
      !Array.isArray(channel?.rows) ||
      !Array.isArray(channel.alerts) ||
      !Number.isFinite(channel.threshold)
    )
      throw Error('数据格式错误')
  }
  return parsed
}
let lastRaw: string | null = null
function initial(): Saved {
  let data = unpack(null)
  try {
    lastRaw = localStorage.getItem(key)
    data = unpack(lastRaw)
  } catch {}
  return data
}

let saved = initial()
let imports = new AbortController()
let state = {
  ...saved,
  reading: '',
  feedback: '',
  storageError: '',
  folder: '',
  checking: false,
  summary: '',
}
const subscribers = new Set<() => void>()
export function subscribe(callback: () => void) {
  subscribers.add(callback)
  return () => {
    subscribers.delete(callback)
  }
}
export function snapshot() {
  return state
}
function show(next: Partial<typeof state>) {
  state = { ...state, ...next }
  subscribers.forEach((f) => f())
}
// Writers share a lock and verify the exact snapshot used to prepare the change.
function refresh() {
  try {
    const raw = localStorage.getItem(key)
    if (raw === lastRaw) return
    const incoming = unpack(raw)
    lastRaw = raw
    saved = incoming
    show({ ...saved, storageError: '' })
  } catch {
    show({ storageError: '无法读取其他标签页的数据，请检查浏览器存储。' })
  }
}
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === key || !e.key) refresh()
  })

export function stillBound(id: string) {
  try {
    const raw = localStorage.getItem(key)
    if (raw !== lastRaw) return unpack(raw).local.rows.some((row) => row.id === id)
  } catch {
    return false
  }
  return saved.local.rows.some((row) => row.id === id)
}
function persist(next: Partial<Saved>, active = () => true) {
  const before = lastRaw
  const { signal } = imports
  function write() {
    if (signal.aborted || !active()) return false
    const data = { ...saved, ...next }
    let storageError = ''
    try {
      if (localStorage.getItem(key) !== before || lastRaw !== before) {
        refresh()
        show({ storageError: '其他标签页已更新资料，本次未写入，请核对后重试。' })
        return false
      }
      const raw = JSON.stringify(data)
      localStorage.setItem(key, raw)
      lastRaw = raw
    } catch {
      storageError = '浏览器储存空间不足或已禁用。最新变化仅在本标签页中可见。'
    }
    saved = data
    show({ ...saved, storageError })
    return true
  }
  return globalThis.navigator?.locks
    ? navigator.locks.request(key, async () => write())
    : Promise.resolve(write())
}
export function threshold(value: number) {
  if (!Number.isFinite(value) || value <= 0 || value > 100) return
  const channel = saved.local
  void persist({
    local: { ...channel, threshold: value, alerts: warnings(channel.alerts, channel.rows, value) },
  })
}
export function handle(id: string) {
  const channel = saved.local
  void persist({
    local: {
      ...channel,
      alerts: channel.alerts.map((a) => (a.id === id ? { ...a, handled: !a.handled } : a)),
    },
  })
}

async function merge(company: Company, packets: Packet[], remove?: Packet, elapsed?: number) {
  const { local } = saved
  const rows = stage(local.rows, company, packets, undefined, remove)
  if (rows === local.rows) return false
  if (rows[0] && elapsed != null) rows[0].elapsed = elapsed
  return (await persist({ local: { ...local, rows, alerts: warnings(local.alerts, rows, local.threshold) } }))
    ? true
    : null
}
export async function removePacket(row: Report, packet: Packet) {
  if (state.reading || state.checking || row.demo) return
  const { name, code, period, demo } = row
  if (!(await merge({ name, code, period, demo }, [], packet))) return
  show({ feedback: '已移除来源并重新核对。历史提醒保留触发时的依据。' })
}
async function readSource(kind: Kind, file: File, progress: (i: number, n: number) => void) {
  const { signal } = imports
  const packet = await readPacket(kind, file, (i, n) => {
    signal.throwIfAborted()
    progress(i, n)
  })
  signal.throwIfAborted()
  if (typeof window !== 'undefined') {
    const original = await storeSource(file, signal)
    for (const s of [packet.sample, ...packet.fields.map((f) => f.source)]) {
      const page = s.location.match(/^第 (\d+) 页/)
      s.original = page ? { ...original, at: Number(page[1]) } : original
    }
  }
  return packet
}
export async function ingest(company: Company, kind: Kind, files: File[]) {
  if (state.reading || state.checking) return
  const { signal } = imports
  const start = performance.now()
  const packets: Packet[] = [],
    errors: string[] = []
  for (const [index, file] of files.entries()) {
    if (signal.aborted) return false
    const label = index + 1 + ' / ' + files.length + ' · ' + file.name
    show({ reading: '读取 ' + label, feedback: '' })
    try {
      packets.push(
        await readSource(kind, file, (i, n) =>
          show({ reading: label + ' · ' + i + ' / ' + n + (/\.pdf$/i.test(file.name) ? ' 页' : ' 份') }),
        ),
      )
    } catch (error) {
      errors.push(file.name + ' 失败 · ' + (error instanceof Error ? error.message : '无法读取'))
    }
  }
  if (signal.aborted) return false
  const changed =
    packets.length && (await merge(company, packets, undefined, Math.round(performance.now() - start)))
  if (signal.aborted) return false
  if (changed === null) {
    show({ reading: '' })
    return false
  }
  const status = changed
    ? '已核对 ' + company.name + ' ' + company.period + '，重复摘录自动合并。'
    : packets.length
      ? '相同摘录已接入。'
      : ''
  show({ reading: '', feedback: [status, ...errors].join(' ') })
  return !errors.length
}

type Watch = {
  directory: Directory
  issuers: Issuers
  previous: Map<string, { size: number; modified: number; packet: Packet }>
  timer?: ReturnType<typeof setInterval>
}
let watch: Watch | undefined

export function stopWatch() {
  if (!watch) return
  clearInterval(watch.timer)
  watch = undefined
  show({ folder: '', checking: false, summary: '已停止监测，已接入的资料保留。' })
}

// Reset invalidates in-flight scans and imports before clearing the archive.
// Keep legacy demo notices used by read-only approvals intact.
export async function clearLocalFilings({ allowSessionOnly = false } = {}) {
  stopWatch()
  imports.abort()
  imports = new AbortController()
  show({ reading: '', checking: false, summary: '', feedback: '' })
  // A conflict with another tab must always stop the reset. A refused write
  // still clears the in-memory channel, which is sufficient for a rehearsal.
  if (!(await persist({ local: empty() })) || (state.storageError && !allowSessionOnly))
    throw Error('公告记录清除失败')
  return !state.storageError
}

export async function beginWatch(directory: Directory, issuers: Issuers, once = false) {
  if (state.reading || state.checking) return
  stopWatch()
  const job: Watch = { directory, issuers, previous: new Map() }
  watch = job
  if (!once) job.timer = setInterval(() => void checkFolder(false), 30000)
  show({ folder: once ? '' : directory.name })
  await checkFolder()
  if (once && watch === job) watch = undefined
}

export async function checkFolder(force = true) {
  const job = watch
  if (!job || state.checking || state.reading) return
  show({ checking: true, summary: '检查目录中…' })
  let accepted = 0,
    unchanged = 0,
    skipped = 0
  const failed: string[] = []
  try {
    // Stage the entire scan before evaluating alerts to avoid a transient
    // mismatch when both the baseline and the filing changed together.
    const originalRows = saved.local.rows
    const previousFiles = new Map(job.previous)
    let rows = originalRows
    for await (const entry of job.directory.values()) {
      if (job !== watch) return
      const match = matchFile(entry.name, job.issuers)
      if (!match || entry.kind !== 'file') {
        skipped++
        continue
      }
      try {
        const file = await entry.getFile()
        if (job !== watch) return
        const previous = job.previous.get(entry.name)
        if (!force && previous?.size === file.size && previous.modified === file.lastModified) {
          unchanged++
          continue
        }
        const started = performance.now()
        const packet = await readSource(match.kind, file, (index, total) => {
          if (job === watch) show({ summary: entry.name + ' · ' + index + ' / ' + total })
        })
        if (job !== watch) return
        const { name, code, period } = match.company
        const existing = rows.find((r) => r.name === name && r.code === code && r.period === period)
        const same = existing?.packets.find((p) => JSON.stringify(p) === JSON.stringify(packet))
        const replace = existing?.packets.find(
          (p) => previous && JSON.stringify(p) === JSON.stringify(previous.packet),
        )
        if (!same) {
          rows = stage(rows, match.company, [packet], undefined, replace)
          rows[0].elapsed = Math.round(performance.now() - started)
          accepted++
        } else unchanged++
        previousFiles.set(entry.name, {
          size: file.size,
          modified: file.lastModified,
          packet: same ?? packet,
        })
      } catch (error) {
        failed.push(entry.name + ' · ' + (error instanceof Error ? error.message : '无法读取'))
      }
    }
    if (job !== watch) return
    const { local } = saved
    if (rows !== originalRows) {
      if (
        originalRows !== local.rows ||
        !(await persist(
          { local: { ...local, rows, alerts: warnings(local.alerts, rows, local.threshold) } },
          () => watch === job,
        ))
      ) {
        if (watch === job) show({ checking: false, summary: '核对期间资料已更新，请重新检查目录。' })
        return
      }
    }
    if (watch !== job) return
    job.previous = previousFiles
    const summary =
      new Date().toLocaleTimeString('zh-CN') +
      ' · 新增或更新 ' +
      accepted +
      ' 份，未变化 ' +
      unchanged +
      ' 份，跳过 ' +
      skipped +
      ' 项'
    show({
      checking: false,
      summary:
        summary + (failed.length ? '。失败 ' + failed.length + ' 份，' + failed.slice(0, 3).join('；') : ''),
    })
  } catch {
    if (job === watch) {
      stopWatch()
      show({ summary: '读取文件夹失败，已停止监测。请检查权限后重新选择。' })
    }
  }
}
