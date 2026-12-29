import { asksPrice } from './market.ts'
import type { Evidence, Lens } from './types.ts'

export const lenses: Record<Lens, { label: string; pattern: RegExp; gap: string; need: string }> = {
  margin: {
    label: '盈利能力',
    pattern: /毛利|净利|盈利|利润|赚[不多]?钱|成本|降价|价格战|gross margin/i,
    gap: '价格、产品结构和单位成本各自影响了多少毛利率？',
    need: '同口径的收入、营业成本和产品结构',
  },
  share: {
    label: '市场份额',
    pattern: /市场份额|市占|份额|抢占|抢市场|份额变化|市场占有率|market share/i,
    gap: '份额变化来自终端销量，还是渠道提前进货？',
    need: '同一市场、同一期间的公司销量和行业总销量',
  },
  cash: {
    label: '现金流与回款',
    pattern: /现金|回款|应收|账期|帐期|周转天数|收款|现金流|cash flow/i,
    gap: '回款变化集中在哪些客户，账期和逾期天数分别变了多少？',
    need: '经营现金流、应收账款账龄和期后回款记录',
  },
  demand: {
    label: '收入与需求',
    pattern: /订单|销量|营收|营业收入|增长|增速|需求|出货|收入|revenue/i,
    gap: '增长有多少来自销量，有多少来自提价或产品组合？',
    need: '分产品销量、均价和可比期间的订单',
  },
  retention: {
    label: '客户留存',
    pattern: /续费|留存|续约|客户流失|订阅|黏性|粘性/,
    gap: '按客户数与按金额统计，续费率的变化是否一致？',
    need: '到期合同、实际续约金额和续约客户数',
  },
  inventory: {
    label: '库存与渠道',
    pattern: /库存|补货|去库|存货|补库|动销/,
    gap: '库存的变化和终端销售、经销商补货是否同步？',
    need: '可比渠道库存、终端销量和补货记录',
  },
  moat: {
    label: '商业模式与竞争',
    pattern: /壁垒|商业模式|护城河|竞争|市场格局|优势|模式|迁移成本|客户集中|做什么/,
    gap: '客户更换供应商要付出哪些成本？',
    need: '产品定价、客户结构和同类产品的采购记录',
  },
  overview: {
    label: '经营变化',
    pattern: /经营情况|主要变化|整体情况|综述|概况/,
    gap: '和上期相比，哪项经营指标最值得进一步核实？',
    need: '财报、经营数据或访谈纪要',
  },
}
export const topics = Object.keys(lenses) as Lens[]
export function requestedTopics(text: string): Lens[] {
  const parts = text.split(/(?:而是|更想|主要想|改看|改成|换成|换到|重点看|先看|只看|重点是|想问的是|其实)/)
  const target = parts
    .at(-1)!
    .replace(/(?:先别|不要|不想|别再|不用|不看|暂不)[^，。；,]{1,14}(?:，|,|。|；|$)/g, '')
  const weighted = topics
    .map((topic) => ({ topic, at: target.search(lenses[topic].pattern) }))
    .filter((o) => o.at >= 0)
  const sorted = weighted.sort((a, b) => a.at - b.at).map((o) => o.topic)
  return /[、与及]|还有|以及|和|同时|也想|另外/.test(target) ? sorted.slice(0, 3) : sorted.slice(0, 1)
}
export function detectTopic(text: string): Lens | undefined {
  return requestedTopics(text)[0]
}
export const unique = <T>(list: T[]) => [...new Set(list)]
// Only scope known overseas examples or explicit overseas tickers.
// Unclassified company materials remain available for local research.
const overseas = [
  '特斯拉',
  '拼多多',
  '阿里巴巴',
  '美团',
  '腾讯控股',
  '小米',
  '京东',
  '苹果',
  '英伟达',
  '台积电',
  '地平线',
]
export const outsideMarket = (name: string) =>
  overseas.includes(name.trim()) || name === '腾讯' || /^(地平线机器人|0?9660)$|\.(HK|US)$/i.test(name.trim())
