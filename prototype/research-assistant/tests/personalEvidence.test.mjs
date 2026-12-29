import test from 'node:test'
import assert from 'node:assert/strict'
import {
  startPersonal,
  restorePersonal,
  personalNotices,
  uploadTencent,
  pendingWork,
  finishWork,
} from '../src/personal.ts'
import { answerPersonal } from '../src/personalChat.ts'
import { events, changes, sources } from '../src/personalEvidence.ts'

const ask = (s, q) => answerPersonal(s, q)?.state
const news = (s) => s.dialogue.filter((m) => m.notice === 'news')
const tx = () =>
  uploadTencent(
    startPersonal(),
    { name: '原件.xlsx', ref: 'workbook-demo', type: 'sheet', text: '' },
    Date.now(),
    true,
  )

test('长鑫有按日期穿插的公司新闻和行业动态，只对两条作历史追问，保留两条原预警', () => {
  const s = startPersonal()
  const alerts = news(s)
  assert.equal(s.dialogue.length, 19)
  assert.equal(alerts.length, 8)
  assert.ok(s.dialogue.every((m, i, a) => i === 0 || m.at > a[i - 1].at))
  assert.deepEqual(new Set(alerts.map((m) => events[m.event].kind)), new Set(['行业动态', '公司动态']))
  for (const m of alerts) {
    assert.equal(m.question, '')
    assert.ok(m.read)
    assert.equal(m.owner, 'cx')
    assert.equal(m.title, events[m.event].title)
    assert.match(m.answer, /？$/)
    assert.match(sources[m.event].url, /^https:\/\//)
    assert.ok(m.at >= Date.parse(sources[m.event].date + 'T00:00:00+08:00'))
  }
  const followed = s.dialogue.filter((m) => m.event && m.question)
  assert.deepEqual(
    followed.map((m) => m.event),
    ['zte', 'buyback'],
  )
  assert.ok(followed.every((m) => alerts.some((a) => a.event === m.event && a.at < m.at)))
  assert.deepEqual(
    personalNotices(s)
      .filter((m) => !m.read)
      .map((m) => m.notice),
    ['risk', 'model'],
  )
  assert.equal(personalNotices(s).filter((m) => m.notice === 'risk').length, 2)
  assert.doesNotMatch(JSON.stringify(s), /腾讯|341\.54/)
})
test('旧演示刷新补全新闻，不重复，不改读过的模型、个人提问、腾讯任务或公司排序', () => {
  const current = ask(tx(), '更新腾讯模型')
  const old = current.dialogue.filter((m) => !m.event)
  const receipt = old.find((m) => m.notice === 'model')
  delete receipt.basis
  receipt.read = true
  const custom = {
    id: 'mine',
    scope: '长鑫科技',
    owner: 'cx',
    question: '我自己的问题',
    answer: '原回答',
    at: Date.now(),
  }
  const legacy = { ...current, dialogue: [...old, custom] }
  const restored = restorePersonal(legacy)
  assert.equal(news(restored).length, 8)
  assert.deepEqual(restorePersonal(JSON.parse(JSON.stringify(restored))).dialogue, restored.dialogue)
  assert.equal(restored.dialogue.find((m) => m.id === receipt.id).read, true)
  assert.equal(restored.dialogue.find((m) => m.id === receipt.id).basis, 'cx-20261228')
  assert.deepEqual(restored.dialogue.at(-1), custom)
  assert.deepEqual(restored.projects, legacy.projects)
  assert.strictEqual(restorePersonal({ ...legacy, personal: false }).dialogue, legacy.dialogue)
})
test('任一事件可点选或自然追问，引用对应来源，不产生新预警或调模任务', () => {
  const s = startPersonal()
  for (const [id, event] of Object.entries(events)) {
    const after = ask(s, event.prompt)
    const turn = after.dialogue.at(-1)
    assert.equal(turn.event, id, event.prompt)
    assert.ok(turn.answer.length > 25)
    assert.deepEqual(pendingWork(after), [])
    assert.deepEqual(personalNotices(after), personalNotices(s))
  }
  for (const [q, id, match] of [
    ['长鑫回购之后股本要改吗？', 'buyback', /注销/],
    ['中兴的合作有订单吗？', 'zte', /订单/],
    ['DDR5 现货跌价对估值影响多大？', 'spot', /39\.47/],
  ]) {
    const turn = ask(s, q).dialogue.at(-1)
    assert.equal(turn.event, id, q)
    assert.match(turn.answer, match)
  }
  assert.match(ask(s, '长鑫 HBM 放量怎么看').dialogue.at(-1).answer, /683\.07.*163\.14/)
})
test('消息出处回到原事件，搜索和工作稿命令不被新闻话题抢走', () => {
  const s = startPersonal()
  for (const q of ['在资料库搜索“HBM”', '在资料库搜索长鑫回购', '导出长鑫的 HBM 工作稿']) {
    assert.equal(answerPersonal(s, q), undefined, q)
  }
  for (const [q, event] of [
    ['长鑫关于中兴的消息来源在哪', 'zte'],
    ['美光这条新闻的来源？', 'micron'],
    ['长鑫首次回购的公告原文', 'buyback'],
  ]) {
    const reply = ask(s, q).dialogue.at(-1)
    assert.equal(reply.event, event, q)
    assert.equal(reply.basis, undefined)
  }
  assert.equal(ask(s, '长鑫模型改了 HBM 的依据是什么').dialogue.at(-1).basis, 'cx-20261228')
})

test('明确委托并索要依据时仍受理，只问来源或调模理由时不启动新任务', () => {
  for (const text of [
    '帮我更新腾讯模型，把这次更新的依据发给我',
    '请按最新财报调模，并附上改动的依据',
    '请依据最新财报和公告更新腾讯模型',
    '请参考近期财报和公告更新腾讯的模型，附上来源',
    '更新腾讯模型并附上依据',
    '把腾讯估值模型更新一下，并说明参考了哪些财报和公告',
  ]) {
    const sent = ask(tx(), text)
    assert.equal(pendingWork(sent).filter((j) => j.kind === 'model').length, 1, text)
    assert.match(sent.dialogue.at(-1).answer, /后台更新/, text)
  }
  for (const text of [
    '说说腾讯调模理由',
    '腾讯调模参考了哪些公告',
    '更新腾讯模型的依据是什么',
    '这次腾讯调模参考了啥',
    '腾讯更新模型用了什么数据',
    '这次腾讯调模用了哪些材料',
    '腾讯调模，参考了哪些财报？',
  ]) {
    const s = ask(tx(), text)
    assert.ok(s, text)
    assert.ok(!pendingWork(s).some((j) => j.kind === 'model'), text)
    assert.match(s.dialogue.at(-1).answer, /业绩|股本月报/, text)
  }
})

test('两家交付都有绑定到版本的来源、调整和假设，调模前不透出复核结果', () => {
  let s = tx()
  assert.equal(ask(s, '腾讯这次更新模型会参考哪些公告？').dialogue.at(-1).basis, undefined)
  assert.equal(pendingWork(ask(s, '腾讯调模用了哪些财报和公告')).length, 1)
  s = ask(s, '按最新财报和公告更新腾讯的估值模型，完成了通知我。')
  for (const job of pendingWork(s)) s = finishWork(s, job, job.due, true)
  for (const [id, company, positions] of [
    ['cx', '长鑫', ['PL!Y26', 'PL!BB56', 'PL!BB33', 'Assumption!AI13']],
    ['tx', '腾讯', ['CFS!EB104', 'BS!EC223', 'SOTP!H135', 'IS!AF1142']],
  ]) {
    const receipt = s.dialogue.find((m) => m.notice === 'model' && m.owner === id)
    assert.equal(receipt.basis, id + '-20261228')
    const rows = changes[receipt.basis]
    assert.ok(rows.some((row) => row.kind === '披露'))
    assert.ok(rows.some((row) => row.kind === '假设'))
    for (const at of positions)
      assert.ok(
        rows.some((row) => row.at === at),
        at,
      )
    for (const row of rows) {
      assert.ok(row.from.length)
      for (const key of row.from) {
        const source = sources[key]
        assert.ok(source.url || source.ref)
        if (source.ref) assert.ok(s.projects.find((p) => p.id === id).docs.some((d) => d.ref === source.ref))
      }
    }
    for (const q of [
      company + '这次调模用了哪些依据？',
      company + '这次更新参考了哪些财报和公告？',
      company + '的模型为什么这样改？',
    ]) {
      const answer = ask(s, q).dialogue.at(-1)
      assert.equal(answer.basis, receipt.basis, q)
      assert.equal(answer.owner, id)
    }
  }
  assert.deepEqual(
    personalNotices(s)
      .filter((n) => n.owner === 'tx')
      .map((n) => n.notice),
    ['model', 'framework'],
  )
})
