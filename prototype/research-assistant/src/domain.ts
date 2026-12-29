import { asksPrice } from './market.ts'
import { snapshotFor, snapshotAnswer, snapshotDate } from './companyModels.ts'
import type { Project, Settings, Draft, Panel } from './types.ts'
import { record, revise, scenarioLine, modelBasis, reviewFindings, resumeJob, pauseJob } from './core.ts'
export * from './core.ts'

// Read an absolute target or a change in percentage points. Ambiguous figures
// are left for the user to set in the model instead of guessing a parameter.
function requestedMargin(text: string, base: number): number | null | undefined {
  const q = text.replace(/\s/g, '').replaceAll('％', '%')
  const figures = [...q.matchAll(/[-−+]?\d+(?:\.\d+)?(?:%|个?百分点)/g)]
  if (!figures.length) return undefined
  if (
    !/毛利率/.test(q) ||
    /税率|净利率|订单|营收|收入增|费用率|市盈率|股本|良率|续费|同比|环比|成本率/.test(q)
  )
    return null
  const margin = q.slice(q.indexOf('毛利率') + 3)
  const fromTo = margin.match(
    /^(?:如果|明年|预计|能|将|会)*(?:从|由)?\d+(?:\.\d+)?%(?:降到|降至|下调至|升到|升至|上调至|变成|变为|回到|恢复到|恢复至|调整为|调整到|到|→|调整至)(\d+(?:\.\d+)?)%/,
  )
  if (figures.length === 2 && fromTo) return Number(fromTo[1])
  if (figures.length !== 1) return null
  const offset = margin.match(
    /^(?:比模型|较基准|比基准|较模型|预期|明年|如果|再|预计|将|会|比预期){0,5}(低|降低|下调|下滑|下降|上升|上调|提高|高)(\d+(?:\.\d+)?)个?百分点/,
  )
  if (offset)
    return Number((base + (/上升|上调|提高|高/.test(offset[1]) ? 1 : -1) * Number(offset[2])).toFixed(2))
  const target = margin.match(
    /^(?:如果|只有|仅有|按|为|是|明年|假设|预计|仅|能|到|降到|降至|降为|回到|恢复至|恢复到|调整到|调整为|下调至|上调至|保持在|设为|升至|升到|达到|改成|取|将|会|变成|变为|在|为准|：|=){0,6}(\d+(?:\.\d+)?)%/,
  )
  return target ? Number(target[1]) : null
}
export function runCommand(project: Project, raw: string, settings: Settings) {
  const q = raw.trim(),
    compact = q.replace(/[\s！？，。!?]/g, '')
  let p = project
  const answer = (text: string, panel: Panel = 'analysis', evidence?: number, probe?: string) => ({
    project: record(p, q, text, panel, evidence, probe),
    panel,
    evidence,
  })
  const cheng = p.id === 'cheng'
  const negated = /不要|先别|不用|不必|暂不|禁止|取消|不许|先不|先等等/.test(q)
  if (!negated && p.job?.status === 'waiting') {
    const pick = compact.match(
      /^(?:(?:请|这次|就|我们|优先|先|还是|照旧|我|选|选择|采用|使用|按|用|按照|看|的|以))*(合同金额|金额|客户数|93%|88%)/,
    )
    if (pick && !/[?？]|要不要|能否|或者|还是|怎么|为什么|是否|区别|对比|哪[个种项]|哪些/.test(q)) {
      const choice = /客户数|88/.test(pick[1]) ? '客户数 · 88%' : '合同金额 · 93%'
      p = resumeJob(p, Date.now(), choice)
      return answer('这次用' + choice + '，另一项作为对照。继续整理研究结果。', 'job')
    }
  }
  if (!negated && p.job?.status === 'running' && /^(请|帮我|先)?暂停(研究|任务|一下)?$/.test(compact)) {
    p = pauseJob(p)
    return answer('已暂停研究，保留当前进度。', 'job')
  }
  if (
    !negated &&
    p.job?.status === 'paused' &&
    /^(请|帮我)?(继续|恢复|接着)(研究|任务|整理|做)?$/.test(compact)
  ) {
    p = resumeJob(p)
    return answer('已从暂停处继续研究。', 'job')
  }
  const hypothetical =
    /测算|估值|目标价|影响多大|盈利|假设|情景|敏感性|算一下|算一算|如果|假如|若|会怎样|降到|降至/.test(
      compact,
    )
  const askedNumber = q.match(/([0-9]+(?:\.[0-9]+)?)\s*[%％]/)
  const wantDraft =
    /加上|加入|补上|引用|加到|放到|写入|写进|补充|放在|移到|记到|做成|整理成|生成|更新|写到|帮我写|替换成|添加|置顶|改成|前置|采用|放前面/.test(
      compact,
    )
  if (/个人备注|仅自己|记个笔记|私下记|私人笔记/.test(compact) && !negated) {
    return answer('个人备注单独保存。你可以在这里单独记录，不会带进对外稿件。', 'notes')
  }
  if (/跟踪|监控|关注|提醒|持续观察|盯住|帮我盯|追踪/.test(compact) && !negated)
    return answer('可以。先确认关注的指标、触发条件和周期，保存后可在这里预演下一次检查。', 'follow')
  if (/定稿|导出|发给|分享|打印|下载|复制|交付/.test(compact) && !negated)
    return answer(
      '已打开' + p.draft.kind + '。请核对后再定稿或导出。个人备注不随稿件导出，原型不会向外发送。',
      'draft',
    )
  if (!negated && wantDraft) {
    const changes: string[] = []
    const patch: Partial<Draft> = {}
    const call = p.docs.find((d) => d.type === 'call')
    if (/原话|管理层说|纪要摘录/.test(compact) && call && (!p.draft.quote || /替换成/.test(compact))) {
      patch.quote = '“' + call.text + '”\n' + call.name + ' · ' + call.location
      changes.push('引用管理层原话')
    }
    if (/追问|问题/.test(compact) && /开头|前面|前置|最前|置顶|第一位|最上/.test(compact)) {
      patch.first = true
      changes.push('将追问放到开头')
    }
    if (/同比|去年同期/.test(compact) && cheng) {
      patch.comparison = '本季毛利率 29%，去年同期 31%，同比下降 2 个百分点。'
      changes.push('补入同比变化')
    }
    if (
      /这次测算|情景测算|测算结果|当前测算|估值结果|估值测算|情景结果|当前情景/.test(compact) &&
      p.model &&
      !askedNumber
    ) {
      patch.scenario = scenarioLine(p) + '\n' + modelBasis(p.model)
      changes.push('写入当前情景')
    }
    if (/研究报告|晨会稿/.test(compact) && /做成|整理成|生成|改成|帮我写/.test(compact)) {
      patch.kind = compact.includes('研究报告') ? '研究报告' : '晨会稿'
      changes.push('整理为' + patch.kind)
    }
    if (!changes.length && p.draft.quote && /原话|纪要摘录/.test(compact))
      return answer('稿件里已有引用，已保留你编辑过的文字。', 'draft')
    if (changes.length) {
      p = revise(p, patch)
      return answer(
        p === project ? '稿件里已有这些内容。' : '已' + changes.join('、') + '。可以在工具栏撤销。',
        'draft',
      )
    }
  }
  if (negated && (!hypothetical || /写入|写进|加上|保存|加入/.test(q)))
    return answer('保留当前稿件和原始资料。你可以继续追问、核对原文，或试算其他情景。')
  const snapshot = snapshotFor(p)
  if (
    snapshot &&
    (asksPrice(q) || /股本|配售|EPS|每股收益|股数|估值|129.*127|0[.]8376|0[.]8139/i.test(q)) &&
    !/打开|进入|假设|如果|假如|若|情景|敏感性|测算|降至|降到/.test(q)
  ) {
    const result = snapshotAnswer([p.name], p.docs, q)
    if (result && !result.used.length) return answer(result.answer)
    if (result)
      return answer(
        result.answer,
        'sources',
        p.docs.findIndex((d) => d.ref === result.used[0]),
      )
  }
  if (
    snapshot &&
    !p.model &&
    ((hypothetical && !/盈利/.test(q)) || /估值|测算|模型|折现|市盈率|DCF|H29|D37|公式/i.test(q))
  ) {
    const index = p.docs.findIndex((d) => d.snapshot && d.name === snapshot.valuation.name)
    return answer(
      snapshot.valuation.text +
        '\n' +
        snapshotDate +
        ' 原模型。可在测算页调整' +
        ((p.snapshotId ?? p.id) === 'cxmt' ? '盈利预测、市盈率和折现率。' : '股权价值。'),
      'model',
      index,
    )
  }
  if (snapshot && /研发|归母|每股收益|股数|EPS|盈利|中报|季报|年报|收入|营收|净利|毛利|亏损/i.test(q)) {
    const result = snapshotAnswer([p.name], p.docs, q)
    if (result)
      return answer(
        result.answer,
        'sources',
        result.used.length ? p.docs.findIndex((d) => d.ref === result.used[0]) : undefined,
      )
  }
  if (p.sector === '工业软件' && !hypothetical) {
    if (/回款|收入质量|经营现金流|账期|应收|周转|还缺|反证|收现/.test(compact)) {
      return answer(
        '订阅收入占比提高了 14 个百分点，但平均回款周期延长了 23 天。要判断收入质量有没有改善，先把合同账期与实际收款日对上。',
        'sources',
        2,
        '回款变慢是因为延长了信用期，还是逾期客户变多了？',
      )
    }
    if (/壁垒|客户集中|客户黏性|迁移|替换/.test(compact)) {
      return answer(
        '历史图纸转换和培训会增加换软件的成本。但前五大客户贡献了 41% 的收入，大客户仍可能要求降价。',
        'sources',
        1,
        '前五大客户续约时，折扣和席位数分别发生了什么变化？',
      )
    }
    if (/订阅|商业模式/.test(compact))
      return answer(
        '泊舟按软件席位和使用期限收费。订阅收入占比从 62% 提升到 76%，尚未拆分新客户、老客户续约和增购的贡献。',
        'sources',
        0,
        '新增订阅收入里有多少来自老客户增购？',
      )
  }
  if (/上次|推翻|改变判断|还缺|反证|原来的判断|之前的判断|改变结论|失效|风险|证伪/.test(q) && !hypothetical) {
    const previous = p.releases.at(-1)?.draft.body || p.previous
    const text = cheng
      ? '订单仍在增长。毛利率低于预期 3 个百分点，暂时保留需求判断，先检查成本假设。'
      : p.interpretation
    return answer(
      (previous
        ? (p.releases.length
            ? '最近一次定稿里写道，“' + previous.slice(0, 174) + '”'
            : previous.slice(0, 174)) + '\n\n'
        : '') +
        text +
        '\n' +
        p.gap,
      'sources',
      cheng ? 2 : 0,
      cheng
        ? '能否分别量化产线爬坡、产品组合和价格变化对毛利率的影响？'
        : p.id === 'qihai'
          ? '这次库存回落是因为终端销售加快，还是厂家减少发货？'
          : p.id === 'lichuan'
            ? '流失客户的合同规模和增购情况如何？'
            : undefined,
    )
  }
  if (hypothetical || (askedNumber && /毛利/.test(compact))) {
    if (!p.model)
      return answer('还没有可用的估值假设。先填入你核对过的模型数据，再试算次年毛利率变化。', 'model')
    const margin = requestedMargin(q, p.model.base)
    if (margin === null)
      return answer(
        '需要确认次年毛利率。请给一个明确的目标值，例如“次年毛利率为 30%”，也可以拖动滑杆。当前测算保持不变。',
        'model',
      )
    const proposed = margin ?? p.assumption
    if (proposed <= p.model.costs || proposed > 100)
      return answer(
        '这个输入超出了当前简化模型适用的盈利区间。请把毛利率设在费用率以上且不超过 100%。',
        'model',
      )
    p = { ...p, assumption: proposed }
    return answer(
      (cheng && margin === undefined
        ? '订单在增长，但新产线仍在爬坡。我把不同恢复速度下的估值放在一起了。\n\n'
        : '') +
        scenarioLine(p) +
        '\n只在副本中测算了变化，原模型和稿件都没有改动。',
      'model',
    )
  }
  if (/公式|模型原文|H29|模型依据|模型预期/.test(q) && p.model)
    return answer(
      '可以在模型摘录里核对原来的预测口径，再在测算中展开公式。',
      'sources',
      Math.max(
        0,
        p.docs.findIndex((d) => d.type === 'sheet'),
      ),
    )
  if (/业绩会|原话|管理层|爬坡|良率|为什么|什么原因|成本/.test(compact) && cheng)
    return answer('管理层只提到“' + p.docs[2].text + '”\n' + p.gap, 'sources', 2)
  if (/依据|原文|出处|财报|来源|证据|数据|数字|材料|第.+页|毛利率|同比|订单|核查|核对|查一下/.test(compact))
    return answer(
      p.docs.length
        ? p.docs[0].text.slice(0, 320) + (p.docs[0].text.length > 320 ? '…' : '') + '\n' + p.docs[0].takeaway
        : '还没有可供核对的材料。上传文件或粘贴摘录后可以在这里查看。',
      'sources',
      0,
    )
  if (
    /回款|现金流|壁垒|商业模式|竞争|续费|库存|渠道|需求|客户|核心|逻辑|观点|判断|结论|总结|怎么看|分析一下/.test(
      compact,
    )
  ) {
    const matches = p.docs.findIndex((d) =>
      ['回款', '现金流', '壁垒', '商业模式', '续费', '库存', '渠道', '需求', '客户'].some(
        (word) => q.includes(word) && d.text.includes(word),
      ),
    )
    return answer(reviewFindings(p).slice(0, 560), 'sources', Math.max(0, matches))
  }
  if (/稿|报告|初稿|问题清单|修改|编辑/.test(compact))
    return answer('打开了现有稿件。你可以直接编辑，或告诉我“把追问放在前面”。本次没有自动改写。', 'draft')
  if (/任务|进度|研究进展/.test(compact) && p.job) return answer('这是这次研究的任务记录。', 'job')
  if (/偏好|研究框架|我喜欢/.test(compact))
    return answer(
      '这次研究采用的关注点是' +
        p.framework +
        '。当前交付偏好是' +
        settings.preference +
        ' 可在“记忆”中修改。',
    )
  return answer(
    '这句请求超出了演示范围，我保留了原稿。可以换一种问法，比如“还缺什么证据”，也可以把它作为新任务交给我。',
  )
}