const common = [
  ...overseas,
  '宁德时代',
  '贵州茅台',
  '比亚迪',
  '海天味业',
  '华为',
  '隆基绿能',
  '招商银行',
  '中国平安',
  '美的集团',
  '格力电器',
  '万华化学',
  '长鑫科技',
]
const corpEnd = /(?:股份有限公司|有限责任公司|有限公司)$/
// Local prototype: trust named material, then explicit requests. Generic pronouns never
// become a company, and unknown filenames are left available for a follow-up question.
const intro =
  /^(?:这是|我说的是|而是|如果|预计|假如|假设|预测|改成|其实|刚刚|这份(?:资料|文件|纪要)?是|说的是|实际是|麻烦|帮忙|帮我|说说|给我|我更想|我想|我在|我关心|我主要|我只|想知道|想要|想|了解|知道|请问|请|这次|能不能|能否|来看看|继续|接着|换成|改看|换到|只看|再看|看看|看一下|看下|关于|比较|对比|调研|研究|关注|分析|跟进|跟踪|核实|核对|复盘|重点|讨论|考察|先看|一下|看|再|是|对|在|把|和|与|还有|来自|标的)/
function strip(value: string) {
  let rest = value.trim().replace(/^20\d\d年?|^\d{6}(?=[^\d])/, '')
  while (intro.test(rest)) rest = rest.replace(intro, '').trimStart()
  return rest
}
const genericStart =
  /^(?:全年研发|研发开支|每股收益|合同$|客户$|实际$|综合$|平均$|本期$|去年同期$|法定$|报告期$|整体$|重新分析|分别|这些|经营性?现金|经营$|那?[前后]者|结合|连同|这公司|这是我|[一二三四1234]季度|刚刚|用刚才|新客户|老客户|经销商|供应商|先介绍|以上|公司|企业|我的|我们|他们|它们|你|我|这个|本次|目前|这里|一家|这家|这两|这几|两家|这些|那个|刚才|上面|下列|现有|几个|那家|文件|资料|财报|访问|业务|重点|主要|上次|过去|之前|最近|去年|今年|上年|当前|对比|本季|分析|年度|季度|渠道|样本|对照|几家|调研|中国证监|两份|第|上一|上季|上个|本年|上月|去年|今天|明年|下个|次年|假设|如果|补充|增加|补上|保留|列出|原来|总结|生成|先|替换|加上|整理|给|调整|上述|问题|这份|那份|那个|上期|根据|哪个|不要|不用|不看|暂时|如何|重点|数据|报告|笔记|两者|行业|[0-9.]+$)/
const genericContent =
  /^(?:原?模型|公告)(?:不一|不同|差|值|披露|计算|算)|股本|股数|配售|每股收益|股价|收盘价?|现价|行情|市价|估值差|材料$|收入变化|经营变化|行业数据|盈利能力|财务数据|研究对象|市场份额|客户数|企业软件|市场竞争|制造业|自身|工业软件|报表|市场格局|访谈|纪要|这两|谁|怎么|这次|哪里|为何|有何|影响|哪家|大家|两个|基础|为何|调整|判断|为什么|结论|什么|稿件|写入|加进|提问|再来|这样|能否|查看|问题|最新|不同|多少|有什么|哪一个|有什么|这家|上次|表示|今年|去年|年报|财报|经营数据|整理|变化|出具|没有|还有/
const suffix =
  /(?:股份有限公司|有限责任公司|有限公司|新能源(?:汽车)?|科技集团|科技|精密|软件|设备|医药|电气|电力|证券|生物|光电|制药|控股|集团|保险|重工|食品|医疗|器械|电子|能源|汽车|股份|银行|实业|智能|制造|信息技术|半导体|通信|机械|光学|化工|光伏|建材|传媒|物流|家居|网络|新材料|公司)/
