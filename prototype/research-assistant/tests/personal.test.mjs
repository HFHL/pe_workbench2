import test from 'node:test'
import assert from 'node:assert/strict'
import {
  startPersonal,
  uploadTencent,
  finishWork,
  pendingWork,
  personalNotices,
  material,
} from '../src/personal.ts'
import { answerPersonal } from '../src/personalChat.ts'
const now = Date.parse('2026-12-29T09:00:00+08:00')
const file = {
  name: 'my.xlsx',
  type: 'sheet',
  text: '',
  ref: 'workbook-test',
  original: { id: 'test', name: 'my.xlsx', size: 100 },
  imported: { name: '腾讯控股', code: '0700.HK', sheets: ['SOTP', 'IS'], method: '分部估值' },
}
const upload = () => uploadTencent(startPersonal(), file, now, true)
const ask = (s, q, at = now) => answerPersonal(s, q, undefined, at)?.state
const finish = (s, kind, ok = true) => {
  const job = pendingWork(s).find((item) => item.kind === kind)
  assert.ok(job, kind)
  return finishWork(s, job, job.due, ok)
}
test('only Changxin exists on opening, timeline, documents and alerts are linked', () => {
  const s = startPersonal()
  assert.deepEqual(
    s.projects.map((p) => p.name),
    ['长鑫科技'],
  )
  assert.ok(s.dialogue.at(-1).at - s.dialogue[0].at > 30 * 86400000)
  assert.ok(s.dialogue.some((m) => m.question.includes('更新') && m.question.includes('模型')))
  assert.ok(s.projects[0].docs.some((d) => d.ref === 'cx-book'))
  assert.ok(personalNotices(s).some((n) => n.notice === 'risk'))
  assert.equal(JSON.stringify(s).includes('腾讯'), false)
})
test('new coverage works autonomously, requesting a model update keeps the original in place', () => {
  let s = upload()
  assert.match(s.dialogue.at(-1).answer, /？/)
  assert.equal(s.projects.length, 2)
  assert.equal(uploadTencent(s, file, now, true).projects.length, 2)
  assert.deepEqual(
    pendingWork(s).map((j) => j.kind),
    ['framework'],
  )
  s = ask(s, '重点看看广告和游戏，再看看 AI 对自由现金流的影响')
  assert.match(s.dialogue.at(-1).answer, /现金/)
  s = finish(s, 'framework')
  assert.ok(s.projects[0].docs.some((d) => d.ref === 'tx-framework'))
  assert.ok(!s.projects[0].docs.some((d) => d.ref === 'tx-book'))
  s = ask(s, '先不要更新估值模型，只看现金流')
  assert.ok(!pendingWork(s).some((j) => j.kind === 'model'))
  s = ask(s, '按照最新的财报把估值模型更新一下')
  s = ask(s, '帮我更新腾讯的模型')
  assert.equal(pendingWork(s).filter((j) => j.kind === 'model').length, 1)
  const job = pendingWork(s).find((j) => j.kind === 'model')
  s = ask(s, '长鑫的估值为什么下调')
  assert.match(s.dialogue.at(-1).answer, /51.22/)
  s = JSON.parse(JSON.stringify(s))
  assert.strictEqual(finishWork(s, job, now + 30000, true), s)
  assert.ok(!s.projects[0].docs.some((d) => d.ref === 'tx-book'))
  assert.equal(s.projects[0].docs.filter((d) => d.ref === file.ref).length, 1)
  assert.strictEqual(finishWork(s, job, now + 35000, true), s)
  assert.strictEqual(finishWork(s, job, now + 60000, true), s)
  assert.ok(!personalNotices(s).some((m) => m.notice === 'model' && m.owner === 'tx'))
})
test('腾讯框架、暂停与恢复跟踪均不生成预警，长鑫已读和未读历史预警照常保留', () => {
  let s = finish(upload(), 'framework')
  assert.deepEqual(pendingWork(s), [])
  assert.doesNotMatch(s.dialogue.at(-1).answer, /跟踪|预警|提醒/)
  s = ask(s, '暂停跟踪腾讯')
  assert.equal(pendingWork(s).length, 0)
  s = ask(s, '以后帮我长期盯着腾讯，风险及时告诉我')
  assert.deepEqual(
    personalNotices(s)
      .filter((n) => n.notice === 'risk')
      .map((n) => [n.owner, !!n.read]),
    [
      ['cx', false],
      ['cx', true],
    ],
  )
  assert.match(s.dialogue.at(-1).answer, /自由现金流/)
  assert.doesNotMatch(s.dialogue.at(-1).answer, /提醒|预警/)
  assert.equal(pendingWork(ask(s, '继续帮我跟踪腾讯')).length, 0)
})
test('unmatched workbook or failed background check never publishes a replacement', () => {
  let s = uploadTencent(startPersonal(), file, now, false)
  s = ask(s, '更新腾讯模型')
  assert.ok(!pendingWork(s).some((j) => j.kind === 'model'))
  s = ask(upload(), '用最近季报帮我调一下模型')
  s = finish(s, 'framework', false)
  assert.ok(!s.projects[0].docs.some((d) => d.ref === 'tx-book'))
  assert.equal(s.dialogue.at(-1).notice, 'error')
  assert.equal(pendingWork(s)[0].kind, 'model')
  s = finish(s, 'model', false)
  assert.equal(pendingWork(s).length, 0)
  assert.equal(s.dialogue.at(-1).notice, 'error')
  assert.deepEqual(
    s.projects[0].docs.filter((d) => d.type === 'sheet').map((d) => d.ref),
    [file.ref],
  )
  assert.ok(!personalNotices(s).some((n) => n.owner === 'tx' && n.notice === 'model'))
  const retry = ask(s, '重新更新腾讯模型', now + 95000)
  assert.ok(pendingWork(retry).some((j) => j.kind === 'model'))
})
test('reading history, checking progress, or declining action cannot start or cancel a model', () => {
  const s = upload()
  for (const prompt of [
    '你什么时候更新过估值模型？',
    '先不调整估值模型，只分析游戏',
    '更新模型需要多久？',
    '现在模型更新了吗？',
    '原估值模型是怎么更新的？',
    '我还不想更新模型',
  ]) {
    const status = ask(s, prompt)
    assert.ok(!status || !pendingWork(status).some((j) => j.kind === 'model'), prompt)
  }
  const job = ask(s, '按最近财报更新一下我的模型，做好了叫我')
  assert.ok(pendingWork(job).some((j) => j.kind === 'model'))
  assert.ok(pendingWork(ask(job, '能不能取消更新模型？')).some((j) => j.kind === 'model'))
  assert.ok(!pendingWork(ask(job, '取消模型更新')).some((j) => j.kind === 'model'))
})

