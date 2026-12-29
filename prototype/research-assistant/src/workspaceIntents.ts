import { creationTarget, identify, unquoted } from './intent.ts'
import { watchFromText } from './routing.ts'
import { filedUnder, moveFile, setFiling } from './filing.ts'
import type { Company } from './board.ts'
import type { Evidence, Filing, Project, State } from './types.ts'

export const navigation =
  /^(?:请|帮我|带我|我想|先|再|麻烦|能不能|可以)*(?:打开|查看|切换到|进入|跳转到|回到|返回|去看|调出|看看|去|看一下)\s*/
export const dismiss =
  /^(?:返回|回到|回去|关闭|收起)(?:上一步|原文|对照|对比|比较|刚才的(?:页面|稿子|工作稿)|上一页)?[。！!]*$/

export function subjectsIn(text: string, firms: Company[]) {
  const topic = creationTarget(text) ?? unquoted(text.replace(navigation, '')).replace(/＿+/g, '')
  const named = identify(
    topic,
    firms.map((c) => c.name),
    'document',
  )
  const matches = firms.filter(
    (c) => named.includes(c.name) || (!!c.code && topic.toUpperCase().includes(c.code.toUpperCase())),
  )
  return { matches, unknown: named.filter((n) => !firms.some((c) => c.name === n)) }
}

export function ordinal(text: string) {
  const match = text.match(/第\s*([一二两三四五六七八九十]|\d+)\s*(?:个|篇|份|条|项|家|封|本)/)
  if (!match) return
  return (Number(match[1]) || '零一二三四五六七八九十'.indexOf(match[1].replace('两', '二'))) - 1
}

export function lookup(text: string) {
  const found = text.match(
    /^(?:请|帮我|想|从|在|去)*(?:资料库(?:里|中)?)?\s*(?:搜索|查找|检索|搜一下|找一下|找找|搜一搜|搜|找出)(?:资料库(?:里|中)?的?)?\s*(.*)$/,
  )
  if (!found) return
  return found[1]
    .replace(/^(?:有关|关于|包含|关键字|关键词|：|\s|[“《「"'])+/, '')
    .replace(/(?:[”」》"']|的资料|的文件|的原文|的公告|[。？！!?\s])+$/, '')
}

export function watchRequest(p: Project, text: string) {
  const rule = watchFromText(p, text)
  if (
    text.match(
      /股价|现价|收盘价|市场份额|市占率|毛利率|良率|续费率|库存|应收账款周转天数|订阅收入占比|订单增速|销售额|营业收入|净利率/g,
    )?.length !== 1 ||
    text.match(/(低于|跌破|小于|不足|高于|超过|大于|突破|升至)\s*-?\d/g)?.length !== 1 ||
    !Number.isFinite(rule.threshold) ||
    /连续|累计|同比|环比|季度|每季|分钟/.test(text)
  )
    return
  if (/每周/.test(text)) rule.frequency = '每周'
  const unit =
    rule.metric === '收盘价'
      ? '元'
      : /库存/.test(rule.metric)
        ? '周'
        : /天数/.test(rule.metric)
          ? '天'
          : /销售额|营业收入/.test(rule.metric)
            ? '亿元'
            : '%'
  // The legacy dialog parser supplies a default unit. Reject an unrecognised
  // suffix in chat, where there is no editable field to correct that default.
  const tail =
    text
      .match(/(?:低于|跌破|小于|不足|高于|超过|大于|突破|升至)\s*-?\d+(?:\.\d+)?\s*(.*)$/)?.[1]
      ?.replace('％', '%') ?? ''
  const rest = tail.startsWith(unit) ? tail.slice(unit.length) : tail
  if (
    rule.unit !== unit ||
    !/^(?:$|[\s，,。！？?!]|时|就|则|的时|后|提醒|通知|跟踪|预警|报警|告诉|发|请|给我|持续|为期)/.test(rest)
  )
    return
  return rule
}

export type FilingChange = { ref: string; before?: Filing; after: Filing }
export function fileSelection(state: State, docs: Evidence[], to: string) {
  let next = state
  const changes: FilingChange[] = []
  for (const doc of docs) {
    const from = filedUnder(state, doc)
    // A multi-company record needs an explicit origin. Never remove its other links.
    if (!doc.ref || from.length > 1) return
    if ((from[0] ?? '') === to) continue
    const moved = moveFile(next, doc.ref, from[0] ?? '', to)
    if (moved === next) return
    changes.push({ ref: doc.ref, before: state.fileGroups?.[doc.ref], after: moved.fileGroups![doc.ref] })
    next = moved
  }
  return { next, changes }
}
export function undoFiling(state: State, changes: FilingChange[]) {
  if (changes.some((c) => state.fileGroups?.[c.ref] !== c.after)) return state
  return changes.reduce((restored, c) => setFiling(restored, c.ref, c.before), state)
}
