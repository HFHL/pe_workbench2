import type { Project, Settings, State, Evidence } from './types.ts'

export const defaults: Settings = {
  name: '',
  focus: '商业模式、竞争壁垒、现金流和反面证据',
  format: '晨会稿',
  preference: '先说结论，再列证据。把尚未证实的原因留作追问。',
  quiet: true,
}

export const actuals = [31, 31.4, 30.9, 31.6, 29]
export const periods = ['去年 Q3', 'Q4', '今年 Q1', 'Q2', 'Q3']
export const estimates = [31, 31.4, 31.5, 31.8, 32]

function empty(id: string, name: string, settings: Settings, goal: string): Project {
  return {
    id,
    name,
    goal,
    sector: '自主研究',
    framework: settings.focus,
    writing: settings.preference,
    previous: '',
    headline: '',
    interpretation: '',
    gap: '',
    trigger: '新委托',
    docs: [],
    model: null,
    assumption: 30,
    notes: [],
    watches: [],
    past: [],
    future: [],
    releases: [],
    turns: [],
    job: null,
    draft: {
      sources: [],
      title: '',
      body: '',
      questions: '',
      analysis: '',
      challenge: '',
      scenario: '',
      observation: '',
      quote: '',
      first: false,
      comparison: '',
      kind: settings.format,
    },
    unread: false,
    last: 'analysis',
    created: Date.now(),
  }
}

export function newProject(name: string, goal: string, docs: Evidence[], settings: Settings, id: string): Project {
  const p = empty(id, name, settings, goal)
  p.docs = docs
  p.interpretation = docs.length
    ? '已保留材料摘录。要形成判断，还需要核对指标、统计口径以及支持或反驳它的证据。'
    : '先把研究问题拆开。还没有可核对的资料，请补充原文或上传文件。'
  p.gap = '哪一条原始证据会改变判断？'
  p.headline = docs.length ? '从原始材料开始核对' : '先明确要验证的假设'
  p.draft.analysis = '优先核对' + settings.focus + '。'
  p.draft.challenge = '寻找和当前假设相矛盾的原始记录，核对期间和单位后再下结论。'
  p.draft.title = name + '研究提纲'
  p.draft.body = goal
  p.draft.questions = p.gap
  p.draft.sources = p.docs.map((_, i) => i)
  return p
}

