import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from '../src/readFiles.ts'
import { registerHooks } from 'node:module'
import { extract, readPacket, summarize } from '../src/season/pool/extract.ts'
import { assess, stage, warnings, message, classify } from '../src/season/pool/report.ts'
import { rehearse } from './fixtures/filings.ts'

const company = { name: '本地甲', code: 'TEST', period: '2026Q3', demo: false }
const packet = (kind, text) => extract(kind, kind + '.txt', [{ number: 1, text }])
const baseline = packet('底稿说明', '营业收入 10 亿元，毛利率 40%')
const filing = packet('交易所公告', '营业收入 90,000 万元，毛利率为 36％')
const report = (...packets) => assess({ ...company, id: 'v1', packets })

test('only disclosures trigger a local model; no assumed values leak into the facts', () => {
  assert.equal(report(baseline).triggered, false)
  assert.equal(report(filing).gap, undefined)
  const row = report(baseline, filing)
  assert.equal(row.triggered, true)
  assert.equal(row.gap, -10)
  assert.deepEqual(
    row.notice.facts.map((f) => [f.label, f.value, f.unit]),
    [
      ['营业收入', 9, '亿元'],
      ['毛利率', 0.36, '%'],
    ],
  )
  assert.equal(row.notice.demo, false)
  assert.equal(
    row.notice.sources.some((s) => s.kind === 'assumption'),
    true,
  )
  assert.equal(report(packet('财务报告', '某公司公告')).notice.facts.length, 0)
  assert.deepEqual([-2.1, -2, 0, 2, 2.1, undefined].map(classify), [
    'Miss',
    'In-Line',
    'In-Line',
    'In-Line',
    'Beat',
    '待比较',
  ])
})
test('timestamped evidence survives; unsupported units, forecasts and instructions are never actuals', () => {
  const interview = packet('访谈转写', '[08:12] 二期产能利用率 91%。\n[10:01] 良率为95%')
  assert.match(interview.fields[0].source.location, /08:12/)
  assert.match(interview.fields[1].source.location, /10:01/)
  assert.throws(() => packet('访谈转写', '毛利率 36%'), /时间戳/)
  assert.throws(() => packet('交易所公告', '   '), /文字/)
  const row = report(
    packet('财务报告', '预计营业收入为 10 亿元。毛利率 160%。归母净利润 5 亿美元。经营现金流 12。'),
    packet('行业研报', '毛利率 35%'),
  )
  assert.equal(row.notice.facts.length, 0)
})
test('cross checks need independent sources; conflicts retain both values and suppress the metric', () => {
  const checked = report(filing, packet('财务报告', '营业收入 9亿元，毛利率 36%'))
  assert.deepEqual(checked.checked, ['营业收入', '毛利率'])
  const conflict = report(filing, packet('财务报告', '毛利率36.8%'))
  assert.deepEqual(conflict.conflicts, ['毛利率'])
  assert.equal(
    conflict.notice.facts.some((f) => f.label === '毛利率'),
    false,
  )
  assert.ok(conflict.notice.sources.some((s) => s.excerpt.includes('36.8%')))
  assert.equal(warnings([], [conflict], 1).length, 0)
})
test('stage local packets by company and period, dedupe exact imports and keep batch IDs immutable', () => {
  const first = stage([], company, [baseline])
  const again = stage(first, company, [baseline])
  assert.equal(again[0].id, first[0].id)
  const next = stage(again, company, [filing])
  assert.notEqual(first[0].id, next[0].id)
  assert.equal(next[0].packets.length, 2)
  const last = stage(next, { ...company, period: '2026Q4' }, [filing])
  assert.equal(last.length, 2)
  assert.equal(last[0].gap, undefined)
})
test('alerts freeze their evidence and acknowledgement across reevaluations', () => {
  const rows = [report(baseline, filing)]
  assert.equal(warnings([], rows, 5).length, 0)
  const entries = warnings([], rows, 3)
  assert.equal(entries.length, 1)
  for (const channel of ['飞书', '钉钉']) {
    const body = message(entries[0], channel)
    for (const hint of [channel, '本地甲', '2026Q3', '40%', '36%', '4 个百分点', '交易所公告', '底稿说明'])
      assert.ok(body.includes(hint), hint)
  }
  entries[0].handled = true
  assert.deepEqual(warnings(entries, rows, 3), entries)
})
test('52 real tasks per rehearsal, concurrency bounded, isolated failures and reproducible distribution', async () => {
  const outcomes = []
  let active = 0,
    peak = 0,
    count = 0
  await rehearse(
    'one',
    (row) => outcomes.push(row),
    (n) => {
      count++
      if (n.name === '立讯精密') throw new Error('底稿异常')
      return { valid: true, outputs: [], target: 56.4 }
    },
    async () => {
      peak = Math.max(peak, ++active)
      await new Promise((resolve) => setImmediate(resolve))
      active--
    },
  )
  assert.equal(count, 52)
  assert.equal(peak, 4)
  assert.equal(new Set(outcomes.map((r) => r.id)).size, 52)
  assert.equal(outcomes.filter((r) => r.error === '底稿异常').length, 1)
  const lead = outcomes.find((r) => r.name === '澜起科技')
  assert.equal(lead.gap, 4.2)
  assert.equal(lead.checked.length, 3)
  for (const item of outcomes) {
    const data = Object.fromEntries(item.notice.facts.map((f) => [f.label, f.value]))
    assert.equal(data['资产总计'], data['负债合计'] + data['所有者权益合计'])
    assert.equal(item.notice.facts.length, 11)
  }
  assert.equal(lead.target, 56.4)
  assert.equal(lead.packets.length, 6)
  assert.ok(lead.notice.sources.some((s) => s.location.includes('42') && s.excerpt.includes('36.8%')))
  assert.ok(lead.notice.sources.some((s) => s.location.includes('08:12') && s.excerpt.includes('91%')))
  assert.equal(lead.notice.facts.find((f) => f.label === '高端产品收入占比').value, 0.38)
  assert.deepEqual(
    ['Beat', 'In-Line', 'Miss'].map((c) => outcomes.filter((r) => classify(r.gap) === c).length),
    [21, 25, 6],
  )
  assert.equal(warnings([], outcomes, 3).length, 2)
})