test('tracking, delivery instructions and model changes are scoped to their own clauses', () => {
  const s = upload()
  for (const prompt of [
    '腾讯暂时不更新模型',
    '打开模型更新记录',
    '如果更新估值模型会怎样？',
    '只更新投资框架，估值模型保留原样',
    '更新一下框架，暂时别动模型',
    '请解释“更新模型”是什么意思',
    '不要取消更新模型',
  ]) {
    const status = ask(s, prompt)
    assert.ok(!status || !pendingWork(status).some((j) => j.kind === 'model'), prompt)
  }
  for (const prompt of [
    '更新一下腾讯的估值模型，更新完了通知我',
    '更新估值模型，完成了通知我',
    '把腾讯的模型按最新的财报更新一下，做完跟我说',
    '更新估值模型，原来的格式不要变',
  ]) {
    assert.ok(
      pendingWork(ask(s, prompt)).some((j) => j.kind === 'model'),
      prompt,
    )
  }
  const ready = finish(s, 'framework')
  const tracking = ask(ready, '先不用更新估值模型，继续跟踪腾讯')
  assert.equal(tracking.projects[0].personal.tracking, true)
  assert.ok(!pendingWork(tracking).some((j) => j.kind === 'risk'))
  assert.ok(!pendingWork(tracking).some((j) => j.kind === 'model'))
  const frozen = ask(ready, '暂停跟踪腾讯')
  assert.equal(ask(frozen, '现在在跟踪腾讯吗？').projects[0].personal.tracking, false)
})

