// The timeline is a local rehearsal. Publication dates and model revisions are
// fixed independently of the time when the user opens or replays the demo.
export const sources = {
  outlook: {
    name: 'TrendForce',
    date: '2026-11-25',
    url: 'https://www.trendforce.com/presscenter/news/20261125-13321.html',
  },
  market: {
    name: 'TrendForce',
    date: '2026-12-01',
    url: 'https://www.trendforce.com/presscenter/news/20261201-13333.html',
  },
  hbm: {
    name: 'TrendForce · 季报摘要',
    date: '2026-12-04',
    url: 'https://www.trendforce.com/research/download/RP261204YG',
  },
  plan: {
    name: '长鑫 · 回购报告书',
    date: '2026-12-16',
    url: 'https://vip.stock.finance.sina.com.cn/corp/view/vCB_AllBulletinDetail.php?CompanyCode=80684062&gather=1&id=12764844',
  },
  zte: {
    name: '中兴通讯 · 港交所公告',
    date: '2026-12-16',
    url: 'https://www1.hkexnews.hk/listedco/listconews/sehk/2026/1216/2026121601252_c.pdf',
  },
  micron: {
    name: '美光 · 季度业绩',
    date: '2026-12-17',
    url: 'https://investors.micron.com/news/press-release/2026/Micron-Technology-Inc--Reports-Record-Results-for-the-First-Quarter-of-Fiscal-2027/',
  },
  spot: {
    name: 'TrendForce',
    date: '2026-12-23',
    url: 'https://www.trendforce.com/news/2026/12/23/insights-memory-spot-price-update-dram-selling-pressure-mounts-as-ddr5-2gx8-prices-slide-16-since-early-december/',
  },
  buyback: {
    name: '长鑫 · 首次回购公告',
    date: '2026-12-26',
    url: 'https://vip.stock.finance.sina.com.cn/corp/view/vCB_AllBulletinDetail.php?id=12784478&stockid=688825',
  },
  supply: {
    name: 'TrendForce · 供需展望摘要',
    date: '2026-12-24',
    url: 'https://www.trendforce.com/research/download/RP261223JX',
  },
  call: {
    name: '长鑫 · 业绩交流问题 2',
    date: '2026-10-31',
    url: 'https://sns.sseinfo.com/resources/images/upload/202610/202610311151049647847760.pdf#page=3',
  },
  placement: { name: '超额配售公告', date: '2026-08-29', ref: 'cx-share', page: 1 },
  interim: { name: '半年报', date: '2026-08-29', ref: 'cx-h1', page: 67 },
  eps: { name: '三季报', date: '2026-10-31', ref: 'cx-q3', page: 2 },
  income: { name: '三季报', date: '2026-10-31', ref: 'cx-q3', page: 10 },
  cash2: { name: '中期业绩', date: '2026-08-12', ref: 'tx-h1', page: 17 },
  cash3: { name: '三季度业绩', date: '2026-11-18', ref: 'tx-q3', page: 17 },
  ai: { name: '三季度业绩', date: '2026-11-18', ref: 'tx-q3', page: 8 },
  debt: { name: '票据发行公告', date: '2026-10-22', ref: 'tx-debt', page: 1 },
  shares: { name: '11 月股本月报', date: '2026-12-04', ref: 'tx-shares', page: 3 },
}

type News = {
  kind: '行业动态' | '公司动态'
  time: string
  title: string
  impact: string
  prompt: string
  reply: string
  refs: string[]
  // Only selected items have an existing follow-up in the rehearsal.
  followed?: { time: string; question: string; answer: string }
}

