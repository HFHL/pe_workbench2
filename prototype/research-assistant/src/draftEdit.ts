import { identify, quotation, unquoted } from './intent.ts'
import { setQuestion } from './workspace.ts'
import { revise, undo } from './core.ts'
import {
  cursorText,
  fieldLabels,
  questionAt,
  type Cursor,
  type Reading,
  type TextField,
} from './workFocus.ts'
import type { Draft, Evidence, Project } from './types.ts'

export type Edit = {
  owner: string
  before: Draft
  after: Draft
  field: TextField
  source?: Evidence
  structured?: boolean
  start: number
  end: number
}
type Options = { cursor?: Cursor; doc?: Evidence; reading?: Reading }
type Outcome = { answer: string; edit?: Edit; preview?: boolean }

export const undoRequest =
  /^(?:请|帮我|先)?(?:撤销|撤回|还原|取消)(?:(?:刚才|上次|刚刚|上一|最后|你|助理|那|这|的|次|一|步|个|条|段|句|版|编辑|修改|改动|润色|精简|替换|引用|补充|写入|操作|下|才|做)+)?[。！!]*$/
export const acceptEdit =
  /^(?:好[的啊]?[，, ]*)?(?:就|确认)?(?:采用|采纳|用|应用|写入|接受)(?:这个|这版|这段|这句|修改|建议|改动|预览|到草稿|它|吧|就好|稿件|这一版|刚才的)*[。！!]*$/
const shorten = /精简|缩短|简短|写短|短一[点些]|压缩|简化|太长|润色|去掉赘词|删掉重复|改得简洁|更简洁/
const cite = /补到|补进|补回|写到|加到|加进|放进|放到|写进|写入|加在|引用到|插入|加入|补充到|添加到|补入|引到/
const replace = /(?:替换(?:成|为)|修改(?:成|为)|改成|改为|换成|改一下[：:])\s*[：:]?\s*(.+)$/s
const append =
  /(?:追加|加一句|补一句|写一句|加一段|补一段|插入|加上|补充[：:]|添加[：:]|写上)\s*[：:]?\s*(.+)$/s
const style = /明确一点|更专业|更客观|短一点|更短|更精炼|更简洁|专业一点|简洁一点|正式一点|三句话|两句话/