test('existing archived versions can still answer price target and company comparison questions', async () => {
  const { compareCompanies } = await import('../src/comparison.ts')
  const { companies } = await import('../src/board.ts')
  const s = finish(upload(), 'framework')
  s.projects[0].docs.push(material('tx-book'))
  assert.match(ask(s, '腾讯的目标价是多少').dialogue.at(-1).answer, /484.23/)
  assert.match(ask(s, '长鑫每股价值？').dialogue.at(-1).answer, /51.22/)
  const result = compareCompanies(companies(s))
  assert.match(result.summary, /484.23/)
  assert.match(result.summary, /51.22/)
  assert.ok(result.items.every((i) => i.doc.ref.endsWith('-book')))
})

test('questions without punctuation, prohibitions and double negatives are safe', () => {
  const s = upload()
  for (const prompt of [
    '需要什么资料才能更新模型',
    '最近的模型更新情况',
    '调模有什么风险',
    '请勿更新模型',
    '更新模型会怎么样',
    '模型更新到哪了',
    '假如更新模型会影响现金吗',
  ]) {
    const status = ask(s, prompt)
    assert.ok(!status || !pendingWork(status).some((j) => j.kind === 'model'), prompt)
  }
  assert.equal(ask(s, '不要停止跟踪腾讯').projects[0].personal.tracking, true)
  assert.equal(ask(s, '请不要取消对腾讯的风险提醒').projects[0].personal.tracking, true)
})

test('腾讯先开放提问，经营全貌引出现金流，插入框架通知后还能接着追问', () => {
  let s = upload()
  const opening = s.dialogue.at(-1).answer
  assert.match(opening, /你想先看什么？/)
  assert.doesNotMatch(opening, /游戏|广告|现金流|还是/)
  s = ask(s, '腾讯最近的经营情况怎么样？有哪些变化值得关注？')
  const first = s.dialogue.at(-1)
  assert.match(first.answer, /收入同比增长 8%/)
  assert.match(first.answer, /自由现金流连续两季为负/)
  assert.match(first.answer, /138.*691/)
  assert.doesNotMatch(first.answer, /预付|860 亿元/)
  assert.deepEqual(first.refs, ['tx-q3', 'tx-h1'])
  s = JSON.parse(JSON.stringify(finish(s, 'framework')))
  for (const question of [
    '那收入还在涨，钱都花到哪儿去了？',
    '那是为什么？',
    '好，拆开看看',
    '帮我拆一下',
    '好',
    '为什么现金流成了负数？',
  ]) {
    const after = ask(s, question)
    const reply = after.dialogue.at(-1)
    assert.match(reply.answer, /算力.*预付/)
    assert.match(reply.answer, /514.*860/)
    assert.match(reply.answer, /376.*169/)
    assert.deepEqual(reply.refs, ['tx-q3', 'tx-h1'])
    assert.ok(!pendingWork(after).some((j) => j.kind === 'model'))
  }
})
test('同一句追问沿用刚选的业务，切换话题或公司时以本次问题为准', () => {
  for (const [start, followUp, detail] of [
    ['先看游戏', /本土.*海外.*？/s, /海外.*高基数/],
    ['我更关心广告', /营销服务.*毛利.*？/s, /AI.*运营成本.*短剧/],
    ['先看看现金流', /现金流.*？/s, /860/],
    ['我想了解游戏和广告', /游戏.*营销服务.*？/s, /广告.*推荐/],
  ]) {
    const s = ask(upload(), start)
    assert.match(s.dialogue.at(-1).answer, followUp)
    const interrupted = finish(s, 'framework')
    const response = ask(interrupted, '为什么？')
    assert.match(response.dialogue.at(-1).answer, detail)
    assert.ok(!pendingWork(response).some((j) => j.kind === 'model'))
    assert.match(ask(s, '长鑫的利润为什么没跟上？').dialogue.at(-1).answer, /少数股东/)
  }
  const games = ask(upload(), '先看游戏')
  assert.match(ask(games, '先不用了').dialogue.at(-1).answer, /先不展开/)
  assert.match(ask(games, '那广告毛利率为什么降了？').dialogue.at(-1).answer, /短剧/)
  assert.match(ask(ask(games, '再看看广告'), '展开说说').dialogue.at(-1).answer, /短剧/)
  assert.ok(!pendingWork(ask(games, '好')).some((j) => j.kind === 'model'))
  assert.ok(pendingWork(ask(games, '更新腾讯估值模型')).some((j) => j.kind === 'model'))
})
test('顺着助理原话追问，业务解释和询问披露金额分开处理', () => {
  const s = upload()
  for (const [topic, prompt, expected] of [
    ['先看广告', '哪些成本拉低了广告业务的毛利率？', /AI.*短剧/],
    ['先看广告', '哪些成本？', /AI.*短剧/],
    ['先看游戏和广告', '哪几项业务拉动了增长？', /广告.*推荐/],
    ['先看游戏', '本土和海外表现为什么差这么多？', /高基数/],
    ['先看现金流', '剔除这笔预付后，两季还剩多少现金？', /376.*169/],
  ]) {
    const reply = ask(ask(s, topic), prompt)?.dialogue.at(-1)
    assert.match(reply?.answer ?? '', expected, prompt)
    assert.doesNotMatch(reply.answer, /？/)
  }
})
test('建档过程中也能问经营情况和金额，改口时听取新方向', () => {
  const s = upload()
  assert.match(ask(s, '腾讯最近的经营情况怎么样了？').dialogue.at(-1).answer, /691/)
  assert.match(ask(s, '框架整理得怎么样了？').dialogue.at(-1).answer, /正在/)
  assert.match(ask(s, '游戏业务收入是多少？').dialogue.at(-1).answer, /476.*189/)
  assert.match(ask(s, '三季度自由现金流是多少？').dialogue.at(-1).answer, /−691/)
  assert.match(ask(s, '预付了多少钱？').dialogue.at(-1).answer, /514.*860/)
  assert.match(ask(s, '先不看游戏，想看广告').dialogue.at(-1).answer, /哪些成本/)
})