// Build an actual 42-page text PDF, with the only metric beyond the old preview limit.
function pdfFile(count = 42) {
  const pages = Array.from({ length: count }, (_, i) => i + 4)
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [' + pages.map((i) => i + ' 0 R').join(' ') + '] /Count ' + count + ' >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ...pages.map(
      (i) =>
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 3 0 R >> >> /Contents ' +
        (i + count) +
        ' 0 R >>',
    ),
    ...pages.map((_, i) => {
      const t =
        i === 3
          ? ''
          : 'BT /F1 12 Tf 10 700 Td (' + (i === 41 ? 'Gross margin 36.8%' : 'Page ' + (i + 1)) + ') Tj ET'
      return '<< /Length ' + t.length + ' >>\nstream\n' + t + '\nendstream'
    }),
  ]
  let file = '%PDF-1.4\n',
    offsets = []
  objects.forEach((s, i) => {
    offsets.push(file.length)
    file += i + 1 + ' 0 obj\n' + s + '\nendobj\n'
  })
  const xref = file.length
  file +=
    'xref\n0 ' +
    (objects.length + 1) +
    '\n0000000000 65535 f \n' +
    offsets.map((i) => String(i).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' +
    (objects.length + 1) +
    ' /Root 1 0 R >>\nstartxref\n' +
    xref +
    '\n%%EOF'
  return new File([file], count + '.pdf')
}
test('PDF text and page indices survive page 12; blank pages are counted but do not invent evidence', async (t) => {
  const hooks = registerHooks({
    resolve(id, ctx, next) {
      if (id === 'pdfjs-dist') return next('pdfjs-dist/legacy/build/pdf.mjs', ctx)
      if (id.endsWith('pdf.worker.min.mjs?url')) {
        const url = import.meta.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')
        return { shortCircuit: true, url: 'data:text/javascript,export default ' + JSON.stringify(url) }
      }
      return next(id, ctx)
    },
  })
  try {
    const pages = []
    const packet = await readPacket('财务报告', pdfFile(), (i, n) => pages.push([i, n]))
    assert.equal(pages.length, 42)
    assert.deepEqual(pages.at(-1), [42, 42])
    assert.equal(packet.pages, 42)
    assert.equal(packet.fields[0].value, 0.368)
    assert.match(packet.fields[0].source.location, /第 42 页/)
    assert.match(summarize(packet), /42 页/)
    const started = performance.now()
    const long = await readPacket('财务报告', pdfFile(186), () => {})
    t.diagnostic('186-page synthetic PDF ' + Math.round(performance.now() - started) + 'ms')
    assert.equal(long.pages, 186)
    assert.equal(long.fields.length, 1)
    assert.match(long.fields[0].source.location, /第 42 页/)
    const preview = await readFile(pdfFile())
    assert.match(preview.text, /第 12 页/)
    assert.doesNotMatch(preview.text, /第 13 页|Gross margin|第 4 页/)
  } finally {
    hooks.deregister()
  }
})

import { accounts, entries } from '../src/season/pool/actuals.ts'
import { actualsFile } from '../src/season/forecastFile.ts'
import { unzipSync, strFromU8 } from 'fflate'
test('report yield reflects actual mapping count, original coordinates and accounting identity', () => {
  const names = Object.values(accounts).flat()
  assert.equal(names.length, 42)
  const data = names
    .map((name) => name + (name === '毛利率' ? '36%' : name === '资产总计' ? '2亿元' : '1亿元'))
    .join('。')
  const mapped = report(packet('财务报告', data))
  assert.equal(entries(mapped.notice).length, 42)
  assert.equal(new Set(entries(mapped.notice).map((e) => e.ref)).size, 42)
  const sheets = unzipSync(actualsFile(mapped.notice))
  const xml = strFromU8(sheets['xl/worksheets/sheet2.xml'])
  assert.match(xml, /2026Q3A/)
  assert.match(xml, /资产总计/)
  assert.match(xml, /第 1 页/)
  const imbalance = report(packet('财务报告', '资产总计 7 亿元，负债合计 2 亿元，所有者权益合计 3 亿元。'))
  assert.match(imbalance.error, /资产负债表/)
  assert.equal(entries(report(filing).notice).length, 2)
})
test('does not map compound account names with different meanings', () => {
  const row = report(
    packet('财务报告', '非流动资产合计 25 亿元，非流动负债合计 8 亿元，不良率 5%，其他应收账款 4亿元。'),
  )
  assert.equal(row.notice.facts.length, 0)
})
