import { material } from './personal.ts'
import { pdfPages, savedNumber } from './readFiles.ts'
import { originalsFor, readOriginal } from './viewer/originals.ts'
import type { Dialogue, Evidence, Project, ReplyStep, State } from './types.ts'

type Cash = { reported: number; adjusted: number }
export function cashFromPage(text: string, quarter: '二' | '三'): Cash {
  const line = text.replace(/\s/g, '')
  const reported = line.match(/二零二六年第([二三])季，本集團錄得負自由現金流人民幣(\d+)億元/)
  const adjusted = line.match(/若剔除算力採購的預付款項?，我們的自由現金流(?:為|將轉正至)人民幣(\d+)億元/)
  if (reported?.[1] !== quarter || !adjusted) throw Error('未找到该季度的两项现金流披露')
  return { reported: -Number(reported[2]), adjusted: Number(adjusted[1]) }
}
export function prepayments(q2: Cash, q3: Cash) {
  const second = q2.adjusted - q2.reported
  const third = q3.adjusted - q3.reported
  const difference = q2.adjusted - q3.adjusted
  return {
    detail: `二季度　${q2.adjusted} − (${q2.reported}) = ${second} 亿元\n三季度　${q3.adjusted} − (${q3.reported}) = ${third} 亿元`,
    answer: `主要是提前支付了算力采购款。对照腾讯披露的两种现金流口径，估算二季度预付约 ${second} 亿元，三季度约 ${third} 亿元。\n剔除预付后，两季自由现金流都为正，分别为 ${q2.adjusted} 亿和 ${q3.adjusted} 亿元。三季度仍比二季度少了 ${difference} 亿元。`,
  }
}

// Use the same readout clock for the opening, the answer and queued turns.
// Keep numbers intact so an intermediate frame never shows a different value.
export function replyFrames(text: string) {
  let at = 0
  const frames: { at: number; end: number }[] = []
  for (const match of text.matchAll(/[+−-]?\d+(?:\.\d+)?%?|[a-z]+|./gisu)) {
    const token = match[0]
    at += token === ' ' ? 25 : 74 + Math.min(150, (token.length - 1) * 34)
    frames.push({ at, end: match.index + token.length })
    if (/[。！？\n]/.test(token)) at += 300
    else if (/[，、；]/.test(token)) at += 135
  }
  return frames
}
const duration = (text: string) => replyFrames(text).at(-1)?.at ?? 0
export const confirmationDelay = 650

// Commands take effect immediately. Their acknowledgements share the chat's
// reading order with uploaded files and research, even after a reload.
export function replySchedule(turns: Dialogue[] = []) {
  const starts = new Map<string, number>()
  let after = 0
  for (const turn of turns) {
    if (turn.preparing) return { starts, after, pending: turn }
    if (!turn.confirmed && !turn.trace) continue
    const earliest = turn.trace ? turn.trace.finished + 300 : turn.at + confirmationDelay
    const start = Math.max(earliest, after)
    starts.set(turn.id, start)
    after = start + duration(turn.answer) + 250
  }
  return { starts, after, pending: undefined }
}

function openingFor(m: Dialogue) {
  const refs = m.refs
  if (!refs?.length) return
  if (m.calculation === 'prepayments') return '我把这两季的现金支出拆开算一下。'
  if (m.followUp === 'cash') return '我先对照一下腾讯最近两季的业绩。'
  if (m.followUp === 'games') return '我分开看看本土和海外游戏的表现。'
  if (m.followUp === 'ads') return '我先看看广告收入和毛利的变化。'
  if (m.followUp === 'growth') return '我按业务拆开看看增长来自哪里。'
  if (m.event === 'hbm') return '我核对一下两版工作簿的 HBM 收入。'
  if (m.basis) return '我对照一下这版模型用到的原件。'
  if (refs.includes('cx-base') && refs.includes('cx-book')) return '我先对照一下原表和复核版的估值。'
  if (refs.includes('verified-checks')) return '我先核对一下模型的验收记录。'
  if (refs.length === 1 && refs[0].endsWith('-framework')) return '我先看看投资框架里的假设。'
  if (refs.length === 1 && refs[0] === 'tx-q3') return '我回到腾讯三季度业绩里看一下。'
  return '我先核对一下手头的资料。'
}

// Retain the turn's identity across reloads. Only publish the answer after the
// matching local sources are available. Never replace intervening messages.
export function queueReply(s: State): State {
  const message = s.dialogue?.at(-1)
  if (!message?.question || !message.owner || message.notice || message.confirmed || !message.answer) return s
  return {
    ...s,
    dialogue: [
      ...s.dialogue!.slice(0, -1),
      { ...message, opening: openingFor(message), preparing: message.answer, answer: '' },
    ],
  }
}
export function completeReply(s: State, id: string, answer: string, trace: Dialogue['trace']): State {
  if (!s.dialogue?.some((m) => m.id === id && m.preparing)) return s
  return {
    ...s,
    dialogue: s.dialogue.map((m) => (m.id === id ? { ...m, preparing: undefined, answer, trace } : m)),
  }
}