test('现金流从指定季度的披露句提取，缺口径时报错，不挪用相邻数字', async () => {
  const { cashFromPage, prepayments } = await import('../src/personalReply.ts')
  const text =
    '資本支出 88 億元。二零二六年第三季，本集團錄得負自由現金流人民幣 120 億元，其他 60 億元。若剔除算力採購的預付款，我們的自由現金流將轉正至人民幣 57 億元。'
  const cash = cashFromPage(text, '三')
  assert.deepEqual(cash, { reported: -120, adjusted: 57 })
  assert.throws(() => cashFromPage(text, '二'))
  assert.throws(() => cashFromPage(text.replace('預付款', '收入'), '三'))
  const computed = prepayments({ reported: -50, adjusted: 72 }, cash)
  assert.match(computed.answer, /122.*177.*少了 15/s)
  assert.match(computed.detail, /57.*120.*177/)
})

test('研究问答先简短说明核对方向，追问承接上一轮，确认和无资料回复不虚构工具', async () => {
  const { queueReply } = await import('../src/personalReply.ts')
  const cx = queueReply(ask(startPersonal(), '长鑫的估值为什么下调了？')).dialogue.at(-1)
  assert.match(cx.opening, /原表.*复核版/)
  const first = queueReply(ask(upload(), '腾讯最近的经营情况怎么样？有哪些变化值得关注？'))
  const follow = queueReply(ask(first, '那收入还在涨，钱都花到哪儿去了？')).dialogue.at(-1)
  assert.match(first.dialogue.at(-1).opening, /两季/)
  assert.match(follow.opening, /现金支出/)
  assert.doesNotMatch(follow.opening, /预付|514|860/)
  assert.equal(follow.answer, '')
  for (const question of ['更新腾讯的模型', '先不看了', '腾讯股价是多少']) {
    const reply = queueReply(ask(first, question)).dialogue.at(-1)
    assert.equal(reply.opening, undefined)
  }
})
test('逐字输出在句读处停顿，金额和百分比一次显示完整', async () => {
  const { replyFrames } = await import('../src/personalReply.ts')
  const text = '收入增长 8%，现金流为 −691 亿元。每股 51.22 元。'
  const frames = replyFrames(text)
  const parts = frames.map(({ end }) => text.slice(0, end))
  assert.equal(parts.at(-1), text)
  assert.ok(parts.includes('收') && parts.includes('收入'))
  assert.ok(parts.every((s) => !/(?:8|−|−6|−69|5|51\.?|51\.2)$/.test(s)))
  const gap = (suffix) => {
    const i = parts.findIndex((s) => s.endsWith(suffix))
    return frames[i + 1].at - frames[i].at
  }
  assert.ok(gap('亿元。') > gap('8%，') && gap('8%，') > gap('收入'))
  assert.ok(frames.at(-1).at > 1900)
})
test('调模立即受理，但不会跟研究答案同时打字，后续提问也按对话顺序展示', async () => {
  const { queueReply, replySchedule, completeReply, replyFrames } = await import('../src/personalReply.ts')
  const s = queueReply(ask(upload(), '腾讯经营情况怎么样？', now + 10000))
  const research = s.dialogue.at(-1)
  const accepted = queueReply(ask(s, '更新腾讯估值模型', now + 11000))
  const confirmation = accepted.dialogue.at(-1)
  assert.ok(pendingWork(accepted).some((job) => job.kind === 'model'))
  const next = queueReply(ask(accepted, '游戏收入呢？', now + 12000))
  const before = replySchedule(next.dialogue)
  assert.equal(before.pending.id, research.id)
  assert.equal(before.starts.has(confirmation.id), false)
  const published = completeReply(next, research.id, research.preparing, {
    finished: now + 20000,
    elapsed: 6250,
    steps: [],
  })
  const ready = replySchedule(JSON.parse(JSON.stringify(published.dialogue)))
  assert.equal(ready.pending.id, next.dialogue.at(-1).id)
  assert.ok(
    ready.starts.get(confirmation.id) >
      ready.starts.get(research.id) + replyFrames(research.preparing).at(-1).at,
  )
  assert.ok(ready.after >= ready.starts.get(confirmation.id) + replyFrames(confirmation.answer).at(-1).at)
})
test('在开场中途重置不会继续读取文件或发出回答', async () => {
  const { queueReply, prepareReply } = await import('../src/personalReply.ts')
  const s = queueReply(ask(upload(), '看看腾讯最近的经营情况'))
  const controller = new AbortController()
  const steps = []
  const result = prepareReply(s.dialogue.at(-1), s.projects[0], controller.signal, (step) => steps.push(step))
  controller.abort()
  await assert.rejects(result, { name: 'AbortError' })
  assert.equal(steps.length, 1)
  assert.ok(steps[0].openingAt)
  assert.equal(steps[0].done.length, 0)
})
test('问答在刷新后可恢复，迟到的结果不覆盖后来的消息或重置后的开场', async () => {
  const { queueReply, completeReply } = await import('../src/personalReply.ts')
  const turn = queueReply(ask(upload(), '腾讯最近的情况怎么样？'))
  const m = turn.dialogue.at(-1)
  assert.equal(m.answer, '')
  assert.match(m.preparing, /691/)
  const later = finish(JSON.parse(JSON.stringify(turn)), 'framework')
  const done = completeReply(later, m.id, m.preparing, { steps: [], elapsed: 1234, finished: now + 1234 })
  assert.equal(done.dialogue.at(-1).notice, 'framework')
  assert.equal(done.dialogue.at(-2).answer, m.preparing)
  assert.equal(done.dialogue.at(-2).preparing, undefined)
  assert.match(ask(done, '为什么？').dialogue.at(-1).answer, /860/)
  const initial = startPersonal()
  assert.strictEqual(completeReply(initial, m.id, '已过期'), initial)
  assert.strictEqual(completeReply(done, m.id, '已过期'), done)
})
test('调模、取消与跟踪确认不排在研究任务后面，原件读取失败也不改写操作结果', async () => {
  const { queueReply } = await import('../src/personalReply.ts')
  let s = queueReply(ask(upload(), '腾讯最近的经营情况怎么样？'))
  const q = s.dialogue.at(-1)
  for (const [prompt, expected] of [
    ['更新腾讯估值模型', /在后台更新/],
    ['取消腾讯模型更新', /已经停止/],
    ['暂停跟踪腾讯', /已暂停/],
  ]) {
    s = queueReply(ask(s, prompt))
    assert.match(s.dialogue.at(-1).answer, expected)
    assert.deepEqual(
      s.dialogue.filter((m) => m.preparing),
      [q],
    )
  }
  assert.ok(!pendingWork(s).some((j) => j.kind === 'model'))
})