function cheng(): Project {
  const p = empty('cheng', '澄岳科技', defaults, '三季报出来后，复核需求和盈利假设，准备明早九点的晨会。')
  p.sector = '先进制造'
  p.trigger = '三季报已披露'
  p.last = 'draft'
  p.previous = '上次你最担心的是需求放缓。只要新增订单还在增长，就保留原来的需求判断，单独复核成本。'
  p.headline = '订单仍在增长，毛利率承压'
  p.interpretation =
    '三季度毛利率为 29%，比模型预期低 3 个百分点。新增订单同比仍在增长，暂时保留对需求的判断。新产线爬坡能解释多少成本增加，还需要核实。'
  p.gap = '现有披露没有拆分爬坡成本。还需要分产线的良率、单位成本和产品组合，才能判断利润率何时恢复。'
  p.docs = [
    {
      name: '澄岳科技三季报',
      location: '第 12 页',
      type: 'report',
      text: '第三季度毛利率为 29%，上年同期为 31%。报告期内新增订单同比增长。',
      takeaway: '毛利率同比下降 2 个百分点。订单方向尚未支持需求转弱的猜测。',
      rows: [
        ['指标', ...periods],
        ['毛利率', ...actuals.map((n) => n + '%')],
      ],
    },
    {
      name: '澄岳科技估值模型',
      location: '盈利预测 · H29',
      type: 'sheet',
      text: '财报披露前，第三季度预计毛利率 32%。基准情景下，次年全年毛利率也为 32%。',
      takeaway: 'H29 是本季预测。情景测算调整次年假设，不改动本季实际值。',
      rows: [
        ['盈利预测', 'G · 二季度', 'H · 三季度', 'I · 次年'],
        ['28 营业收入', '19 亿', '20 亿', '80 亿'],
        ['29 毛利率', '31.8%', '32%', '32%'],
      ],
    },
    {
      name: '三季度业绩会纪要',
      location: '08:16',
      type: 'call',
      text: '新产线还在爬坡，单位成本回落需要时间。',
      takeaway: '管理层没有量化新增成本，暂时无法将 3 个百分点的差距全部归因于爬坡。',
    },
    {
      name: '上次研究记录',
      location: '中报复盘',
      type: 'report',
      text: p.previous,
      takeaway: '把订单增长与毛利率恢复分开验证。',
    },
  ]
  p.model = { revenue: 80, costs: 20, tax: 25, pe: 25, shares: 5, base: 32 }
  p.draft = {
    ...p.draft,
    title: p.headline,
    body: p.interpretation,
    analysis:
      '财报披露前，盈利预测表 H29 对三季度毛利率的预期为 32%。本季实际为 29%，低于预期 3 个百分点，也比去年同期低 2 个百分点。业绩会上管理层提到了新产线爬坡，但没有披露对应的单位成本增量。',
    challenge: '如果产线良率改善后，单位成本仍然没有明显回落，就需要重新评估产品组合和价格压力。',
    questions: '新产线爬坡解释了多少毛利率降幅？\n良率什么时候能回到正常水平？',
  }
  p.draft.sources = p.docs.map((_, i) => i)
  return p
}
function software(): Project {
  const p = empty('lichuan', '砺川软件', defaults, '核对三季度客户续费率，复盘大客户留存。')
  p.sector = '企业软件'
  p.trigger = '两个续费口径需要确认'
  p.previous = '上次研究把续费金额作为收入质量的主要指标，同时关注小客户流失。'
  p.headline = '客户留存和收入留存出现分化'
  p.interpretation = '100 家到期客户中，88 家选择续约。按金额计算续费率为 93%，比客户数口径高 5 个百分点。'
  p.gap = '还需按客户规模拆分流失，排除少数大单上涨的影响。'
  p.docs = [
    {
      name: '砺川软件季度经营简报',
      location: '第 6 页',
      type: 'report',
      text: '本季到期客户 100 家，完成续约 88 家。',
      takeaway: '按客户数计算为 88%，是留存广度的指标。',
    },
    {
      name: '续费收入明细',
      location: '续费 · D12',
      type: 'sheet',
      text: '到期合同金额 1,000 万元，按原有合同口径续费 930 万元。',
      takeaway: '金额续费率为 93%，可用于评估收入质量。',
      rows: [
        ['到期金额', '续费金额', '金额续费率'],
        ['1,000 万', '930 万', '93%'],
      ],
    },
  ]
  p.draft = {
    ...p.draft,
    title: p.headline,
    body: p.interpretation,
    analysis:
      '按客户数，88 家续约 ÷ 100 家到期 = 88%。按金额，930 万元续约 ÷ 1,000 万元到期 = 93%。两项指标各自有明确的分子和分母。',
    challenge: '若流失主要集中在高增长客群，金额的短期稳定也可能掩盖后续收入压力。',
    questions: '流失的 12 家客户里，大客户有几家？',
  }
  p.job = {
    status: 'waiting',
    title: p.goal,
    since: Date.now(),
    elapsed: 5800,
    log: ['已核对经营简报和合同明细', '等待你选择续费口径'],
  }
  p.last = 'job'
  p.draft.sources = p.docs.map((_, i) => i)
  return p
}
function medicine(): Project {
  const p = empty('qihai', '栖海医疗', defaults, '跟踪渠道库存，低于 7 周提醒我。')
  p.sector = '医疗器械'
  p.trigger = '库存降至 6.2 周，触发提醒'
  p.previous = '库存低于 7 周后，再判断是否接近补库周期。'
  p.headline = '库存已回落，终端需求仍待核实'
  p.interpretation =
    '经销商库存从 8.1 周降至 6.2 周，已低于你设定的 7 周。出货放缓也会带来去库存，需要结合终端销量确认。'
  p.gap = '核实终端销量和经销商补货的时间。'
  p.docs = [
    {
      name: '渠道调研周报',
      location: '第 3 页',
      type: 'report',
      text: '本周样本渠道库存覆盖 6.2 周，前次调研为 8.1 周。',
      takeaway: '低于 7 周的观察线。',
    },
    {
      name: '上次研究记录',
      location: '渠道调研',
      type: 'report',
      text: p.previous,
      takeaway: '此前约定的回访条件。',
    },
  ]
  p.watches = [
    {
      id: 'inventory',
      enabled: true,
      metric: '渠道库存',
      unit: '周',
      direction: 'lt',
      threshold: 7,
      weeks: 12,
      frequency: '每周',
      created: Date.now() - 14 * 86400000,
      events: [
        {
          metric: '渠道库存',
          unit: '周',
          condition: '渠道库存低于 7 周',
          at: Date.now(),
          value: 6.2,
          triggered: true,
          seen: false,
        },
      ],
    },
  ]
  p.draft = {
    ...p.draft,
    title: p.headline,
    body: p.interpretation,
    analysis: '本次调研库存较上次下降 1.9 周。样本渠道已触及观察线，现在应交叉核对终端销量与经销商采购。',
    challenge: '如果终端销量没有提升，库存下降可能只与厂家压低发货量有关。',
    questions: p.gap,
  }
  p.last = 'follow'
  p.draft.sources = p.docs.map((_, i) => i)
  return p
}
export function sample(settings: Settings = defaults, id = 'bozhou'): Project {
  const p = empty(id, '泊舟软件', settings, '研究泊舟软件的商业模式、竞争壁垒和现金流，整理成一份初步研究报告。')
  p.sector = '工业软件'
  p.trigger = '招股书初读'
  p.headline = '订阅占比提升，回款放慢'
  p.interpretation =
    '工业设计软件按席位收取年度订阅费。订阅收入占比从 62% 增至 76%。历史图纸迁移和工程师培训带来切换成本，但应收账款周转天数从 64 天增至 87 天。'
  p.gap = '需要续费分层和期后回款数据，验证客户黏性与收入质量。'
  p.docs = [
    {
      name: '泊舟软件招股说明书',
      location: '第 42 页',
      type: 'report',
      text: '公司按使用席位及订阅期限收取费用。最近两年订阅收入占营业收入的比例分别为 62% 和 76%。',
      takeaway: '订阅收入占比上升 14 个百分点。',
    },
    {
      name: '泊舟软件招股说明书',
      location: '第 79 页',
      type: 'report',
      text: '替换设计系统需要转换历史图纸并对工程师进行培训。报告期末前五大客户的收入占比为 41%。',
      takeaway: '多一项迁移成本，也需关注大客户集中风险。',
    },
    {
      name: '近两年财务指标',
      location: '经营指标 · F18',
      type: 'sheet',
      text: '应收账款周转天数由 64 天延长至 87 天，平均回款周期有所拉长。',
      takeaway: '需要结合合同账期与期后回款核验。',
      rows: [
        ['指标', '上年', '本年'],
        ['周转天数', '64 天', '87 天'],
      ],
    },
  ]
  p.draft = {
    ...p.draft,
    kind: '研究报告',
    title: p.headline,
    body: p.interpretation,
    analysis:
      '商业模式 · 按席位和期限收取订阅费，订阅收入占比增加了 14 个百分点。需要区分老客续约与新增席位各自的贡献。\n\n竞争壁垒 · 图纸转换和培训提高了切换成本，但前五大客户占收入的 41%，大客户可能拥有更强的议价能力。\n\n现金流 · 应收账款周转天数延长 23 天。订阅占比提升还没有在回款速度上得到印证。',
    challenge: '如果增长主要来自放宽账期，或大客户依靠折扣续约，订阅占比提升就不足以说明收入质量改善。',
    questions: '老客户续费率是否稳定？\n回款放慢是否集中在前五大客户？',
  }
  p.draft.sources = p.docs.map((_, i) => i)
  return p
}
export function initialState(): State {
  return { schema: 1, settings: { ...defaults }, projects: [cheng(), software(), medicine()] }
}