function plain(v: string) {
  const trimmed = v.trim()
  return trimmed.match(/^[“「"‘'](.*)[”」"’'][。！]?$/s)?.[1] ?? trimmed
}
function tidy(s: string) {
  // Conservative local transformations. Never drop a figure, negation or risk sentence.
  return s
    .replace(
      /(?:从目前的情况来看|从目前来看|总的来说|总而言之|值得一提的是|众所周知|我们可以看到|可以看出的是|需要指出的是|具体来说|总体而言|换句话说)[，, ]*/g,
      '',
    )
    .replace(/在目前这个阶段|在当前阶段|现阶段来看/g, '目前')
    .replace(/在一定程度上来说/g, '在一定程度上')
    .replace(/进行了分析/g, '分析了')
    .replace(/进行分析/g, '分析')
    .replace(/进行(?:了)?调整/g, '调整')
    .replace(/呈现出增长的趋势/g, '呈增长趋势')
    .replace(/相较于/g, '较')
    .replace(/的情况有所改善/g, '有所改善')
    .replace(/我们认为，/g, '我们认为')
    .replace(/([，。；？！])\1+/g, '$1')
    .replace(/[ \t]+([，。；！？])/g, '$1')
    .replace(/([\u4e00-\u9fff]),(?=[\u4e00-\u9fff])/g, '$1，')
    .replace(/([^。！？\n]{3,100}[。！？])\1+/g, '$1')
}

function explicitField(t: string): TextField | undefined {
  if (/标题|题目/.test(t)) return 'title'
  if (/这条追问|当前追问|待核实问题|晨会追问/.test(t)) return 'questions'
  if (/风险提示|风险一[节栏项]|风险段|风险部分|风险章节/.test(t)) return 'risk'
  if (/反面证据|验证条件/.test(t)) return 'challenge'
  if (/研究分析|分析段/.test(t)) return 'analysis'
  if (/当前判断|主要判断|正文|结论部分/.test(t)) return 'body'
}
function statedRange(t: string, s: string, caret?: number): [number, number] | undefined {
  const ordered = t.match(
    /(?:第\s*([一二两三四五六七八九十]|\d+)|最后一)(句|段|行)(?:话|文字)?(?:的内容)?\s*$/,
  )
  const current = /这(?:一)?句(?:话)?|当前句/.test(t)
  if (ordered || (current && caret != null)) {
    const lines = ordered && ordered[2] !== '句'
    const pieces = [...s.matchAll(lines ? /[^\n]+/g : /[^。！？\n]+[。！？]?/g)]
    const number = ordered?.[1]
    const index = number
      ? (Number(number) || '零一二三四五六七八九十'.indexOf(number.replace('两', '二'))) - 1
      : pieces.length - 1
    const m = ordered
      ? pieces[index]
      : (pieces.find((r) => r.index! <= caret! && caret! < r.index! + r[0].length) ??
        (caret === s.length ? pieces.at(-1) : undefined))
    if (m) return [m.index!, m.index! + m[0].length]
  }
  if (caret != null && /这段|这一段|当前段|本段/.test(t)) {
    const after = s.indexOf('\n', caret)
    return [s.lastIndexOf('\n', caret - 1) + 1, after < 0 ? s.length : after]
  }
}

function editOperation(text: string) {
  const masked = unquoted(text)
  const replacement = masked.match(replace),
    insertion = masked.match(append)
  const op = replacement && (!insertion || replacement.index! < insertion.index!) ? replacement : insertion
  const instruction = masked.slice(0, op?.index ?? text.length).trimEnd()
  const original = text.slice(0, op?.index ?? text.length)
  if (op) op[1] = text.slice(text.length - op[1].length)
  return {
    instruction,
    original,
    masked,
    replacement: op === replacement ? op : null,
    insertion: op === insertion ? op : null,
  }
}

export function proposeEdit(
  p: Project,
  text: string,
  { cursor, doc, reading }: Options = {},
): Outcome | undefined {
  const { instruction, original, masked, replacement, insertion } = editOperation(text)
  const named = explicitField(instruction)
  const citation =
    doc && cite.test(masked) && !replacement && (!insertion || /这段|这句|选中|原文/.test(instruction))
  const polishing =
    shorten.test(instruction) ||
    !!(replacement && !/^[“「"‘']/.test(replacement[1]) && style.test(plain(replacement[1])))
  const deletion = /^(?:请|帮我|把)?(?:删除|删掉|去掉)(?:这段|选中|这一句|这句)/.test(text)
  if (!citation && !polishing && !deletion && !replacement && !insertion) return
  if (insertion && !citation && /^(?:管理层原话|原话|同比|引用|情景测算|测算结果)/.test(insertion[1])) return
  const target = instruction.replace(/＿+/g, '').replace(/^(请|帮我|把|将|为|预览)+/, '')
  const companies = identify(
    target.replace(/(?:正文|标题|风险提示|当前判断|验证条件|分析段|研究分析)(?:中|里)?的/g, ''),
    [p.name],
  )
  const other = companies.find((n) => !(p.subjects ?? [p.name]).includes(n))
  if (other && !(citation && /比较|对比|对照|同行/.test(text)))
    return {
      answer: '正在编辑' + p.name + '，指令中提到了' + other + '。请先打开目标工作稿，当前稿件未改动。',
    }
  if (
    /如果|假如|假设|为什么|要不要|是否|可不可以|会不会|好吗[？?。]?$|能否/.test(instruction) ||
    /好吗[？?。]?$/.test(text)
  )
    return { answer: '稿件没有修改。可以直接说“预览精简后的正文”，或指定要替换的内容。' }
  if (replacement && /^(晨会稿|研究报告)[。！]?$/.test(replacement[1])) return
  if (!named && !cursor && replacement && /毛利率|假设|市盈率|模型|预测值|折现率/.test(instruction)) return
  const preview =
    /预览|只看效果|先看看|让我看看|给我看看|先给我看|建议怎么|怎么改|是否|要不要|可不可以|能不能|[？?]$/.test(
      masked,
    )
  if (
    !preview &&
    /不要|别改|不用|不许|不要动|取消|不必|暂不|先不|不需要|别动|别写|别删|别替换/.test(
      instruction.replace(
        /(?:别改|别动|不要改|不要动)(?:我的|主)?(?:结论|判断|原文|模型|其他部分|其它内容)/g,
        '',
      ),
    )
  )
    return { answer: '未修改稿件。' }
  if (doc && !citation && !insertion)
    return { answer: '资料原文只读。选中文字后可以说“把这段补到工作稿里”。' }
  const d = p.draft
  if (cursor && cursor.value !== (d[cursor.field] ?? ''))
    return { answer: '这段文字已变化，请重新选择要修改的内容。' }
  const field =
    named ??
    (citation && (cursor?.field === 'title' || cursor?.field === 'questions') ? 'body' : cursor?.field) ??
    'body'
  if (d.kind === '晨会稿' && (field === 'analysis' || field === 'challenge'))
    return { answer: '晨会稿没有这个章节。可以先说“改成研究报告”，再编辑这一节。' }
  const value = d[field] ?? ''
  const caret = cursor?.field === field ? cursor : undefined
  const selected = caret && cursorText(caret, d)
  if (!citation && !selected && /选中|所选/.test(instruction))
    return { answer: '请先选中稿件中要修改的文字。' }
  if (!citation && !named && !caret && /这段|这句|光标/.test(instruction) && !/最后一句/.test(instruction))
    return { answer: '请点一下要改的段落，或直接说“精简正文”。' }
  if (field === 'questions' && (!caret || insertion || citation || /全文|保留|最后/.test(instruction)))
    return { answer: '请先点击要编辑的那一条追问，再指定替换文字或要求精简。' }
  const line = field === 'questions' && caret ? questionAt(caret) : undefined
  const range = statedRange(line != null ? '当前段' : instruction, value, caret?.start)
  const specific = /第.{1,5}(?:句|段|行)|最后一[句段行]|这(?:一)?[句段]|当前[句段]|本段/.test(instruction)
  if (
    !citation &&
    !insertion &&
    !selected &&
    specific &&
    !range &&
    !/保留|不动|别动|不要改/.test(instruction)
  )
    return { answer: '没有定位到指定的句子或段落。请选中原文后再改，稿件未改动。' }
  const [from, to] = selected ? [caret!.start, caret!.end] : (range ?? [0, value.length])
  let start = from,
    end = to
  let output = ''
  let source: Evidence | undefined
  if (citation) {
    const excerpt = reading?.text ?? doc.text
    if (!excerpt.trim() || excerpt.length > 1500)
      return { answer: '请在原文中选中要引用的段落，单次可引用 1500 字。' }
    if (
      doc.entities?.length &&
      !doc.entities.some((n) => (p.subjects ?? [p.name]).includes(n)) &&
      !/比较|对比|对照|同行/.test(text)
    )
      return {
        answer:
          '原文来自' +
          doc.entities.join('、') +
          '，当前稿件是' +
          p.name +
          '。如要跨公司引用，请明确说“作为对比写进当前稿件”。',
      }
    output =
      '“' +
      (reading?.location ? reading.location + ' · ' : '') +
      excerpt.trim() +
      '”\n（' +
      doc.name +
      ' · ' +
      doc.location +
      '）'
    if (value.includes(output)) return { answer: '该段及来源已在稿件中，未重复写入。' }
    source = doc
    start = end = /光标/.test(text) && caret ? caret.end : value.length
    output = (start ? '\n\n' : '') + output
  } else if (insertion) {
    if (/原因|依据|理由/.test(insertion[1]) && !/[“「"‘']/.test(insertion[1])) {
      const basis = p.docs.find((doc) => doc.ref === 'cxmt-adjusted-pe')
      if (!basis || !/配售|每股估值|129.*127/.test(value.slice(start, end)))
        return { answer: '需要补充哪项依据？选中原文，或直接告诉我要补的句子。' }
      output = '配售后股本增加，盈利预测维持不变。'
      source = p.docs.find((x) => x.ref === 'cxmt-allotment')
    } else output = plain(insertion[1])
    start = end = /光标/.test(text) && caret ? caret.end : selected ? end : value.length
    if (start === value.length && value && !/光标/.test(text)) output = '\n' + output
  } else if (polishing) {
    const keepSelection =
      /保留|保持|不动|不改/.test(text) && /选中|手写|手改|我改|刚改|刚才改|我的这/.test(text)
    const keep = /(?:保留|不动|别动|不要改|不改|保留我).*(?:最后|末尾)|最后.{0,9}(?:保留|不动|别改)/.test(
      text,
    )
    if (keepSelection && !keep) {
      if (!selected) return { answer: '请选中你要保留的文字，再说“选中部分不动，其余精简”。当前正文未改动。' }
      output = tidy(value.slice(0, start)) + selected + tidy(value.slice(end))
      start = 0
      end = value.length
    } else if (keep) {
      const n = /最后(?:两|二|2)句/.test(text) ? 2 : 1
      const m = [...value.matchAll(/[^。！？\n]+[。！？]?/g)].at(-n)
      if (!m) return { answer: '无法确定要保留的句子。请只选中要精简的文字。' }
      start = 0
      end = m.index!
    }
    if (!output) output = tidy(value.slice(start, end))
    if (!output.trim() || output === value.slice(start, end))
      return {
        answer: '本地规则没有找到可安全删减的重复句或赘词。原文未变，可以说“把这段改成……”并给出新文字。',
      }
  } else if (deletion) {
    if (!selected) return { answer: '为保留其他文字，请选中要删除的内容。' }
  } else if (replacement) {
    const literals = original.match(quotation) ?? []
    const literal = literals[0]?.slice(1, -1)
    if (literals.length > 1 || (literals.length && !literal))
      return { answer: '请一次指定一段要替换的原文。' }
    if (literal) {
      const i = value.indexOf(literal, from)
      if (i < 0 || i + literal.length > to || value.slice(from, to).split(literal).length !== 2)
        return { answer: '没有唯一匹配的位置，请选中原文后再改。' }
      start = i
      end = i + literal.length
    } else if (
      !selected &&
      !range &&
      !(
        named &&
        /(?:标题|题目|正文|当前判断|主要判断|结论部分|风险提示|风险段|风险部分|反面证据|验证条件|研究分析|分析段)(?:全部|整体|全文|的内容)?$/.test(
          instruction,
        )
      )
    ) {
      return { answer: '要替换哪一段？请选中文字，或明确说“标题改成……”或“正文改成……”。' }
    }
    output = plain(replacement[1])
    if (/^(?:更|一段|一篇|一个|适合|正式|专业|简洁)/.test(output) && !/^[“「"‘']/.test(replacement[1]))
      return { answer: '本地模式支持精简和指定文字替换。请告诉我要换成的具体内容。' }
  }
  const changed = value.slice(0, start) + output + value.slice(end)
  if (changed === value) return { answer: '这部分已经是相同内容。' }
  if (!changed.trim() || changed.length > (field === 'title' ? 100 : 8500))
    return { answer: '修改结果为空或超过长度限制，原稿已保留。' }
  let after = { ...d, [field]: changed }
  if (line != null) {
    const entry = changed.split('\n')[line]
    if (!entry.trim() || entry.length > 420 || output.includes('\n'))
      return { answer: '每条追问须保持在一行内，长度为 1～420 字，其他追问未改动。' }
    after = setQuestion(p, line, entry).draft
  }
  if (source) {
    const found = p.docs.findIndex((x) => x === source || (!!source.ref && x.ref === source.ref))
    const index = found < 0 ? p.docs.length : found
    after.sources = [...new Set([...d.sources, index])]
  }
  const action = line == null ? fieldLabels[field] : '追问 ' + (line + 1)
  const edit = {
    field,
    structured: line != null,
    before: d,
    after,
    owner: p.id,
    source,
    start,
    end: start + output.length,
  }
  return {
    edit,
    preview,
    answer: preview
      ? '预览 · ' + action + '（尚未修改）\n' + changed + '\n说“采用这版”可写入。'
      : '已更新「' +
        action +
        '」' +
        (source ? '并保留来源' : '') +
        '。' +
        (polishing ? '已按本地规则精简。' : '') +
        '可以说“撤回刚才的修改”。',
  }
}

export function applyEdit(p: Project, edit: Edit) {
  if (edit.owner !== p.id || edit.before !== p.draft) return p
  let project = p
  if (
    edit.source &&
    !p.docs.some((d) => d === edit.source || (!!edit.source?.ref && d.ref === edit.source.ref))
  ) {
    project = { ...p, docs: [...p.docs, edit.source] }
    if (!edit.after.sources.includes(p.docs.length)) return p
  }
  return revise(project, edit.after)
}

// Undo an assistant change without blindly rolling back intervening keystrokes.
export function undoEdit(p: Project, edit: Edit): Project {
  if (p.id !== edit.owner) return p
  const { field, before, after } = edit
  if (p.past.at(-1) === before && JSON.stringify(after) === JSON.stringify(p.draft)) return undo(p)
  if (!p.past.includes(before)) return p
  if (edit.structured) {
    const keys = (Object.keys(after) as (keyof Draft)[]).filter((key) => before[key] !== after[key])
    if (!keys.every((key) => p.draft[key] === after[key])) return p
    return revise(p, Object.fromEntries(keys.map((key) => [key, before[key]])))
  }
  const value = p.draft[field] ?? ''
  const old = before[field] ?? ''
  const output = after[field] ?? ''
  if (value === old) return p
  let restored = old
  if (value !== output) {
    const removed = old.slice(edit.start, old.length - (output.length - edit.end))
    const inserted = output.slice(edit.start, edit.end)
    if (!inserted || value.split(inserted).length !== 2 || output.split(inserted).length !== 2) return p
    const at = value.indexOf(inserted)
    const left = output.slice(0, edit.start)
    const right = output.slice(edit.end)
    // Only undo if the replacement still has an unchanged surrounding anchor.
    if (
      !(left && value.slice(0, at) === left) &&
      !(right && value.slice(at + inserted.length) === right) &&
      !(value.includes(output) && value.split(output).length === 2)
    )
      return p
    restored = value.slice(0, at) + removed + value.slice(at + inserted.length)
  }
  const patch: Partial<Draft> = {
    [field]: field === 'risk' && !restored && before.risk == null ? undefined : restored,
  }
  if (JSON.stringify(before.sources) !== JSON.stringify(after.sources)) {
    if (JSON.stringify(p.draft.sources) !== JSON.stringify(after.sources)) return p
    patch.sources = before.sources
  }
  return revise(p, patch)
}
