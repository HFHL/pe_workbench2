import { prepayments } from './personalReply.ts'
import { eventQuestion, events } from './personalEvidence.ts'
import { isNegative, isQuestion, unquoted } from './intent.ts'
import { bookFor, enqueue, frameworkFor, modelDelay, note } from './personal.ts'
import type { Dialogue, Project, State } from './types.ts'

const sourceQuery =
  /基于什么|证据|来源|出处|依据|哪[些份个].{0,5}(报告|财报|资料|公告|新闻)|参考|为什么这样改|(?:调模|更新)的?理由|根据什么|用了(?:什么|哪些|啥)|怎么改的/

// "依据财报更新模型" specifies an input and "并附上依据" specifies
// an output. Neither turns a commission into a question about the previous one.
function requestsEvidence(part: string) {
  return sourceQuery.test(
    part
      .replace(
        /(?:依据|参考)(?=.{0,12}(?:财报|季报|年报|公告|业绩).{0,12}(?:更新|调整|调模|重算|修改))/,
        '按',
      )
      .replace(/(?:附上|注明|带上|标明|列出|附带).{0,8}(?:依据|来源)$/, ''),
  )
}

// Apply a verb only to the object in its own clause. In particular,
// “完成了通知我” specifies delivery and never asks for progress.
function instructions(q: string) {
  const clauses = unquoted(q)
    .split(/[，,。；;！!]/)
    .filter(Boolean)
  const modelNoun = /模型|估值|工作簿|excel|底稿|调模|目标价|每股价值|分部价值|SOTP/i
  const edit =
    /更新|调模|调(?:一下|下)?模型|重[做跑算]|刷新|调整|修订|跑一[遍下]|改[下一]|升[级版]|同步|重估|写回|改到/
  const tracking = /跟踪|追踪|提醒|监控|监测|盯|持续关注|风险.{0,4}(告诉|联系|通知)|有变化/
  const isDelivery = /(?:做好|完成|更新完|改好|做完|搞定|弄好|跑完|更新好).{0,5}(?:告|通知|提醒|发|叫|说)/
  const command = clauses.filter((c) => !(isDelivery.test(c) && !modelNoun.test(c)))
  const directs = command.filter(
    (c) =>
      modelNoun.test(c) ||
      /^(?:好[的啊]?|那就|可以|行|帮我|你)?(?:更新一下吧?|开始更新吧?|你来更新|更新到最新)$/.test(c),
  )
  const denied = (part: string) =>
    isNegative(part) || /请勿|勿|不可|不更新|不调|不改|不动|不变|保留原样|不要动|暂时不|先别|不做/.test(part)
  const duration =
    /多久|要多长|多长时间|多少时间|耗时|剩余时间|交付时间|(?:几|多少)个?(?:秒|分钟|小时)|(?:要|花|等|需)(?:几|多少)天/
  const blocked = (part: string) =>
    isQuestion(part) ||
    duration.test(part) ||
    requestsEvidence(part) ||
    /什么|风险|情况|哪[个里些]|到哪|何时|可否|能否|是不是|什么时候|到底|怎么|假若|能不能|该不该|需不需要|会怎样|有何|多大|能做|会不会|多少|哪天|上次|假设.{0,4}(更新|调整)|查看|打开|记录|进度|看看|更新[前后的过了]|了解|解释|历史|用了哪些|变化|建议|更新好[了没]/.test(
      part,
    )
  const target = directs.filter((c) => edit.test(c))
  const watch = command.find((c) => tracking.test(c) && !isDelivery.test(c))
  const negated = directs.some(denied)
  const cancel = target.some((c) => !blocked(c) && !denied(c) && /取消|暂停|停止/.test(c))
  // A long-running update should only claim questions about that job or
  // unqualified follow-ups such as "还要多久？".
  function asksAboutWork(c: string, pattern: RegExp) {
    if (isDelivery.test(c) || tracking.test(c)) return false
    const at = c.search(pattern)
    if (at < 0) return false
    if (modelNoun.test(c) || /框架|七节/.test(c)) return true
    return /^(?:请|帮我|看看|查看|查下|现在|目前|腾讯控股|腾讯|长鑫科技|长鑫|的|后台|任务|这项|大概|预计|还|需|要|得|再|等|花|剩|更新得?|做得|整理得)*$/.test(
      c.slice(0, at),
    )
  }
  const status =
    /进度|做到哪|更新到哪|好了[吗没]|更完了吗|什么时候|何时|更新完了|更新了吗|更新了没|搞定了|做好[没了]|完成[了没]|怎么样了/
  const timing = command.some((c) => asksAboutWork(c, duration))
  const check = timing || command.some((c) => asksAboutWork(c, status))
  const change =
    !negated &&
    !cancel &&
    !timing &&
    !command.some((c) => /^(?:这次|上次|你|主要)*(?:参考了|用了|依据的?是|来源是)/.test(c)) &&
    target.some((c) => !blocked(c) && !/暂停|取消|停止|关闭|只更新.{0,6}框架/.test(c))
  return { model: directs.length > 0, negated, cancel, change, check, timing, watch }
}

