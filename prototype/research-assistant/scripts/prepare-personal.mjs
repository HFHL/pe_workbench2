// Run locally with the verified output folder and the directory holding the
// original filings. Append reference keys only. Never copy these to dist.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const [bundle, filings] = process.argv.slice(2)
const directory = fileURLToPath(new URL('../../../data/viewer/', import.meta.url))
const manifest = join(directory, 'manifest.json')
const catalog = JSON.parse(readFileSync(manifest, 'utf8'))
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
function bind(ref, name, at, source) {
  const bytes = source && readFileSync(source)
  const id = bytes && digest(bytes)
  let item = catalog.files.find((f) => (id ? f.id === id : f.name === name))
  if (!item && bytes) {
    if (!existsSync(join(directory, id)))
      writeFileSync(join(directory, id), bytes, { flag: 'wx', mode: 0o600 })
    item = { id, size: bytes.length, name, refs: {} }
    catalog.files.push(item)
  }
  if (!item || digest(readFileSync(join(directory, item.id))) !== item.id) throw Error('缺失原件 ' + name)
  for (const f of catalog.files) delete f.refs[ref]
  item.refs[ref] = at
}
bind('cx-base', '长鑫科技.xlsx', 'Discount PE!H29')
bind('cx-q3', '长鑫科技 · 2026 年第三季度报告.pdf', 2)
bind('cx-share', '长鑫科技 · 超额配售选择权实施结果公告.pdf', 1)
bind('tx-base', '腾讯Model-已写回2025年报及4Q25实际-v2.xlsx', 'Cover Page!C8')
for (const [issuer, company, cell] of [
  ['cx', '长鑫科技', 'Discount PE!H29'],
  ['tx', '腾讯控股', 'Cover Page!C8'],
]) {
  for (const [kind, title, at] of [
    ['book', company + '估值模型-20261228.xlsx', cell],
    ['framework', company + '投资框架.pdf', 1],
  ]) {
    bind(issuer + '-' + kind, title, at, join(bundle, company, title))
  }
}
for (const [ref, title, path, page] of [
  ['cx-h1', '长鑫科技 · 2026 年半年度报告', 'h1', 1],
  ['tx-q1', '腾讯控股 · 2026 年一季度业绩', '20260513_12157227', 1],
  ['tx-h1', '腾讯控股 · 2026 年中期业绩', 't2', 17],
  ['tx-q3', '腾讯控股 · 2026 年三季度业绩', '20261118_12416824', 17],
  ['tx-debt', '腾讯控股 · 发行优先票据', '20261022_12378783', 1],
  ['tx-shares', '腾讯控股 · 11 月证券变动月报', '20261204_12443276', 1],
])
  bind(ref, title + '.pdf', page, join(filings, path + '.pdf'))
bind('verified-checks', '三表验收.pdf', 1, join(bundle, '三表验收.pdf'))
if (process.argv.includes('--include-cx')) {
  for (const file of catalog.files) if (file.company === '长鑫科技') file.personal = true
}
const tmp = manifest + '.' + process.pid
writeFileSync(tmp, JSON.stringify(catalog, null, 2) + '\n', { mode: 0o600 })
renameSync(tmp, manifest)
console.log('已关联原件，限定本机端口', catalog.port)