function cleanName(raw: string) {
  let v = strip(raw).replace(corpEnd, '')
  // A worksheet, a cell or a valuation term can precede “的” or “估值” in follow-ups.
  if (
    /^(?:读|解释|概括|总结|查看|核对|分析|检查|看看)?(?:本页|这里|这[段份个版句张家条页一天]|选中|所选|上一版|上一个|光标|工作稿|这家|哪个|当前|刚才)/.test(
      v,
    )
  )
    return ''
  if (
    /^(?:(?:原始?|模型|工作簿)?封面|工作簿|工作表|原表|分部|每股净资产|控股公司折价|折价率?|缓存|SOTP|NAV|IS|CFS|BS|\$?[A-Z]{1,3}\$?\d{1,7})(?:上|中|里)?$/i.test(
      v,
    )
  )
    return ''
  if (v.length > 3) v = v.replace(/公司$/, '')
  if (
    /^(?:模型|原模型|公告|EPS|预测期|盈利假设|每股|目标价|股价|市价|收盘|价差|涨跌幅|价格|市盈率|折现|当日|实时|今天|昨日|昨天|现在|它|日期|依据)$/.test(
      v,
    ) ||
    v.length < 2 ||
    v.length > 24 ||
    genericStart.test(v) ||
    genericContent.test(v.replace(/新材料$/, '材'))
  )
    return ''
  if (
    /^(?:公司|有限公司|软件|科技|集团|电子|实业|电话|管理层|语音|最新|表格|部分|股票|季度|投研|今年|去年|主要|盈利|全部|比较|分析|指标|上周|下周|附录|今天|行业|企业|有无|是否|还是|哪个|这些|资料库|帮我|来个|证据|上次|两家公司|供应商|经销商|对手|智能|制造|竞争对手)$/.test(
      v,
    )
  )
    return ''
  return v
}
const head =
  /^([A-Za-z0-9\u4e00-\u9fa5]{2,16}?)(?:(?:20\d\d|年度|季报|[一二三四]季报|财报|半年报|中报|年报|招股书|招股说明书|业绩会|估值模型|电话会|调研纪要|研究报告|财务报表|季报|年度报告|年报))/
const stop =
  /(?:的|目标价|股价|行情|收盘|现价|市价|涨跌|有没有|最近|今年|去年|明年|到底|各自|谁|哪家|哪个|都在|哪一|哪边|业务|毛利|净利|盈利|市占|市场份额|回款|利润|现金流|营收|营业收入|估值|竞争力|增长|订单|趋势|账期|应收|销量|库存|收入|还有没有|哪个|情况|怎么看|怎么|和谁|财务|这两家)/
