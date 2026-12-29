import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initialState } from '../src/examples.ts'
import { prepare, activeFinding, respond, pair, example } from '../src/organize.ts'
import { inboxRows, routeHash } from '../src/workspace.ts'
import { previewWatch, adoptUpdate } from '../src/core.ts'
import { companies, conversations, deskRoute, reviewEvent, setResolved } from '../src/board.ts'

const demo = () => prepare(initialState())
test('landing on the overview preserves old deep links and round-trips the company and discussion tabs', () => {
  const s = demo()
  assert.equal(deskRoute(s, '').view, 'dashboard')
  assert.equal(deskRoute(s, '#today').view, 'today')
  assert.equal(deskRoute(s, '#project/cheng/draft').id, 'cheng')
  for (const hash of [
    '#assistant/new',
    '#companies',
    '#chats',
    '#assistant/' + activeFinding(s).id,
    '#company/' + encodeURIComponent('南辰精密') + '/history',
  ]) {
    assert.equal(routeHash(deskRoute(s, hash)), hash)
  }
  assert.equal(deskRoute(s, '#company/%E0%A4%A').view, 'companies')
  assert.equal(deskRoute(s, '#company/unknown').view, 'companies')
  assert.equal(deskRoute(s, '#assistant/nonexistent').thread, 'new')
})

test('a comparison belongs to both companies but does not copy the other company’s evidence or private notes', () => {
  const s = demo()
  const p = s.projects.find((p) => p.id === 'cheng')
  p.notes.push('我的隐私笔记')
  const names = companies(s)
  assert.equal(new Set(names.map((c) => c.name)).size, 4)
  const [a, b] = pair.map((n) => names.find((c) => c.name === n))
  assert.equal(a.studies[0], b.studies[0])
  assert.equal(a.studies[0], activeFinding(s))
  assert.ok(a.docs.some((d) => d.ref === 'example-cheng'))
  assert.ok(!b.docs.some((d) => d.ref === 'example-cheng'))
  assert.deepEqual(
    b.docs.map((d) => d.ref),
    ['example-nanchen'],
  )
  assert.doesNotMatch(JSON.stringify([a.summary, b.summary]), /隐私笔记/)
  assert.equal(s.projects.length, 4)
})

test('a new question on the dashboard never borrows the previous comparison implicitly', () => {
  const s = respond(demo(), { question: '回款呢？', freshThread: true })
  assert.equal(activeFinding(s).kind, 'clarify')
  const t = respond(s, { question: '晟庭医疗', previousId: activeFinding(s).id })
  assert.deepEqual(activeFinding(t).subjects, ['晟庭医疗'])
  assert.equal(activeFinding(t).topic, 'cash')
  assert.equal(conversations(t).length, 2)
  assert.equal(conversations(t)[0].items.length, 2)
})

test('switching focus inside one discussion keeps a shared history, isolates new threads and restores a comparison', () => {
  const s = demo()
  const q = respond(s, { question: '只看南辰精密的回款', previousId: activeFinding(s).id })
  const t = respond(q, { question: '对比两家的回款情况', previousId: activeFinding(q).id })
  assert.deepEqual(activeFinding(q).subjects, [pair[1]])
  assert.deepEqual(activeFinding(t).subjects, pair)
  assert.equal(conversations(t)[0].items.length, 3)
  const v = respond(t, { question: '南辰精密的市场份额', freshThread: true })
  assert.equal(conversations(v).length, 2)
  assert.equal(conversations(v)[0].items.length, 1)
  assert.equal(companies(v)[0].name, '南辰精密')
})

test('company follow-ups use the chosen company, and an explicit correction wins', () => {
  const s = respond(demo(), { question: '毛利率是多少？', freshThread: true, company: '南辰精密' })
  assert.deepEqual(activeFinding(s).subjects, ['南辰精密'])
  const t = respond(s, { question: '看看砺川软件的续费', freshThread: true, company: '南辰精密' })
  assert.deepEqual(activeFinding(t).subjects, ['砺川软件'])
  const v = respond(t, {
    question: '对比南辰精密和澄岳科技的毛利率',
    excluded: ['南辰精密'],
    freshThread: true,
  })
  assert.deepEqual(activeFinding(v).subjects, ['澄岳科技'])
  assert.ok(!activeFinding(v).used.includes('example-nanchen'))
  const none = respond(t, { question: '澄岳科技的毛利率', excluded: ['澄岳科技'], freshThread: true })
  assert.equal(activeFinding(none).kind, 'clarify')
})

test('a file-only start is indexed once per company and can be picked up again after reloading', () => {
  const s = respond(demo(), { question: '', files: example('channel'), freshThread: true })
  const t = prepare(JSON.parse(JSON.stringify(s)))
  for (const n of pair) {
    const company = companies(t).find((c) => c.name === n)
    assert.equal(company.docs.filter((d) => d.ref === 'example-channel').length, 1)
    assert.equal(company.studies[0].id, activeFinding(s).id)
  }
  const v = respond(t, {
    question: '',
    files: [
      {
        name: '安沐科技三季报.txt',
        type: 'local',
        text: '安沐科技的毛利率为32%。',
        local: true,
        location: '第1段',
        takeaway: '',
      },
    ],
    freshThread: true,
  })
  assert.equal(companies(v)[0].name, '安沐科技')
  assert.match(companies(v)[0].summary, /32%/)
})

test('reading an alert is idempotent, resolution is explicit, reversible, and specific to an event', () => {
  const s = demo()
  const sample = s.projects.find((p) => p.id === 'qihai')
  const w = sample.watches[0],
    at = w.events[0].at
  let p = previewWatch(sample, w.id, 5, at + 1000)
  p = reviewEvent(p, w.id, at)
  assert.equal(p.turns.length, sample.turns.length + 1)
  assert.equal(reviewEvent(p, w.id, at).turns.length, p.turns.length)
  const signals = (project) => inboxRows({ ...s, projects: [project] }).filter((i) => i.kind === 'signal')
  assert.equal(signals(p).length, 2)
  const completed = setResolved(p, w.id, at, true)
  assert.deepEqual(
    signals(completed).map((r) => r.event.at),
    [at + 1000],
  )
  assert.equal(signals(setResolved(completed, w.id, at, false)).length, 2)
  assert.equal(signals(adoptUpdate(p, w.id, at)).length, 1)
  assert.equal(p.draft, sample.draft)
})