export function answerPersonal(s: State, text: string, company?: string, now = Date.now()) {
  if (!s.personal || !text) return
  const q = text.replace(/\s/g, '')
  const tx = /腾讯|0700|tencent/i.test(q),
    cx = /长鑫|688825|cxmt/i.test(q)
  if (tx && cx) return
  const current = s.projects.find((p) => p.name === company)
  const id = tx ? 'tx' : cx ? 'cx' : (current?.id ?? s.discussing)
  const owner = s.projects.find((p) => p.id === id)
  if (!owner?.personal) return
  if (/搜索|导出|定稿|笔记|备注|工作稿|下载|写入/.test(q)) return
  const isTx = id === 'tx'
  const base = owner.personal.base
  const hasBook = !!bookFor(owner)
  const hasReport = !!frameworkFor(owner)
  const book = hasBook ? id + '-book' : base
  const report = id + '-framework'
  const evidence = isTx ? 'tx-q3' : 'cx-q3'
  const tasks = owner.personal.jobs
  const updating = tasks.find((j) => j.kind === 'model')
  const state = { ...s, discussing: id }
  let p: Project = owner
  function say(answer: string, refs: string[] = [], section?: string, followUp?: Dialogue['followUp']) {
    return { state: note(state, p, now, text, answer, { refs, followUp }), company: p.name, section }
  }
  function researched(answer: string, refs: string[], meta: Pick<Dialogue, 'event' | 'basis'>) {
    return {
      state: note(state, p, now, text, answer, { refs, ...meta }),
      company: p.name,
      section: undefined,
    }
  }
  function confirmOperation(answer: string, refs: string[] = []) {
    return {
      state: note(state, p, now, text, answer, { refs, confirmed: true }),
      company: p.name,
      section: undefined,
    }
  }
  const { model, negated, cancel, change, check, timing, watch } = instructions(q)
  const view = /打开|进入|切到|跳到|调出|给我看|发给我|发我|看下|看看|回看|查看|回到|翻出/.test(q)
  if (isQuestion(q) && /取消|暂停|停止/.test(q))
    return say('可以直接说「取消模型更新」或「暂停跟踪」，目前的状态没有变化。')
  if (cancel && updating) {
    p = { ...p, personal: { ...owner.personal, jobs: tasks.filter((j) => j.kind !== 'model') } }
    return confirmOperation('已经停止这次调模，当前工作簿保持不变。', [book])
  }
  if (check && !change && !negated) {
    const framework = /框架|七节/.test(q)
    if (framework && hasReport)
      return say(view ? '已打开投资框架。' : '投资框架已整理好。', [report], view ? 'thesis' : undefined)
    if (updating && !framework) {
      const seconds = Math.ceil((updating.due - now) / 1000)
      return confirmOperation(
        seconds > 0
          ? '腾讯的模型还在后台更新，预计还要 ' + seconds + ' 秒。原表可以继续查看。'
          : '正在核对腾讯的工作簿和验收报告，核对完就发给你。',
      )
    }
    if (isTx && model && !framework && !view) {
      if (hasBook) return confirmOperation('腾讯的新模型已归档，原表也保留了。', [book, 'verified-checks'])
      if (timing) return confirmOperation('这次演示从委托到交付约需 ' + modelDelay / 1000 + ' 秒。')
    }
    if (!model && tasks.some((j) => j.kind === 'framework'))
      return confirmOperation('正在整理投资框架，完成后我会在这里发消息。')
  }
  const event = !isTx ? eventQuestion(q) : undefined
  if (event && !change && !model && /出处|来源|原文|链接|哪里看到/.test(q))
    return researched('这是「' + events[event].title + '」的原文链接。', [], { event })
  if (sourceQuery.test(q) && !change && !negated) {
    if (isTx && !hasBook)
      return say(
        '底稿保留原样。可用来更新的有一季度、中期和三季度业绩、10 月票据发行公告及 11 月股本月报。模型交付时会列出具体改动。',
        ['tx-q3', 'tx-debt', 'tx-shares'],
      )
    return isTx
      ? researched(
          '现金流用中期和三季度实绩，新增债务和股数按公告处理。2027 年新 AI 产品对经营利润的影响是研究假设。',
          ['tx-q3', 'tx-debt', 'tx-shares'],
          { basis: 'tx-20261228' },
        )
      : researched(
          '三季度每股收益和配售后的股本按披露更新。利润归属和 HBM 交付节奏是研究判断，我把依据和改动逐项列出来了。',
          ['cx-h1', 'cx-q3', 'cx-share'],
          { basis: 'cx-20261228' },
        )
  }
  if (change) {
    if (hasBook)
      return say('当前已是 12 月 28 日复核版。实际业绩截至三季度，四季度起为预测。', [
        book,
        'verified-checks',
      ])
    if (!owner.personal.matched)
      return say(
        '这份腾讯模型与本机复核版的原始底稿不一致。我保留了上传版本，请补充对应的 2025 年报及 4Q25 实际版底稿。',
        [base],
      )
    if (updating) return confirmOperation('腾讯的模型还在后台更新，不用重复提交。')
    p = enqueue(p, 'model', now)
    return confirmOperation('好，我在后台更新腾讯模型。保留原表，做好后通知你。')
  }
  if (model && negated && !watch && !/投资框架|分析|看看|先看|游戏|现金流|广告|跟踪|追踪/.test(q))
    return confirmOperation('好的，我会保留当前版本。', [book])
  if (view && /对话|历程|聊天记录|历史记录|研究记录|更新记录/.test(q))
    return say('已打开' + p.name + '的研究历程。', [], 'history')
  if (view && /原始模型|原模型|原版|旧版|老版|上传的|最初的|底稿/.test(q))
    return say('这是你上传时的原件。', [base], 'original')
  if (view && model && !negated && !/影响|驱动|分析|区别|现金流|风险|为什么/.test(q))
    return say(hasBook ? '已打开 12 月 28 日复核版。' : '已打开你上传的模型。', [book], 'valuation')
  if ((view || /整理|生成|做[个份]|更新/.test(q)) && /投资框架|七节|研究框架/.test(q)) {
    if (hasReport) return say('已打开投资框架。经营驱动和敏感性在报告第 3 至 8 页。', [report], 'thesis')
    if (!tasks.some((j) => j.kind === 'framework')) p = enqueue(p, 'framework', now)
    return confirmOperation('框架在单独整理，完成后直接发你。')
  }
  if (view && /三季报|业绩公告|财报原文|财报$/.test(q))
    return say('已打开三季度披露原文。', [evidence], 'original')
  if (watch) {
    const doubleNegative = /(?:不要|不用|别|无需|不必|勿).{0,3}(暂停|取消|停止|关闭|中断)/.test(watch)
    const stop = !doubleNegative && /(?:不用|不要|别|暂停|取消|停止|关闭|不再|算了|先不|暂不)/.test(watch)
    if (
      doubleNegative ||
      isQuestion(watch) ||
      /哪些|什么|怎么样|情况|进展|回顾|查看|查一下|有没有|有何|不要暂停|不用取消/.test(watch)
    )
      return say(
        (owner.personal.tracking ? '正在跟踪' : '已暂停跟踪') +
          (isTx
            ? '腾讯的现金回收、AI 投入、广告和游戏。当前关注连续两季负自由现金流。'
            : '长鑫的利润归属、HBM 交付及存储价格。第三季度少数股东损益占税前利润 34.88%，还需要下一季验证。'),
        [evidence],
      )
    p = { ...p, personal: { ...owner.personal, tracking: !stop } }
    return confirmOperation(
      stop
        ? '已暂停' + p.name + '的跟踪。之前的消息和研究记录会保留。'
        : isTx
          ? '好，我会持续跟踪腾讯的自由现金流、AI 投入、游戏和广告。你问起时，我再汇报变化。'
          : '好，我会持续跟踪长鑫的利润归属、HBM 交付和存储价格。出现风险会在这里和通知中心提醒你。',
    )
  }
  if (event && !negated && !/打开|进入|查看/.test(q))
    return researched(events[event].reply, events[event].refs, { event })
  if (
    (model || check) &&
    /最新|估值|多少钱|目标价|每股价值|分部价值|SOTP|进度|更新|完成|好了|做好|搞定|变化|变了|原来/i.test(q) &&
    !negated &&
    !/假设|依据|新闻|参考|来源|情景|敏感|如果|AI|现金|游戏|广告|如何影响/i.test(q)
  ) {
    if (!isTx)
      return say(
        '原表 129 元，只更新股本是 127 元。重新评估存储价格、HBM 放量和归母利润后，2027 年末每股价值为 51.22 元。取整后原表显示 51 元。',
        ['cx-base', 'cx-book', 'cx-framework'],
      )
    return hasBook
      ? say(
          '分部估值 484.23 港元，封面按原公式向上取整至 485 港元。' +
            (hasReport ? '现金回收偏慢，按 12 倍交叉验证的审慎参照为 409.67 港元。' : ''),
          hasReport ? [book, report] : [book],
        )
      : say(
          '当前显示的还是你上传的腾讯原表。' +
            (updating
              ? '新版还在后台更新。'
              : owner.personal.matched
                ? '可以直接让我按最新财报更新估值模型。'
                : '需要先核对原表版本。'),
          [base],
        )
  }
  if (/验收|配平|勾稽|三表/.test(q) && hasBook)
    return say(
      '复核版已验证三表及附表，基准、重开和改参检查通过。原表中的历史辅助区仍有遗留错误，详见验收范围。',
      ['verified-checks', book],
    )
  if (/股价|收盘价|现价/.test(q))
    return say(
      '12 月 28 日未复权收盘价为' + (isTx ? ' 351.80 港元。' : ' 36.44 元。') + '这是 WeStock 的收盘快照。',
    )
  if (/打开|撤销|对比.*和.*公司|记下|订阅/.test(q)) return
  if (isTx) {
    const interests = q.replace(/(?:先不看|不想看|不用看|先别看|暂不看|不看)[^，,。；;！!]*/g, '')
    const game = /游戏|海外|本土/.test(interests),
      ad = /广告|营销/.test(interests),
      cash = /ai|现金|算力|预付|投入|资本开支|回款|钱.*[花去]|烧钱/i.test(interests)
    const focus = [game ? '游戏' : '', ad ? '广告' : '', cash ? 'AI 与现金流' : ''].filter(Boolean).join('、')
    if (focus)
      p = {
        ...p,
        personal: {
          ...owner.personal,
          focus: [...new Set([...(owner.personal.focus?.split('、') ?? []), ...focus.split('、')])].join(
            '、',
          ),
        },
      }
    if (/如果|假如|敏感|情景|多花|多投|多了|再投|压力测试/.test(q))
      return say(
        '按框架情景，2027 年 AI 经营拖累从 600 亿增至 700 亿元，估值从 484.23 降至 474.23 港元。如果只是多预付 100 亿元，自由现金流从 211.40 亿降至 111.40 亿元，分部估值暂时不变。',
        hasReport ? [report] : ['tx-q3'],
      )
    if ((game || ad) && /预测|增速假设|明年|2027/.test(q))
      return say(
        '框架中 2027 年本土游戏、海外游戏、广告增速分别假设为 9%、7%、15%，需要用后续财报验证。',
        hasReport ? [report] : [],
      )

    // An intervening framework or risk notification is not a new conversation turn.
    const last = s.dialogue
      ?.slice()
      .reverse()
      .find((m) => !m.notice)
    const pending = last?.owner === id ? last.followUp : undefined
    const drivers = /增长.*(?:靠什么|从哪|来自|哪来|驱动)|(?:谁|哪几项|哪些|什么).*拉动/.test(q)
    const growth = (game && ad) || drivers
    const explicit = cash ? 'cash' : growth ? 'growth' : game ? 'games' : ad ? 'ads' : undefined
    if (pending && !explicit && /^(?:先|暂时|暂|那)?(?:不[用想要]|不必|别|算了|不看|不拆|不了)/.test(q))
      return say('好，先不展开。')
    const detail =
      drivers ||
      /为什么|为何|原因|怎么回事|怎么来的|哪[里儿]|从哪|怎么花|拆(?:[开分]|一下|下)|具体|区别|差异|展开|转正|剔除|钱.*[花去]|怎么解释|靠什么|什么导致|哪(?:些|几项|两项)成本|预付.*多少|多少.*预付/.test(
        q,
      )
    const yes =
      /^(好[的啊呀]?|行|可以|对|要|继续|想|想看|看看|看一下|说说|接着说|讲讲|详细说说|是的|拆)[吧啊呢。！!？?]*$/.test(
        q,
      )
    const next = detail ? (explicit ?? pending) : yes ? pending : undefined
    const quarters = ['tx-q3', 'tx-h1']
    if (next === 'cash') {
      const estimate = prepayments({ reported: -138, adjusted: 376 }, { reported: -691, adjusted: 169 })
      return {
        state: note(state, p, now, text, estimate.answer, { refs: quarters, calculation: 'prepayments' }),
        company: p.name,
        section: undefined,
      }
    }
    if (next === 'games')
      return say(
        '三季度本土游戏增长主要来自《三角洲行动》等产品。海外游戏受去年同期高基数影响，按固定汇率计算，收入同比下降 4%，按人民币计算下降 9%。',
        [evidence],
      )
    if (next === 'ads')
      return say(
        '腾讯在三季报里提到两项成本，分别是 AI 相关运营成本和短剧内容成本。营销服务毛利率从去年同期的 57% 降至约 52%，所以收入增长 19%，毛利只增长了 10%。',
        [evidence],
      )
    if (next === 'growth')
      return say(
        '三季度本土游戏增长来自多款产品的收入提升。广告方面，腾讯改进了推荐和投放，消费品和本地服务行业客户也增加了预算。海外游戏收入则受去年同期高基数影响，同比下滑 9%。',
        [evidence],
      )

    function askNext(topic: Dialogue['followUp'], answer: string, refs = [evidence]) {
      return say(answer, refs, undefined, topic)
    }
    if (cash && !game && !ad)
      return askNext(
        'cash',
        '腾讯二季度自由现金流为 −138 亿元，三季度降到 −691 亿元。公司提到了大额算力预付款。\n要不要看看剔除这笔预付后，两季还剩多少现金？',
        quarters,
      )
    if (game && !cash && !ad)
      return askNext(
        'games',
        '三季度，本土游戏收入约 476 亿元，同比增长 11%。海外游戏收入约 189 亿元，同比下降 9%。\n要不要看看本土和海外表现为什么差这么多？',
      )
    if (ad && !cash && !game)
      return askNext(
        'ads',
        '三季度营销服务收入同比增长 19%，毛利却只增长了 10%。\n要不要看看哪些成本拉低了广告业务的毛利率？',
      )
    if (game && ad && !cash)
      return askNext(
        'growth',
        '三季度，本土游戏收入同比增长 11%，海外游戏下降 9%，营销服务增长 19%。\n想知道哪几项业务拉动了增长吗？',
      )
    if (
      cash ||
      /先看|都看|分析|都要|研究|财报|业绩|盈利|营收|利润|收入|增长|驱动|核心|拆解|预测|假设|业务|经营|近况|最近|近期|表现|变化|怎么看|怎么样|重点|注意|关注|风险|整体|概况|情况|都可以|你来决定|你觉得呢|有什么问题|最关心/.test(
        q,
      )
    )
      return askNext(
        'cash',
        '腾讯三季度收入同比增长 8%，其中本土游戏和营销服务收入分别增长 11% 和 19%。\n但自由现金流连续两季为负，从二季度的 −138 亿元降到三季度的 −691 亿元。要不要拆开看看这两季的现金支出？',
        quarters,
      )
  } else {
    if (/假如|如果|售价|敏感|情景|降价|压力/.test(q))
      return say(
        '固定退出倍数，常规品售价比基准低 20% 时每股价值从 51.22 元降至 39.47 元。少数股东损益占比若再升至 32%，估值降到 34.57 元。',
        ['cx-framework'],
      )
    if (/交付|放量/i.test(q)) return researched(events.hbm.reply, events.hbm.refs, { event: 'hbm' })
    if (/归母|利润|风险|少数|财报|业绩|驱动|关注|近期|变化|最近|假设|分析|收入|三季|为什么|逻辑/.test(q))
      return say(
        '三季度税前利润环比增长约 21%，归母只增约 3%。少数股东损益占税前利润 34.88%，前三季为 29.83%。模型里 2027 年取 30%，这个判断还要看分厂利润分布。',
        ['cx-q3', 'cx-framework'],
      )
  }
}