export const events = {
  outlook: {
    kind: '行业动态',
    time: '11-25T16:38',
    title: 'TrendForce 下调明年 DRAM 收入预期',
    impact: '部分云厂商削减了长协外的采购，明年涨价可能放缓。要看看你表里哪项最受影响吗？',
    prompt: '长鑫模型里哪项最怕涨价放缓？',
    reply:
      '先看普通 DRAM 的平均售价。新增产能可以带动销量，但售价涨得慢，每卖一片能留下的利润也会变少。我会分开核对合约价和出货量。',
    refs: ['cx-framework'],
  },
  market: {
    kind: '行业动态',
    time: '12-01T17:12',
    title: '三季度全球 DRAM 收入环比增长 24.5%',
    impact: '北美云厂商追加服务器内存订单，可能支撑长鑫的服务器产品需求。想看看这一轮主要靠涨价还是放量吗？',
    prompt: '长鑫这一轮增长主要靠涨价还是放量？',
    reply:
      '行业收入增长主要受合约价上涨推动。长鑫还在扩产，产品结构也在变。公司没有逐项披露销量和均价，我会把两者分开估算，不把行业增幅直接套给长鑫。',
    refs: ['cx-q3', 'cx-framework'],
  },
  hbm: {
    kind: '行业动态',
    time: '12-04T17:24',
    title: 'HBM4 开始放量，供应仍受产能限制',
    impact: '行业需求在，但长鑫能拿到多少订单还得看客户验证。要看看你原表里给 HBM 留了多少收入吗？',
    prompt: '长鑫原表给 HBM 计了多少收入？',
    reply:
      '原表 Assumption!AI13 预计 2027 年 HBM 收入为 683.07 亿元。复核版放慢了出货节奏，按 163.14 亿元估计。两项都是预测，还要等客户验收和批量交付来验证。',
    refs: ['cx-base', 'cx-book'],
  },
  plan: {
    kind: '公司动态',
    time: '12-16T09:08',
    title: '长鑫发布 25 亿至 50 亿元回购方案',
    impact: '部分股份拟用于激励，只有实际注销的部分才会减少登记股本。要看这笔钱对现金流的影响吗？',
    prompt: '长鑫回购方案会怎么影响现金流？',
    reply:
      '25 亿至 50 亿元是计划额度。买入时才会发生筹资现金流出，后续注销影响登记股数。两步要分别核对，不能直接把 50 亿元全扣掉。',
    refs: ['cx-book'],
  },
  zte: {
    kind: '公司动态',
    time: '12-17T09:23',
    title: '长鑫旗下公司拟认购中兴通讯新股',
    impact: '认购金额约 26.44 亿港元，双方合作可能给服务器内存带来新客户。要看看能不能计入明年收入吗？',
    prompt: '长鑫和中兴的合作可以计入明年收入吗？',
    reply:
      '这份协议约定的是认购中兴 H 股，没有约定内存采购量或单价。先不增加收入预测，等中兴披露采购或长鑫确认批量交付，再核对订单和出货。',
    refs: ['cx-framework'],
    followed: {
      time: '12-17T11:06',
      question: '中兴这笔，能当订单算吗？',
      answer:
        '还不能。26.44 亿港元是拟认购股份的金额，公告没写采购数量或价格。这次我先不加销量，等有订单或批量交付再看。',
    },
  },
  micron: {
    kind: '行业动态',
    time: '12-18T08:46',
    title: '美光新财季收入创纪录，达到 636.1 亿美元',
    impact: '同行需求仍强，长鑫能受益多少取决于卖的产品。要对照一下两家的产品结构吗？',
    prompt: '美光的增长能套到长鑫身上吗？',
    reply:
      '美光的数字包含不同种类的存储产品，长鑫以 DRAM 为主。先看服务器内存的价格和交付，再看新增利润落在哪些工厂，才能判断长鑫股东能分享多少。',
    refs: ['cx-h1', 'cx-framework'],
  },
  spot: {
    kind: '行业动态',
    time: '12-23T18:30',
    title: 'DDR5 2G×8 现货价较月初下跌约 16%',
    impact: '如果跌势传到长协，长鑫明年的毛利可能承压。要看看售价下跌时估值会变多少吗？',
    prompt: '长鑫的售价下跌会影响估值多少？',
    reply:
      '这次跌的是单一规格的现货价。按投资框架第 8 页的情景，固定退出倍数和利润分配，常规品售价比基准低 20%，每股估值从 51.22 元降到 39.47 元。16% 的现货跌幅没有直接套进模型。',
    refs: ['cx-framework'],
  },
  buyback: {
    kind: '公司动态',
    time: '12-26T09:15',
    title: '长鑫首次回购约 1,352 万股',
    impact: '公司已经花了约 5 亿元。你上次问过股本变化，这次要看看每股收益的分母会不会变吗？',
    prompt: '长鑫首次回购后，股本需要调整吗？',
    reply:
      '公告确认买入 13,520,360 股，尚不能据此认定已注销。模型先按库存股处理，2027 年预测仍以登记股本 678.84 亿股近似。季度每股收益沿用财报披露值。',
    refs: ['cx-share', 'cx-book'],
    followed: {
      time: '12-26T10:02',
      question: '那这次要把股数减掉吗？',
      answer:
        '先不减。公告确认了买入，还没确认注销。我会记下回购支出，预测股数暂时沿用 678.84 亿股，等注销登记后再改。',
    },
  },
} satisfies Partial<Record<keyof typeof sources, News>>
export type EventId = keyof typeof events
export const newsEntries = Object.entries(events) as [EventId, News][]

