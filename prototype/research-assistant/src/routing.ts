import { closePrice, marketDoc } from './market.ts'
import { snapshotFor } from './companyModels.ts'
import type { Project, WatchRule } from './types.ts'

export function inferName(text: string) {
  const q = text
    .trim()
    .replace(
      /^(请|再|帮我|重点|研究一下|研究|看一下|看看|分析一下|分析|跟进|跟踪|关于|新建|关注|复盘|了解|调研|调查|一家|一下|这家|做一份|做个|关于)+/,
      '',
    )
  const subject = q.trim().split(/[\s，,。！？、：:的]/, 1)[0]
  if (
    /^(?:请|再|帮我|重点)*(研究|分析|调研|了解|调查)/.test(text) &&
    /^[a-zA-Z0-9\u4e00-\u9fa5]{2,12}$/.test(subject) &&
    !/^(这个|上次|他们|我们|目前|之前|最新|当前|公司|这家|本次|一下|报告|材料|它们|下次|项目|现有|我的|这份|需要)/.test(
      subject,
    ) &&
    !/假设|毛利|估值|盈利|影响|营收|订单|报告|框架|风险|成本|依据|原因|来源|判断|客户|数据来源|利润|现金流|周转|新产线|材料|证据|上次|怎么|问题|续费|库存|进度|收入|任务|偏好|壁垒|竞争|模式|回款|库存|需求|压力|本季|季度|行业|市场|测算|情景|变化|数据|跟踪|信息|主要|结论|简报|商业/.test(
      subject,
    )
  )
    return subject
  return (
    q.match(
      /^[\u4e00-\u9fa5a-zA-Z0-9]{2,14}?(?:科技|股份|软件|医疗|控股|电子|能源|汽车|医药|集团|银行|实业|智能|制造|材料|数据|公司|网络)/,
    )?.[0] || ''
  )
}
export function startsProject(text: string, global: boolean) {
  if (/新研究|新建项目|新任务|新项目/.test(text)) return true
  if (inferName(text) && /研究|看看|分析|调查|调研|新建|了解/.test(text)) return true
  if (!global || /判断|估值|简报|毛利率|成本|假设|研究框架|之前|昨天|上次|原文|稿件|跟踪|来源/.test(text))
    return false
  return /研究|调查|调研|新建|帮我看看|分析一下|看一下/.test(text)
}
export function presetFor(p: Project): WatchRule {
  const snapshot = snapshotFor(p)
  if (snapshot)
    return {
      metric: '毛利率',
      direction: 'lt',
      threshold: snapshot.margin,
      weeks: 52,
      frequency: '每月',
      unit: '%',
    }
  if (p.id === 'cheng')
    return { metric: '新产线良率', direction: 'lt', threshold: 90, weeks: 8, frequency: '每周', unit: '%' }
  if (p.id === 'lichuan')
    return { metric: '金额续费率', direction: 'lt', threshold: 93, weeks: 8, frequency: '每周', unit: '%' }
  if (p.id === 'qihai')
    return { metric: '渠道库存', direction: 'lt', threshold: 7, weeks: 12, frequency: '每周', unit: '周' }
  return {
    metric: p.sector === '工业软件' ? '应收账款周转天数' : '毛利率',
    direction: p.sector === '工业软件' ? 'gt' : 'lt',
    threshold: p.sector === '工业软件' ? 90 : 30,
    weeks: 8,
    frequency: '每周',
    unit: p.sector === '工业软件' ? '天' : '%',
  }
}
export function watchFromText(p: Project, text: string) {
  const rule = presetFor(p)
  const match = text.match(
    /市场份额|市占率|毛利率|新产线良率|良率|金额续费率|续费率|渠道库存|库存|应收账款周转天数|订阅收入占比|订单增速|销售额|营业收入|净利率/,
  )
  if (match) {
    rule.metric = match[0] === '良率' ? '新产线良率' : match[0]
    rule.unit = rule.metric.includes('库存')
      ? '周'
      : rule.metric.includes('天数')
        ? '天'
        : /销售额|营业收入/.test(rule.metric)
          ? '亿元'
          : '%'
    if (rule.metric === '市场份额' || rule.metric === '市占率') rule.threshold = 14
    if (rule.metric === '应收账款周转天数') {
      rule.threshold = 90
      rule.direction = 'gt'
    }
    if (rule.metric === '毛利率') rule.threshold = p.model?.base ?? snapshotFor(p)?.margin ?? 30
  }
  if (/股价|收盘价|现价/.test(text)) {
    rule.metric = '收盘价'
    rule.threshold = p.docs.some((d) => d.ref === marketDoc.ref) ? closePrice : NaN
    rule.unit = '元'
    rule.frequency = '每天'
  }
  const threshold = text.match(
    /(低于|跌破|小于|不足|高于|超过|大于|突破|升至)\s*(-?\d+(?:\.\d+)?)\s*(%|％|亿元|万元|元|周|天)?/,
  )
  if (threshold) {
    rule.direction = /低于|跌破|小于|不足/.test(threshold[1]) ? 'lt' : 'gt'
    rule.threshold = Number(threshold[2])
    rule.unit = threshold[3]?.replace('％', '%') || rule.unit
  }
  const duration = text.match(
    /(?:未来|后续|接下来|持续|跟踪|盯|为期|接着)\s*([一二两三四五六七八九十]|\d+)\s*(?:个)?(月|周)/,
  )
  if (duration) {
    const n = Number(duration[1]) || '一二三四五六七八九十'.indexOf(duration[1].replace('两', '二')) + 1
    rule.weeks = Math.min(104, Math.max(1, n * (duration[2] === '月' ? 4 : 1)))
  }
  if (text.includes('每天')) rule.frequency = '每天'
  if (text.includes('每月')) rule.frequency = '每月'
  return rule
}

// Quick actions already have an owning project. For free text use a name explicitly
// mentioned by the user, with the longest name taking precedence.
export function matchProject(projects: Project[], text: string, bound: boolean) {
  if (bound) return
  return projects
    .filter(
      (p) =>
        text === p.name ||
        text.includes('「' + p.name + '」') ||
        text.includes('《' + p.name + '》') ||
        (p.name.length >= 3 && text.includes(p.name)),
    )
    .sort((a, b) => b.name.length - a.name.length)[0]
}