const divider = /[，,。：:。\n；;！!?？（）《》“”"‘’、/·|_\-+\s]+|(?:以及|相比|与|和|跟|vs\.?)/i
// Preserve UTF-16 offsets so a parser can recover the exact text to insert.
// Verbs and company names inside literal text are not action instructions.
export const quotation = /“[^”]*”|「[^」]*」|‘[^’]*’|"[^"]*"|'[^']*'/g
export function unquoted(text: string) {
  return text.replace(quotation, (part) => '＿'.repeat(part.length))
}
export function isQuestion(text: string) {
  return /[?？]|(?:吗|么|呢)[。!！\s]*$|是否|如何|怎么|要不要|能否|可不可以|能不能|会不会|需不需要|是不是|如果|假如|要是/.test(
    unquoted(text),
  )
}
export function isNegative(text: string) {
  return /不要|暂不|先不|不必|不想|不许|不用|无需|不需要|不得|禁止|不可以|不准|不打算|(?:^|[，,\s]|请|也|先)别/.test(
    unquoted(text),
  )
}
// Preserve the original wording in the conversation. Only the name portion
// of an explicit creation request is eligible for subject identification.
export function creationTarget(text: string) {
  const match = text
    .trim()
    .match(
      /^(?:请|帮我|麻烦|我要|我想|先|再)*(?:新建|创建|新增|添加|加上|加)(?:一?[个家])?(?:新的?)?(?:研究|投资|关注)?标的(?:名称)?(?:叫做|名为|叫|是|为)?[，,:：、\s]*(.*)$/,
    )
  return match?.[1].replace(/^[“「《"]|[”」》"。！!？?]+$/g, '').trim()
}
export function identify(text: string, known: string[] = [], mode: 'question' | 'document' = 'question') {
  const creation = mode === 'question' ? creationTarget(text) : undefined
  if (creation !== undefined) text = creation ? '关注' + creation : ''
  const target =
    mode === 'question'
      ? text
          .replace(
            /(?:^|[，,。；\s])(?:我说的)?(?:不是|不看|别看|不要看|先不看|不用看|不再看|不研究|不考虑|排除)[^，,。；]{1,28}?(?=[，,。；]|而是|只看|$)/g,
            ' ',
          )
          .replace(/^(?:我说的是|而是)/, '')
      : text
  const str = target
    .trim()
    .replace(/(?:20\d{2}[-/.年])?\d{1,2}[-/.月]\d{1,2}[日号]?(?=\s*(?:的|收盘|股价|行情|涨跌|长鑫|$))/g, ' ')
    .replace(/长鑫(?:存储|科技)?|\bCXMT\b|\b688825(?:\.SH)?\b/gi, '长鑫科技')
    .replace(/腾讯(?:控股)?|\bTencent(?: Holdings)?\b|\b0?0700\.HK\b/gi, '腾讯控股')
    .replace(/地平线(?:机器人)?|\bHorizon Robotics\b|\b0?9660\.HK\b/gi, '地平线')
    .replace(/\.(pdf|docx?|xlsx?|csv|md|txt|tsv)$/i, '')
  const q = mode === 'question'
  const matches: { at: number; name: string }[] = []
  function put(raw: string, at: number) {
    const name = cleanName(raw)
    if (name) matches.push({ at, name })
  }
  const search = str.toLowerCase()
  for (const name of unique([...known, ...common])) {
    const at = search.indexOf(name.toLowerCase())
    if (at >= 0 && name.length > 1) matches.push({ at, name })
  }
  if (q && !matches.length && asksPrice(str)) {
    const ticker = str.match(/(?:^|[^\d])(\d{6}(?:\.(?:SH|SZ|BJ))?|\d{4,5}\.HK|[A-Z]+\.US)(?!\d)/i)
    if (ticker) matches.push({ at: ticker.index ?? 0, name: ticker[1] })
  }
  for (const m of str.matchAll(
    /(?:公司(?:名称|简称)?|证券简称|标的|企业名称)\s*[：:]\s*([A-Za-z\u4e00-\u9fa5\d]{2,20})/g,
  ))
    put(m[1], m.index ?? 0)
  const sector = q && strip(str).match(/^([A-Za-z0-9\u4e00-\u9fa5]{2,16}?(?:产业链|行业|板块))/)
  if (sector && !matches.length && !/^(?:这个|那个|该|上述|这些)/.test(sector[1])) return [sector[1]]
  const parts = str.split(divider).filter(Boolean)
  const pair = q && /和|与|跟|、|vs\.?/i.test(str)
  const action = q && /调研|研究|了解|分析|对比|看看|我想看|只看|改看|请问|关于|关注/.test(str)
  for (const [index, part] of parts.entries()) {
    const token = strip(part)
    const pos = str.indexOf(part)
    if (token.length < 2 || matches.some((m) => part.toLowerCase().includes(m.name.toLowerCase()))) continue
    const name = head.exec(token)?.[1]
    if (name && !detectTopic(name)) {
      put(name, pos)
      continue
    }
    const end = suffix.exec(token)
    if (end && end.index > 0) {
      const raw = token.slice(0, end.index + end[0].length)
      if (!detectTopic(raw)) put(raw, pos)
      continue
    }
    if (!q || index > 2) continue
    const prefix = token.split(stop)[0]
    if (prefix.length < 2 || prefix.length > 13 || detectTopic(prefix)) continue
    if (
      (pair && index < 2) ||
      (index === 0 && (action || prefix.length < token.length)) ||
      (index === 1 && /^[a-zA-Z]{2,12}$/.test(prefix) && action)
    )
      put(prefix, pos)
  }
  return unique(matches.sort((a, b) => a.at - b.at || b.name.length - a.name.length).map((m) => m.name))
    .filter((name, _, all) => !all.some((n) => n !== name && n.includes(name)))
    .slice(0, 8)
}
export function normalizedCompany(name: string) {
  return name.trim().replace(/\s+/g, '').replace(corpEnd, '').toLowerCase()
}
export function documentSubjects(doc: Evidence, known: string[]) {
  if (doc.entities?.length) return doc.entities
  const title = identify(doc.name, known, 'document')
  const body = identify(doc.text.slice(0, 1800), known, 'document')
  if (doc.name.startsWith('摘录 · ') || (/\.(?:xlsx|csv|tsv)$/i.test(doc.name) && !title.length)) return body
  return title.length ? title : body
}

export function wantsStorage(text: string) {
  return (
    /(?:先保存|先存|只存|存档|留档|只保留|保存就好|先收|先留|归档|只保存|先保管|存起来|先放|收起来|收藏|收好|保存起来|存一下|仅保存|资料库|别分析|不(?:用|要|必|需)分析|暂不分析|先不分析)/.test(
      text,
    ) && !/不要(?:只|先)?(?:存|保|留|归档)|不用存|查|找|看看|根据/.test(text)
  )
}