export function eventQuestion(q: string): EventId | undefined {
  const selected = newsEntries.find(([, event]) => event.prompt === q)
  if (selected) return selected[0]
  if (/中兴|认购中兴/.test(q)) return 'zte'
  if (/美光|micron/i.test(q)) return 'micron'
  if (/回购|注销/.test(q)) return /额度|方案|现金流/.test(q) ? 'plan' : 'buyback'
  if (/现货|DDR5.*跌|售价下跌/i.test(q)) return 'spot'
  if (/涨价放缓/.test(q)) return 'outlook'
  if (/涨价还是放量|行业收入/.test(q)) return 'market'
  if (/HBM|高带宽/i.test(q)) return 'hbm'
}

type Change = {
  kind: '披露' | '假设' | '处理'
  title: string
  detail: string
  from: (keyof typeof sources)[]
  at: string
}

// Only attach these examples to the two verified December workbooks.
// An industry observation is context, never a company forecast.
export const changes = {
  'cx-20261228': [
    {
      kind: '披露',
      title: '三季度每股收益',
      detail: '原表按固定股数算出 0.8139 元。改用三季报披露的 0.8376 元，基本和稀释口径一致。',
      at: 'PL!Y26',
      from: ['eps'],
    },
    {
      kind: '假设',
      title: '2027 年利润归属',
      detail:
        '用前三季减去上半年，算出第三季少数股东损益占税前利润 34.88%。增量更多来自持股较低的工厂，明年占比由 18% 调至 30%，归母利润相应下调。',
      at: 'PL!BB56',
      from: ['interim', 'income', 'call'],
    },
    {
      kind: '处理',
      title: '2027 年预测股数',
      detail: '按配售结果从 668.81 亿股改为 678.84 亿股。首次回购先记库存股，未按计划额度提前扣减股数。',
      at: 'PL!BB33',
      from: ['placement', 'plan', 'buyback'],
    },
    {
      kind: '假设',
      title: '2027 年 HBM 收入',
      detail:
        '行业供需有分化，工程样片验证也无法确认客户订单。放慢量产和出货节奏，预测由 683.07 亿元降至 163.14 亿元。',
      at: 'Assumption!AI13',
      from: ['eps', 'supply'],
    },
  ],
  'tx-20261228': [
    {
      kind: '披露',
      title: '二、三季度自由现金流',
      detail:
        '把原表的预测期改为实绩，分别录入 −138 亿和 −691 亿元。保留算力预付的现金支出，剔除后的数字只用于分析。',
      at: 'CFS!EB104',
      from: ['cash2', 'cash3'],
    },
    {
      kind: '披露',
      title: '11 月末股数',
      detail: '按月报把分部估值的分母更新为 9,090,558,139 股。工作表单位为百万股，月末库存股为零。',
      at: 'SOTP!H135',
      from: ['shares'],
    },
    {
      kind: '处理',
      title: '四季度新增债务',
      detail:
        '公告确认发行 18 亿美元和 260 亿元人民币票据。按模型汇率折合约 380.63 亿元人民币，同时计入债务与筹资流入。',
      at: 'BS!EC223',
      from: ['debt'],
    },
    {
      kind: '假设',
      title: '2027 年新 AI 产品对经营利润的影响',
      detail:
        '三季度剔除新 AI 产品前后，调整后经营利润相差约 152 亿元。参考全年折算值，预计明年拖累 600 亿元。这个数包含收入抵减，并非研发预算。',
      at: 'IS!AF1142',
      from: ['ai'],
    },
  ],
} satisfies Record<string, Change[]>
export type Basis = keyof typeof changes
