import { test } from 'node:test'
import assert from 'node:assert/strict'
import { matchFile, fromFiles } from '../src/season/pool/folder.ts'
import { beginWatch, stopWatch, checkFolder, snapshot } from '../src/season/pool/monitor.ts'

const issuers = [{ name: '本地甲', code: '123456.SH' }]
const file = (name, text, modified = 1) => new File([text], name, { lastModified: modified })
test('folder names must explicitly identify one known issuer, reporting period and source type', () => {
  const match = matchFile('123456.SH_2026Q3_公告.pdf', issuers)
  assert.deepEqual(match, { company: { ...issuers[0], demo: false, period: '2026Q3' }, kind: '交易所公告' })
  assert.equal(matchFile('本地甲_2026Q4_底稿说明.txt', issuers).kind, '底稿说明')
  for (const name of [
    '本地甲_2026Q3_公告.exe',
    '本地甲_公告.txt',
    '本地乙_2026Q3_公告.txt',
    '本地甲_2026Q6_公告.txt',
    '本地甲_2026Q3_备注.txt',
  ])
    assert.equal(matchFile(name, issuers), undefined)
  assert.equal(
    matchFile('本地甲_2026Q4_底稿说明.txt', [...issuers, { name: '本地甲', code: 'ABC' }]),
    undefined,
  )
})
test('one-off directory reads skip descendants', async () => {
  const nested = file('本地甲_2026Q3_公告.txt', '毛利率 10%')
  Object.defineProperty(nested, 'webkitRelativePath', { value: '顶层/子目录/' + nested.name })
  const top = file('本地甲_2026Q3_财报.txt', '毛利率 30%')
  const names = []
  for await (const entry of fromFiles([nested, top]).values()) names.push(entry.name)
  assert.deepEqual(names, [top.name])
})
test('watch, deduplicate, retain old alerts and replace changed sources, never read unrelated content', async (t) => {
  t.after(stopWatch)
  const files = [
    file('本地甲_2026Q3_底稿.txt', '毛利率 40%'),
    file('本地甲_2026Q3_公告.txt', '毛利率 36%'),
    file('本地甲_2026Q4_财报.txt', ''),
  ]
  let touched = false
  const folder = {
    name: '测试',
    async *values() {
      yield {
        name: '不匹配.txt',
        kind: 'file',
        getFile() {
          touched = true
        },
      }
      yield {
        name: '本地甲_2026Q3_公告.txt',
        kind: 'directory',
        getFile() {
          touched = true
        },
      }
      yield* fromFiles(files).values()
    },
  }
  await beginWatch(folder, issuers)
  assert.equal(touched, false)
  assert.equal(snapshot().folder, '测试')
  assert.match(snapshot().summary, /失败/)
  const previous = snapshot().local
  assert.equal(previous.rows.length, 1)
  assert.equal(previous.alerts.length, 1)
  await checkFolder()
  assert.equal(snapshot().local.rows[0].id, previous.rows[0].id)
  files[1] = file(files[1].name, '毛利率 39%', 2)
  await checkFolder()
  assert.equal(snapshot().local.rows[0].notice.facts[0].value, 0.39)
  assert.equal(snapshot().local.rows[0].conflicts.length, 0)
  assert.equal(snapshot().local.alerts[0].actual.value, 0.36)
  stopWatch()
  assert.equal(snapshot().folder, '')
  files[1] = file(files[1].name, '毛利率 33%', 3)
  await checkFolder()
  assert.equal(snapshot().local.rows[0].notice.facts[0].value, 0.39)
})
test('stopping during asynchronous access discards results', async (t) => {
  t.after(stopWatch)
  const before = snapshot().local
  await beginWatch(
    {
      name: '测试',
      async *values() {
        yield {
          kind: 'file',
          name: '本地甲_2026Q4_公告.txt',
          async getFile() {
            stopWatch()
            return file(this.name, '毛利率 20%')
          },
        }
      },
    },
    issuers,
  )
  assert.equal(snapshot().local, before)
})
test('a tab performs a read-only check every 30s, stops on permission loss and never polls a one-off import', async (t) => {
  t.after(stopWatch)
  let scans = 0
  const dir = {
    name: '模拟授权',
    async *values() {
      scans++
      if (scans === 3) throw new DOMException('denied', 'NotAllowedError')
    },
  }
  t.mock.timers.enable({ apis: ['setInterval'] })
  await beginWatch(dir, issuers)
  assert.equal(scans, 1)
  t.mock.timers.tick(29999)
  assert.equal(scans, 1)
  t.mock.timers.tick(1)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(scans, 2)
  t.mock.timers.tick(30000)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(scans, 3)
  assert.equal(snapshot().folder, '')
  assert.match(snapshot().summary, /已停止/)
  await beginWatch(dir, issuers, true)
  assert.equal(scans, 4)
  t.mock.timers.tick(90000)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(scans, 4)
})