test('问调模耗时不发起委托，问剩余时间不重置原任务', () => {
  const s = upload()
  for (const question of [
    '更新腾讯模型要花多长时间',
    '腾讯调模要几分钟',
    '更新腾讯模型耗时多少',
    '腾讯新模型交付大概要多长时间',
    '更新腾讯模型，大概还要多久',
  ]) {
    const after = ask(s, question)
    assert.deepEqual(pendingWork(after), pendingWork(s), question)
    assert.match(after.dialogue.at(-1).answer, /90 秒/, question)
  }
  const started = ask(s, '按最近几天的公告更新腾讯模型')
  assert.equal(pendingWork(started).filter((job) => job.kind === 'model').length, 1)
  for (const question of ['腾讯模型更新还剩多少秒？', '还剩多少秒？', '大概还得等几分钟']) {
    const after = ask(started, question, now + 24000)
    assert.deepEqual(pendingWork(after), pendingWork(started), question)
    assert.match(after.dialogue.at(-1).answer, /66 秒/, question)
  }
})

test('投资框架未通过核验时，已交付的工作簿仍可单独回答目标价', () => {
  const s = finish(finish(ask(upload(), '更新腾讯模型'), 'framework', false), 'model')
  const message = ask(s, '腾讯的目标价是多少？', now + 90001).dialogue.at(-1)
  assert.deepEqual(message.refs, ['tx-book'])
  assert.match(message.answer, /484\.23.*485/)
  assert.doesNotMatch(message.answer, /409\.67/)
})

