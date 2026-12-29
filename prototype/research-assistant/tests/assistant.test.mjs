import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initialState } from '../src/examples.ts'
import { prepare, respond, catalog, withFinding, activeFinding, begin, example } from '../src/organize.ts'
import { identify, detectTopic } from '../src/intent.ts'
import { finalize, revise, update, memoText, undo } from '../src/core.ts'
const doc = (name, text) => ({
  name,
  filename: name,
  text,
  local: true,
  type: 'local',
  location: '文本摘录',
  takeaway: '请核对原件',
})
const home = () => prepare(initialState())
const send = (s, question = '', files = [], opts = {}) => respond(s, { question, files, ...opts })
const focus = (s) => s.projects.find((p) => p.id === s.entries.at(-1).owner)
const a = doc('星野科技三季报.txt', '第三季度毛利率从 28% 降到 25%。市场份额从 10% 增至 12%。')
const b = doc('远舟精密财报.txt', '毛利率从 22% 增至 24%。市场份额从 12% 降至 11%。')
test('first visit opens the assistant without changing historical work or duplicating demo evidence', () => {
  const old = initialState()
  const s = prepare(old)
  assert.equal(begin(s, '').view, 'assistant')
  assert.equal(begin(s, '#project/cheng/draft').view, 'project')
  assert.equal(begin(s, '#today').view, 'today')
  assert.deepEqual(s.projects.find((p) => p.id === 'cheng').draft, old.projects[0].draft)
  assert.equal(activeFinding(s).topic, 'margin')
  assert.equal(activeFinding(s).files.length, 2)
  assert.deepEqual(prepare(JSON.parse(JSON.stringify(s))).entries, JSON.parse(JSON.stringify(s.entries)))
})
test('no words needed, files identify two companies and allow a change of angle', () => {
  const s = send(home(), '', [a, b])
  const f = activeFinding(s)
  assert.deepEqual(f.subjects, ['星野科技', '远舟精密'])
  assert.equal(f.topic, 'margin')
  assert.match(f.answer, /25%/)
  const t = send(s, '其实我更想知道他们谁在抢市场份额')
  const g = activeFinding(t)
  assert.equal(g.topic, 'share')
  assert.equal(g.owner, f.owner)
  assert.deepEqual(g.used.sort(), f.used.sort())
  assert.match(g.answer, /星野科技/)
  assert.match(g.answer, /12%/)
  assert.match(g.answer, /11%/)
  assert.equal(activeFinding(s).topic, 'margin')
  assert.deepEqual(focus(s).draft, focus(t).draft)
})
test('chat alone can start with an unfamiliar company, without fabricated numbers or a setup step', () => {
  const s = send(home(), '帮我调研一下明川科技的回款风险')
  const f = activeFinding(s)
  assert.deepEqual(f.subjects, ['明川科技'])
  assert.equal(f.topic, 'cash')
  assert.equal(f.used.length, 0)
  assert.match(f.gap, /回款|账期|现金/)
  assert.doesNotMatch(f.answer, /\d+%/)
  const t = send(s, '', [doc('明川科技年报.txt', '经营现金流为 3 亿元，账期延长到 90 天。')])
  assert.equal(focus(s).id, focus(t).id)
  assert.match(activeFinding(t).answer, /90 天|3 亿元/)
  assert.equal(activeFinding(t).topic, 'cash')
})
test('a later file reconnects after a different subject and a reload', () => {
  let s = send(home(), '', [a, b])
  s = send(s, '换个角度，看谁在抢份额')
  const pair = focus(s)
  s = send(s, '帮我研究一下璟山能源的盈利能力')
  const t = send(JSON.parse(JSON.stringify(s)), '', [
    doc('渠道走访.txt', '星野科技市场份额由 12% 升至 13%。远舟精密市场份额从 11% 降至 10%。'),
  ])
  assert.equal(activeFinding(t).owner, pair.id)
  assert.equal(activeFinding(t).topic, 'share')
  assert.match(activeFinding(t).answer, /13%/)
  assert.match(activeFinding(t).previous, /12%/)
  assert.doesNotMatch(activeFinding(t).answer, /璟山/)
})
test('save-only does not create research and can be used later', () => {
  const s = home(),
    t = send(s, '先收好，暂时不用分析', [a])
  assert.equal(activeFinding(t).kind, 'saved')
  assert.equal(s.projects.length, t.projects.length)
  assert.equal(catalog(t).length, catalog(s).length + 1)
  assert.match(activeFinding(send(t, '再看看星野科技毛利率')).answer, /25%/)
  const u = send(t, '只保存', [a])
  assert.equal(catalog(u).length, catalog(t).length)
})
test('unknown files prompt a single clarification and retain the file across a reload', () => {
  const s = send(home(), '', [doc('访谈纪要.txt', '回款周期延长到 120 天。')])
  assert.equal(activeFinding(s).kind, 'clarify')
  assert.equal(activeFinding(s).owner, undefined)
  const t = send(JSON.parse(JSON.stringify(s)), '是凌云科技的，看看回款')
  assert.deepEqual(activeFinding(t).subjects, ['凌云科技'])
  assert.match(activeFinding(t).answer, /120 天/)
})
test('supplementary information only touches selected work and must be adopted before changing public work', () => {
  let s = home()
  const original = finalize(
    revise(
      { ...s.projects.find((p) => p.id === 'cheng'), notes: ['不要导出这个备注'] },
      { title: '我改过的标题' },
    ),
  )
  s = update(s, original)
  const t = send(s, '', [doc('澄岳科技调研.txt', '毛利率恢复至 30%，现金流仍承压。')])
  const p = focus(t),
    f = activeFinding(t)
  assert.equal(p.id, original.id)
  assert.deepEqual(p.draft, original.draft)
  assert.deepEqual(p.releases, original.releases)
  assert.match(f.answer, /30%/)
  const next = withFinding(p, f)
  assert.equal(next.draft.title, '我改过的标题')
  assert.match(memoText(next), /30%/)
  assert.doesNotMatch(memoText(next), /不要导出这个备注/)
  assert.deepEqual(undo(next).draft, original.draft)
  assert.equal(withFinding(next, f), next)
  assert.deepEqual(next.releases, p.releases)
})
test('explicit file subject wins over current studio and can reuse sources from a comparison', () => {
  const s = send(home(), '', [a, b], { context: 'cheng' })
  assert.ok(!activeFinding(s).subjects.includes('澄岳科技'))
  const t = send(s, '只看星野科技的市场份额')
  assert.deepEqual(activeFinding(t).subjects, ['星野科技'])
  assert.match(activeFinding(t).answer, /12%/)
  assert.doesNotMatch(activeFinding(t).answer, /远舟/)
  assert.equal(catalog(t).length, catalog(s).length)
})
test('demo follow-up uses new channel evidence, compares with prior, and keeps the original commentary', () => {
  const s = send(home(), '谁在抢市场份额？')
  const t = send(s, '', example('channel'))
  assert.equal(activeFinding(t).topic, 'share')
  assert.equal(activeFinding(s).owner, activeFinding(t).owner)
  assert.match(activeFinding(t).answer, /渠道|样本/)
  assert.match(activeFinding(t).previous, /份额/)
  assert.equal(t.entries[0].topic, 'margin')
})
test('recognizes common forms without treating instructions or generic file names as companies', () => {
  for (const [input, names] of [
    ['帮我看看澄岳科技和南辰精密谁的毛利率更好', ['澄岳科技', '南辰精密']],
    ['宁德时代和比亚迪的市占率', ['宁德时代', '比亚迪']],
    ['华远智能股份有限公司2025年年度报告.pdf', ['华远智能']],
    ['帮我研究一下明川，重点看经营现金流', ['明川']],
    ['请调研 ACME 的盈利能力', ['ACME']],
    ['看看两家公司谁更赚钱', []],
    ['我更想研究市场份额', []],
    ['帮我分析一下这些材料', []],
    ['整理一下这些资料', []],
    ['两份公司的材料', []],
  ])
    assert.deepEqual(identify(input), names, input)
  assert.equal(detectTopic('不要看利润了，我要看市场份额'), 'share')
})
test('structured files retain row labels, values, and cell coordinates for multiple metrics', () => {
  const sales = doc(
    '佳明电子.csv',
    '公司,2025营业收入,2026营业收入,账期\n佳明电子,30亿,35亿,62天\n星野科技,56亿,59亿,99天',
  )
  const entry = activeFinding(send(home(), '看看佳明电子的收入和账期', [sales]))
  assert.match(entry.answer, /30亿/)
  assert.match(entry.answer, /35亿/)
  assert.match(entry.answer, /62天/)
  assert.doesNotMatch(entry.answer, /99天/)
  const sheet = doc(
    '佳明电子.xlsx',
    'A1 年份 · B1 营业收入 · C1 毛利率\nA2 2025 · B2 100 万 · C2 31%\nA3 2026 · B3 135 万 · C3 29%',
  )
  assert.match(activeFinding(send(home(), '佳明电子的营收变化', [sheet])).answer, /135 万/)
})
test('unknown subjects and pairs are supported even when only one is in saved context', () => {
  for (const [text, names] of [
    ['五粮液和贵州茅台的毛利率', ['五粮液', '贵州茅台']],
    ['想看看金山办公和用友网络的市占率', ['金山办公', '用友网络']],
    ['帮我看看特锐德的充电桩业务', ['特锐德']],
    ['我想了解飞书的增长', ['飞书']],
    ['这份是海蓝科技的', ['海蓝科技']],
    ['其实我想看安踏和李宁', ['安踏', '李宁']],
    ['帮我研究一下国内AI算力行业的市场格局', ['国内AI算力行业']],
    ['看看A公司和B公司谁的净利率高', ['A公司', 'B公司']],
    ['我想研究一下新能源汽车', ['新能源汽车']],
    ['这份纪要和之前的判断有冲突吗', []],
    ['他们谁的份额在涨', []],
    ['继续上次的判断', []],
    ['哪个更赚钱', []],
    ['这份资料是什么意思', []],
  ])
    assert.deepEqual(identify(text), names, text)
})
test('comparing two firms mentioned in a single sentence does not assign the first value to the second', () => {
  const file = doc('两家公司的市场份额.txt', '星野科技市场份额从 12% 升至 13%，远舟精密市场份额从 13% 降至 11%。')
  const f = activeFinding(send(home(), '', [file]))
  assert.deepEqual(f.subjects, ['星野科技', '远舟精密'])
  assert.deepEqual(
    f.rows.map((r) => r.value),
    [13, 11],
  )
})
test('explicitly returning to an earlier question reuses its topic and materials after a pivot', () => {
  const s = home()
  const earlier = activeFinding(s)
  const t = send(s, '改看市场份额')
  const u = send(t, '接着刚才说的', [], { previousId: earlier.id })
  assert.equal(activeFinding(u).topic, 'margin')
  assert.deepEqual(activeFinding(u).used, earlier.used)
})
test('a fresh machine-generated working manuscript follows the adopted question with reversible edits', () => {
  const s = send(home(), '其实我关心谁在抢市场份额')
  const p = focus(s),
    f = activeFinding(s)
  const accepted = withFinding(p, f)
  assert.match(accepted.draft.title, /市场份额/)
  assert.match(accepted.draft.questions, /份额/)
  assert.deepEqual(undo(accepted).draft, p.draft)
})
test('a single company from a prior comparison can be revisited without restarting it', () => {
  const first = send(home(), '', [a, b])
  const changed = send(first, '重点看市场份额')
  const next = send(changed, '', [doc('星野科技月度报告.txt', '星野科技市场份额从 12% 升至 13%。')])
  const f = activeFinding(next)
  assert.deepEqual(f.subjects, ['星野科技', '远舟精密'])
  assert.match(f.previous, /12%/)
  assert.match(f.answer, /13%/)
  assert.match(f.answer, /11%/)
})
test('question about selected source does not silently reach into earlier documents', () => {
  const s = send(home(), '', [a])
  const selected = doc('星野科技走访.txt', '渠道账期为 80 天。')
  const t = send(s, '看看毛利率', [selected], { selectedOnly: true })
  assert.equal(activeFinding(t).used.length, 0)
  assert.doesNotMatch(activeFinding(t).answer, /25%/)
  assert.match(activeFinding(t).why, /选中/)
  assert.match(activeFinding(send(t, '结合之前的材料看看毛利率')).answer, /25%/)
})
test('a short clarification and an unlabelled document both continue the expected conversation', () => {
  const file = doc('电话会.txt', '应收账款周转天数延长至 73 天。')
  const s = send(home(), '', [file])
  const t = send(s, '晴川')
  assert.deepEqual(activeFinding(t).subjects, ['晴川'])
  assert.match(activeFinding(t).answer, /73 天/)
  const u = send(home(), '我想看新桐科技的账期')
  const v = send(u, '', [file])
  assert.equal(activeFinding(v).owner, activeFinding(u).owner)
  assert.match(activeFinding(v).answer, /73 天/)
})
test('a statement may come from the conversation itself, but hypotheses and questions are not evidence', () => {
  const q = '江心科技毛利率从 35% 降至 28%，我想知道为什么。'
  const s = send(home(), q)
  const f = activeFinding(s)
  assert.deepEqual(f.subjects, ['江心科技'])
  assert.equal(f.topic, 'margin')
  assert.match(f.answer, /28%/)
  assert.match(f.answer, /你提到|你说|对话/)
  assert.match(f.gap, /成本/)
  assert.ok(catalog(s).some((d) => d.text === q && d.location.includes('对话')))
  for (const q of ['江心科技毛利率是 35% 吗？', '如果江心科技毛利率降至 28% 呢', '预计江心科技毛利率会是 28%。']) {
    assert.equal(activeFinding(send(home(), q)).used.length, 0)
  }
})
test('an uploaded document with no company is not ascribed to the first firm in a mixed batch', () => {
  const file = doc('电话会.txt', '应收账款周转天数为 99 天。')
  const s = send(home(), '', [a, file])
  const t = send(s, '看看星野科技的应收')
  assert.doesNotMatch(activeFinding(t).answer, /99 天/)
  assert.ok(s.loose?.some((d) => d.name === file.name))
  assert.match(activeFinding(s).why, /待确认|没能识别|未能识别/)
})
test('greeting and navigation phrases never create fictional companies', () => {
  const h = home()
  const s = send(h, '你能做什么？')
  assert.equal(activeFinding(s).kind, 'answer')
  assert.match(activeFinding(s).answer, /上传|拖入/)
  assert.equal(s.projects.length, h.projects.length)
  for (const text of [
    '改成看看渠道库存吧',
    '我想研究一下这个行业',
    '这公司最近怎么样',
    '看看上面的材料',
    '这是我的笔记',
    '我只想知道哪家更值得投',
  ])
    assert.deepEqual(identify(text), [], text)
})
test('clear start holds on to question-first intent when the files arrive without further input', () => {
  const empty = prepare({ ...home(), entries: [] })
  assert.equal(activeFinding(empty), undefined)
  const t = send(empty, '谁在抢市场份额？')
  assert.equal(activeFinding(t).kind, 'clarify')
  const s = send(t, '', [a, b])
  assert.equal(activeFinding(s).topic, 'share')
  assert.match(activeFinding(s).answer, /12%/)
})
test('selected unnamed file can receive a short company name without losing the rest of the batch', () => {
  const file = doc('电话会.txt', '应收账款周转天数为 99 天。')
  const mixed = send(home(), '', [a, file])
  const s = send(mixed, '云川', mixed.loose, { selectedOnly: true })
  assert.deepEqual(activeFinding(s).subjects, ['云川'])
  assert.match(activeFinding(s).answer, /99 天/)
  assert.equal(s.loose.length, 0)
  assert.match(activeFinding(send(s, '看看星野科技毛利率')).answer, /25%/)
})
test('market share tracking uses a percentage and never a currency unit', async () => {
  const { watchFromText } = await import('../src/routing.ts')
  assert.equal(watchFromText(focus(home()), '市场份额').unit, '%')
  assert.equal(watchFromText(focus(home()), '营业收入').unit, '亿元')
})
test('tables without a row for the named firm cannot fall back to headers or other companies', () => {
  const f = activeFinding(
    send(home(), '', [doc('明川科技.csv', '公司,2026营业收入,应收天数\n其它公司,50亿,102天')]),
  )
  assert.equal(f.used.length, 0)
  assert.doesNotMatch(f.answer, /50亿|102天/)
})
test('two explicit research questions can draw on shared reports without treating the second as a company', () => {
  const s = send(home(), '帮我比较一下毛利率和市场份额')
  const f = activeFinding(s)
  assert.deepEqual(f.subjects, ['澄岳科技', '南辰精密'])
  assert.match(f.answer, /29%/)
  assert.match(f.answer, /14.4%/)
  assert.equal(f.used.length, 2)
  assert.equal(f.rows.length, 4)
  const t = activeFinding(send(s, '先不看毛利率了，改看市场份额'))
  assert.match(t.answer, /14.4%/)
  assert.doesNotMatch(t.answer, /29%/)
})
test('a follow-up can refer to a firm by its position in the last comparison', () => {
  const s = send(home(), '', [a, b])
  const f = activeFinding(send(s, '只看第二家的盈利能力'))
  assert.deepEqual(f.subjects, ['远舟精密'])
  assert.match(f.answer, /24%/)
  assert.doesNotMatch(f.answer, /星野/)
  assert.deepEqual(activeFinding(send(s, '那前者的市占率呢')).subjects, ['星野科技'])
})
test('question-first turns prepare a concrete research outline even before evidence is available', () => {
  const f = activeFinding(send(home(), '帮我调研一下明川科技的回款风险'))
  assert.match(f.answer, /赊销|逾期|账龄|周转天数/)
  assert.equal(f.used.length, 0)
  assert.equal(f.rows.length, 0)
})
test('differing measurement scopes are not merged into a single change ranking', () => {
  const first = doc('星野科技.txt', '国内市场份额由 14% 升至 16%。')
  const second = doc('远舟精密.txt', '渠道样本里的市场份额从 18% 降至 15%。')
  const f = activeFinding(send(home(), '', [first, second]))
  assert.match(f.answer, /口径不同/)
  assert.doesNotMatch(f.answer, /从渠道样本看/)
})
test('a report identifies its issuer separately from peers quoted in the text', () => {
  for (const [body, value] of [
    ['远舟精密毛利率为 39%。星野科技本期毛利率为 18%。', 18],
    ['远舟精密毛利率为 39%，星野科技本期毛利率为 17%。', 17],
    ['上年毛利率为 39%。星野科技本期毛利率为 16%。', 16],
    ['远舟精密毛利率为 39%。', undefined],
  ]) {
    const f = activeFinding(send(home(), '', [doc('星野科技年报.txt', body)]))
    assert.deepEqual(f.subjects, ['星野科技'])
    assert.doesNotMatch(f.answer, /39%/)
    assert.equal(f.rows[0]?.value, value)
  }
})
test('an unlabelled saved file stays unassigned when asked to analyze it later', () => {
  const unknown = doc('电话会.txt', '账期为 88 天。')
  for (const before of [home(), send(home(), '', [a])]) {
    const saved = send(before, '先保存', [unknown])
    assert.equal(activeFinding(saved).kind, 'saved')
    const f = activeFinding(saved)
    const s = send(saved, '用刚才的资料分析一下', [], { previousId: f.id })
    assert.equal(activeFinding(s).kind, 'clarify')
    assert.deepEqual(activeFinding(s).subjects, [])
    assert.deepEqual(activeFinding(s).files, f.files)
    assert.deepEqual(s.projects, before.projects)
    const linked = activeFinding(send(s, '这是海云科技的'))
    assert.deepEqual(linked.subjects, ['海云科技'])
    assert.match(linked.answer, /88 天/)
  }
})
test('supplementing an earlier unanswered question is pinned to its own subject', () => {
  const first = send(home(), '明川科技的回款风险如何？')
  const second = send(first, '远舟精密的回款风险如何？')
  const t = send(second, '', [doc('访谈.txt', '客户账期超过 45 天。')], { previousId: activeFinding(first).id })
  assert.equal(activeFinding(t).owner, activeFinding(first).owner)
  assert.match(activeFinding(t).answer, /45 天/)
  assert.deepEqual(t.projects.find((p) => p.id === focus(second).id).docs, [])
})
test('table issuer matching permits corporate suffixes but not substring collisions', () => {
  const f = activeFinding(send(home(), '', [doc('明川科技.csv', '公司,市场份额\n新明川科技,28%\n星野科技,35%')]))
  assert.equal(f.used.length, 0)
  const g = activeFinding(
    send(home(), '', [doc('明川科技.csv', '公司,市场份额\n新明川科技,28%\n 明川科技股份有限公司 ,32%')]),
  )
  assert.match(g.answer, /32%/)
  assert.doesNotMatch(g.answer, /28%/)
})
test('position references keep the comparison and question even across single-firm follow-ups', () => {
  const s = send(home(), '帮我看看市场份额')
  const t = send(s, '那后者的呢？')
  assert.deepEqual(activeFinding(t).subjects, ['南辰精密'])
  assert.equal(activeFinding(t).topic, 'share')
  assert.match(activeFinding(t).answer, /15.3%/)
  const u = send(t, '那前者的呢？')
  assert.deepEqual(activeFinding(u).subjects, ['澄岳科技'])
  assert.equal(activeFinding(u).topic, 'share')
  assert.match(activeFinding(u).answer, /14.4%/)
  const waiting = send(home(), '帮我看看星野科技的毛利率和市场份额')
  const result = activeFinding(send(waiting, '', [a]))
  assert.match(result.answer, /25%/)
  assert.match(result.answer, /12%/)
})
test('explicit corrections remove excluded companies from both recognition and the next answer', () => {
  const before = send(home(), '', [a, b])
  for (const q of [
    '不要看星野科技，只看远舟精密',
    '我说的是远舟精密，不是星野科技',
    '不是星野科技，而是远舟精密',
  ]) {
    assert.deepEqual(identify(q, ['星野科技', '远舟精密']), ['远舟精密'], q)
    assert.deepEqual(activeFinding(send(before, q)).subjects, ['远舟精密'])
  }
})
test('percentage change verbs keep the current level and never mistake an unsupported starting point for it', () => {
  for (const [change, value] of [
    ['涨至 12%', 12],
    ['下跌到 8%', 8],
    ['波动到约 11%', undefined],
  ]) {
    const f = activeFinding(send(home(), '', [doc('星野科技.txt', '市场份额从 10% ' + change + '。')]))
    assert.equal(f.rows[0].value, value)
    assert.doesNotMatch(f.answer, /份额为 10%/)
  }
})
test('a second source can be cited without duplicating the same conclusion or altering an earlier release', () => {
  const first = send(home(), '', [a])
  const original = finalize(focus(first))
  const s = send(update(first, original), '', [doc('星野科技公告.txt', a.text)])
  const f = activeFinding(s)
  const p = focus(s)
  assert.equal(p.draft.body, f.answer)
  const next = withFinding(p, f)
  assert.deepEqual(next.draft.sources, [0, 1])
  assert.equal(next.draft.body, p.draft.body)
  assert.deepEqual(next.releases, p.releases)
  assert.deepEqual(undo(next).draft, p.draft)
  assert.equal(withFinding(next, f), next)
})
test('targeted cash collection questions choose the matching passage inside the right document', () => {
  const s = send(home(), '', [
    doc('晟庭医疗调研纪要.docx', '晟庭医疗的经营现金流为 8.2 亿元。经销商回款周期从 69 天延长到 82 天。'),
  ])
  const f = activeFinding(send(s, '晟庭医疗的回款周期到底有多长？'))
  assert.match(f.answer, /82 天/)
  assert.doesNotMatch(f.answer, /8.2 亿元/)
  assert.match(activeFinding(send(s, '经营现金流是多少')).answer, /8.2 亿元/)
})
test('multi-select retains two complementary terms and two sources for a single issuer', () => {
  const contract = doc('晟庭医疗合同.txt', '晟庭医疗的合同账期从 60 天延长到 75 天。')
  const actual = doc(
    '晟庭医疗调研纪要.docx',
    '晟庭医疗的经营现金流为 8.2 亿元。经销商回款周期从 69 天延长到 82 天。',
  )
  const f = activeFinding(
    send(home(), '请对照两份材料，看看合同账期和实际回款周期', [contract, actual], { selectedOnly: true }),
  )
  assert.deepEqual(f.subjects, ['晟庭医疗'])
  assert.equal(f.used.length, 2)
  assert.match(f.answer, /75 天/)
  assert.match(f.answer, /82 天/)
  assert.doesNotMatch(f.answer, /8.2 亿元/)
  const multiple = activeFinding(send(home(), '', [contract, actual]))
  assert.equal(multiple.used.length, 2)
  for (const q of [
    '实际回款周期和合同账期的差别',
    '分别拆解营业收入和应收账款',
    '重新分析客户的现金流情况',
    '看一下综合毛利率',
  ])
    assert.deepEqual(identify(q), [], q)
})
test('a mixed set of filings from a single firm keeps each distinct lens when no question is supplied', () => {
  const s = send(home(), '', [a, doc('星野科技访谈.txt', '合同账期为 90 天。')])
  const f = activeFinding(s)
  assert.deepEqual(f.subjects, ['星野科技'])
  assert.equal(f.used.length, 2)
  assert.match(f.answer, /90 天/)
  assert.match(f.answer, /25%/)
})
test('repeated measures of the same company are not ranked against itself', () => {
  const s = send(home(), '', [a, doc('星野科技中报.txt', '毛利率由 30% 下降至 29%。')])
  const f = activeFinding(s)
  assert.match(f.answer, /29%/)
  assert.match(f.answer, /25%/)
  assert.equal(f.used.length, 2)
  assert.doesNotMatch(f.answer, /更稳/)
})