export async function checkedOriginal(doc: Evidence, signal: AbortSignal) {
  const original = originalsFor(doc)[0]
  if (!original) throw Error('缺少本机原件')
  const file = await readOriginal(doc, original, signal)
  if (!file || file.size !== original.size) throw Error('无法读取本机原件')
  const data = await file.arrayBuffer()
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  if (Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('') !== original.id)
    throw Error('文件版本不符')
  signal.throwIfAborted()
  return new Uint8Array(data)
}

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const stop = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal.addEventListener('abort', stop, { once: true })
  })
}
export type ReplyProgress = {
  id: string
  done: ReplyStep[]
  active: string
  openingAt?: number
  waiting?: boolean
}
export async function prepareReply(
  m: Dialogue,
  p: Project,
  signal: AbortSignal,
  update: (v: ReplyProgress) => void,
  { after = 0, reduced = false } = {},
) {
  const wait = after - Date.now()
  if (!reduced && wait > 0) {
    update({ id: m.id, done: [], active: '等待上一条回复', waiting: true })
    await pause(wait, signal)
  }
  if (m.opening) {
    update({ id: m.id, done: [], active: '正在回复', openingAt: Date.now() + 430 })
    await pause(reduced ? 750 : 430 + duration(m.opening) + 520, signal)
  }
  const start = Date.now()
  const steps: ReplyStep[] = []
  const show = (active: string) => update({ id: m.id, done: [...steps], active })
  const refs = m.refs ?? []
  const quarters =
    refs.includes('tx-q3') && refs.includes('tx-h1') && (m.calculation || m.followUp === 'cash')
  const cash: Record<string, Cash> = {}
  let answer = m.preparing!
  const finish = () => ({ answer, trace: { steps, finished: Date.now(), elapsed: Date.now() - start } })
  show(refs.length ? '查找相关资料' : '正在整理回复')
  await pause(refs.length ? 900 : 1150, signal)
  for (const ref of refs) {
    const doc = ref === 'verified-checks' ? material(ref) : p.docs.find((d) => d.ref === ref)
    const caption = doc?.name.replace(/^.+? · /, '').replace(/\.(xlsx|pdf)$/i, '') ?? '本机原件'
    const address = m.event === 'hbm' ? 'Assumption!AI13' : doc && originalsFor(doc)[0]?.at
    const price =
      (ref === 'cx-base' || ref === 'cx-book') &&
      typeof address === 'string' &&
      (!m.event || m.event === 'hbm')
    const label = quarters
      ? '读取 ' + caption + ' · 第 17 页'
      : price
        ? (ref === 'cx-base' ? '读取原模型' : '读取复核版') + ' · ' + address
        : '核对原件 · ' + caption
    show(label)
    try {
      const since = Date.now()
      if (!doc) throw Error('缺少资料')
      const data = await checkedOriginal(doc, signal)
      let detail = '已核对文件版本'
      if (quarters) {
        for await (const page of pdfPages(data, 17)) {
          signal.throwIfAborted()
          cash[ref] = cashFromPage(page.text, ref === 'tx-h1' ? '二' : '三')
          break
        }
        if (!cash[ref]) throw Error('缺少现金流附注')
        detail = '自由现金流 ' + cash[ref].reported + ' 亿元'
      } else if (price) {
        const value = savedNumber(data, address)
        if (value == null) throw Error('缺少原表保存值')
        detail =
          m.event === 'hbm'
            ? '单元格保存值折合 ' + (value / 100).toFixed(2) + ' 亿元'
            : '单元格保存值 ' + value + ' 元/股'
      }
      await pause(Math.max(0, (quarters ? 2200 : 1800) - (Date.now() - since)), signal)
      steps.push({ label, detail })
    } catch {
      signal.throwIfAborted()
      steps.push({ label, detail: '未能核对', failed: true })
      answer = '这次没能核对《' + caption + '》。请确认本机原件可用后再试。'
      return finish()
    }
  }
  if (m.calculation === 'prepayments') {
    const label = '计算算力预付款'
    show(label)
    const result = prepayments(cash['tx-h1'], cash['tx-q3'])
    answer = result.answer
    await pause(1850, signal)
    steps.push({ label, detail: result.detail })
  }
  if (refs.length) {
    show('正在整理回复')
    await pause(900, signal)
  }
  return finish()
}