test('腾讯调模从委托算 90 秒，期间可查进度和取消，交付仅一次且保留原表', () => {
  const accepted = now + 23456
  let s = ask(upload(), '按最新财报和公告更新腾讯的估值模型，完成了通知我。', accepted)
  const job = pendingWork(s).find((j) => j.kind === 'model')
  assert.ok(job)
  assert.equal(job.due, accepted + 90000)
  assert.match(s.dialogue.at(-1).answer, /在后台更新/)
  s = JSON.parse(JSON.stringify(finish(s, 'framework')))
  const later = accepted + 40000
  assert.strictEqual(finishWork(s, job, job.due - 1, true), s)
  assert.ok(!personalNotices(s).some((m) => m.owner === 'tx' && m.notice === 'risk'))
  assert.ok(personalNotices(s).some((m) => m.owner === 'cx' && m.notice === 'model'))
  assert.ok(!personalNotices(s).some((m) => m.owner === 'tx' && m.notice === 'model'))
  assert.deepEqual(
    s.projects[0].docs.filter((doc) => doc.type === 'sheet').map((d) => d.ref),
    [file.ref],
  )
  for (const q of [
    '腾讯模型更新好了吗？',
    '腾讯的模型更新要多久？',
    '腾讯的估值模型进度如何？',
    '腾讯新模型交付大概要多长时间',
  ]) {
    const reply = ask(s, q, later).dialogue.at(-1)
    assert.match(reply.answer, /50 秒/, q)
    assert.doesNotMatch(reply.answer, /484|485|可以直接让我|%/, q)
  }
  assert.match(ask(s, '再更新一次腾讯估值模型', later).dialogue.at(-1).answer, /还在后台/)
  assert.match(ask(s, '腾讯最新的目标价是多少？', later).dialogue.at(-1).answer, /后台/)
  assert.equal(answerPersonal(s, '打开腾讯的估值模型', undefined, later).section, 'valuation')
  const cancelled = ask(s, '取消腾讯模型更新', later)
  assert.equal(cancelled.projects[0].personal.jobs.length, 0)
  assert.strictEqual(finishWork(cancelled, job, job.due, true), cancelled)
  const reset = startPersonal()
  assert.strictEqual(finishWork(reset, job, job.due, true), reset)
  const done = finishWork(s, job, job.due, true)
  assert.equal(pendingWork(done).length, 0)
  assert.deepEqual(
    done.projects[0].docs.filter((d) => d.type === 'sheet').map((d) => d.ref),
    [file.ref, 'tx-book'],
  )
  assert.deepEqual(
    personalNotices(done)
      .filter((n) => n.owner === 'tx')
      .map((n) => n.notice),
    ['model', 'framework'],
  )
  const notice = done.dialogue.at(-1)
  assert.deepEqual(notice.refs, ['tx-book', 'verified-checks'])
  assert.doesNotMatch(notice.answer, /风险|预警|484|485/)
  assert.strictEqual(finishWork(done, job, job.due + 1, true), done)
  assert.equal(answerPersonal(done, '打开腾讯的估值模型', undefined, job.due + 1).section, 'valuation')
  assert.match(ask(done, '腾讯的目标价是多少', job.due + 1).dialogue.at(-1).answer, /484.23/)
  assert.equal(pendingWork(ask(done, '再更新一次腾讯估值模型', job.due + 1)).length, 0)
})

test('旧版 36 秒的任务不提前交付，未设期限的委托也以原始委托时间恢复，不带回腾讯预警', async () => {
  const { restorePersonal } = await import('../src/personal.ts')
  const s = ask(upload(), '更新腾讯估值模型')
  const legacy = pendingWork(s).find((j) => j.kind === 'model')
  legacy.due = now + 36000
  for (const ok of [true, false]) {
    assert.ok(finishWork(s, legacy, now + 37000, ok) === s)
  }
  s.projects[0].personal.jobs.push({ owner: 'tx', kind: 'risk', id: 'old-risk', start: now, due: now + 2000 })
  s.dialogue.push({
    owner: 'tx',
    notice: 'risk',
    title: '旧腾讯提醒',
    id: 'alert',
    question: '',
    answer: '旧提醒',
    at: now,
  })
  for (const due of [undefined, now + 36000]) {
    legacy.due = due
    const restored = restorePersonal(JSON.parse(JSON.stringify(s)))
    assert.deepEqual(
      pendingWork(restored).map((j) => j.kind),
      ['framework', 'model'],
    )
    assert.equal(pendingWork(restored)[1].due, now + 90000)
    assert.equal(
      restored.dialogue.some((m) => m.id === 'alert'),
      false,
    )
    assert.ok(personalNotices(restored).some((m) => m.notice === 'risk' && m.owner === 'cx'))
    assert.equal(finish(finish(restored, 'framework'), 'model').dialogue.at(-1).notice, 'model')
  }
})

test('助理与资料统一称投资框架，旧称仍能打开报告', () => {
  const s = upload()
  const ready = finish(s, 'framework')
  for (const turn of [
    s.dialogue.at(-1),
    ask(s, '腾讯的框架整理好了吗？').dialogue.at(-1),
    ready.dialogue.at(-1),
    ask(ready, '打开腾讯的投资框架').dialogue.at(-1),
    ask(ready, '打开长鑫的七节框架').dialogue.at(-1),
  ]) {
    assert.match(turn.answer, /投资框架/)
    assert.doesNotMatch(turn.answer, /七节/)
  }
  for (const p of ready.projects) {
    const report = p.docs.find((d) => d.ref === p.id + '-framework')
    assert.doesNotMatch(report.location, /七节/)
  }
})

test('长期调模不占用对投资框架、跟踪和经营情况的追问', () => {
  const s = ask(upload(), '更新腾讯的模型')
  const during = ask(s, '腾讯的框架整理得怎么样了？')
  assert.match(during.dialogue.at(-1).answer, /正在.*框架/)
  assert.doesNotMatch(during.dialogue.at(-1).answer, /估值模型/)
  const done = finish(s, 'framework')
  const later = now + 55000
  const opened = answerPersonal(done, '腾讯的七节投资框架整理好了吗，帮我打开', undefined, later)
  assert.equal(opened.section, 'thesis')
  assert.deepEqual(opened.state.dialogue.at(-1).refs, ['tx-framework'])
  for (const [question, pattern] of [
    ['腾讯的框架整理好了吗？', /框架.*整理好/],
    ['腾讯的跟踪进度如何？', /正在跟踪/],
    ['腾讯最近情况怎么样了？', /收入同比增长/],
    ['腾讯的现金流什么时候能转正？', /现金流/],
    ['更新得怎么样了？', /还在后台/],
    ['还要多久？', /35 秒/],
    ['模型更新到哪了？', /还在后台/],
  ]) {
    const laterState = ask(done, question, later)
    assert.match(laterState.dialogue.at(-1).answer, pattern, question)
    assert.equal(pendingWork(laterState).filter((j) => j.kind === 'model').length, 1)
  }
})
