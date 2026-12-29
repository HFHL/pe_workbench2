// Opt-in test for the private demo. No workbook bytes are committed.
import { test, before, after } from 'node:test'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename } from 'node:path'
const folder = new URL('../../../data/viewer/', import.meta.url)
const original = JSON.parse(readFileSync(new URL('manifest.json', folder))).files.find(
  (f) => f.refs['tx-base'],
)
const desktop = process.env.PERSONAL_BOOK
const body = readFileSync(desktop || new URL(original.id, folder))
const name = desktop ? basename(desktop) : original.name
const sample = {
  name,
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  buffer: body,
}
const base = 'http://127.0.0.1:4210/?demo=personal#dashboard'
let browser
before(async () => {
  assert.equal(createHash('sha256').update(body).digest('hex'), original.id)
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome',
  })
})
after(async () => await browser?.close())
async function start(t, fault, file = desktop || sample, question = '') {
  const p = await browser.newPage({ viewport: { width: 1280, height: 810 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  t.after(async () => {
    await p.close()
    assert.deepEqual(errors, [])
  })
  p.setDefaultTimeout(14000)
  await p.addInitScript((fault) => {
    const open = indexedDB.open.bind(indexedDB)
    indexedDB.open = (dbname, ...args) => {
      if (dbname === 'personal-originals-v1') {
        if (fault === 'blocked') return {}
        if (fault === 'quota') throw new DOMException('quota', 'QuotaExceededError')
      }
      return open(dbname, ...args)
    }
    // Simulate a revoked OS handle. Files read back via the local service remain usable.
    if (fault === 'revoked' || fault === 'once') {
      let chosen,
        reads = 0
      document.addEventListener(
        'change',
        (e) => {
          if (e.target.files?.length) chosen = e.target.files[0]
        },
        true,
      )
      const failed = (blob) => blob === chosen && (fault === 'revoked' || ++reads > 1)
      const read = FileReader.prototype.readAsArrayBuffer
      FileReader.prototype.readAsArrayBuffer = function (f) {
        if (failed(f)) throw new DOMException('File unavailable', 'NotReadableError')
        return read.call(this, f)
      }
      const bytes = Blob.prototype.arrayBuffer
      Blob.prototype.arrayBuffer = function () {
        return failed(this)
          ? Promise.reject(new DOMException('File unavailable', 'NotReadableError'))
          : bytes.call(this)
      }
    }
  }, fault)
  await p.goto(base)
  await p.getByRole('button', { name: '回看历史对话' }).waitFor()
  assert.equal(await p.locator('.watch-name').count(), 1)
  if (fault === 'drop') {
    const dataTransfer = await p.evaluateHandle(
      ({ name, content }) => {
        const d = new DataTransfer()
        d.items.add(new File([Uint8Array.from(atob(content), (c) => c.charCodeAt(0))], name))
        return d
      },
      { name, content: body.toString('base64') },
    )
    const input = p.getByLabel('交代工作或提问')
    await input.dispatchEvent('dragover', { dataTransfer })
    await input.dispatchEvent('drop', { dataTransfer })
    await dataTransfer.dispose()
    return p
  }
  if (question) await p.getByLabel('交代工作或提问').fill(question)
  const choice = p.waitForEvent('filechooser')
  await p.locator('.upload-direct').click()
  await (await choice).setFiles(file)
  if (fault === 'blocked') await p.getByText('正在保存原件…').waitFor()
  return p
}
async function confirmImport(p) {
  const added = p.locator('.exchange').filter({ hasText: '已加入腾讯控股' })
  await added.waitFor()
  await added.getByText(/你想先看什么？/).waitFor()
  assert.match(await added.innerText(), /你想先看/)
  assert.equal(await p.locator('.watch-name').filter({ hasText: '腾讯控股' }).count(), 1)
  await p.reload()
  await p.getByLabel('交代工作或提问').fill('打开腾讯的估值模型')
  await p.getByLabel('交代工作或提问').press('Enter')
  await p.locator('.sheet-tabs button').first().waitFor()
  assert.equal(await p.locator('.sheet-tabs button[aria-pressed=true]').first().innerText(), 'Cover Page')
  assert.ok((await p.locator('.original-title').innerText()).includes(name))
  const ready = p.waitForEvent('download')
  await p.getByRole('button', { name: '下载原件' }).click()
  const downloaded = readFileSync(await (await ready).path())
  assert.equal(createHash('sha256').update(downloaded).digest('hex'), original.id)
  assert.deepEqual(downloaded, body)
}
test('拖放腾讯工作簿到投研助理可直接建档', async (t) => {
  await confirmImport(await start(t, 'drop'))
})
test('原表附调模委托时任务立刻受理，两条回复依次输出', async (t) => {
  const question = '按最新财报更新腾讯的估值模型'
  const p = await start(t, 'normal', desktop || sample, question)
  await p.getByRole('button', { name: '交给助理' }).click()
  const chat = p.locator('.entry-scroll .exchange')
  const greeting = chat.filter({ hasText: '已加入腾讯控股' })
  const received = chat.filter({ hasText: question })
  await greeting.locator('.finding-text.reply-stream').waitFor()
  await p.locator('.personal-task').filter({ hasText: '后台处理中' }).first().waitFor({ timeout: 1500 })
  assert.equal(await received.locator('.finding-text').count(), 0)
  assert.equal(await chat.locator('.reply-stream').count(), 1)
  await received.locator('.finding-text.reply-stream').waitFor()
  assert.equal(await greeting.locator('.reply-stream').count(), 0)
  assert.match(await greeting.innerText(), /投资框架/)
  await received.getByText(/做好后通知你。/).waitFor()
})
for (const fault of ['normal', 'quota', 'localStorage'])
  test('左下角一键重置后能重新上传相同腾讯原表 · ' + fault, async (t) => {
    const page = await start(t, fault)
    const chat = page.locator('.entry-scroll .exchange')
    const joined = chat.filter({ hasText: '已加入腾讯控股' })
    const reset = page.getByRole('button', { name: '一键重置演示', exact: true })
    await joined.waitFor()
    assert.equal(await reset.isVisible(), true)
    const box = await reset.boundingBox()
    assert.ok(box.x < 230 && box.y > 740)
    await page.getByLabel('交代工作或提问').fill('不要留下这条草稿')
    if (fault === 'quota') await page.getByRole('button', { name: '切换导航宽度' }).click()
    if (fault === 'localStorage')
      await page.evaluate(() => {
        const write = Storage.prototype.setItem
        Storage.prototype.setItem = function (key, value) {
          if (this === localStorage) throw new DOMException('quota', 'QuotaExceededError')
          write.call(this, key, value)
        }
      })
    await reset.click()
    assert.equal(await page.getByRole('dialog').count(), 0)
    if (fault === 'localStorage') assert.match(await page.locator('.toast').innerText(), /当前页面/)
    await joined.waitFor({ state: 'detached' })
    assert.equal(await page.locator('.watch-name').count(), 1)
    assert.match(await page.locator('.watch-name').innerText(), /长鑫科技/)
    assert.equal(await chat.count(), 19)
    assert.equal(await page.getByLabel('交代工作或提问').inputValue(), '')
    assert.equal(await page.locator('.personal-task').count(), 0)
    if (fault === 'quota') assert.match(await page.locator('.toast').innerText(), /缓存/)
    const choice = page.waitForEvent('filechooser')
    await page.locator('.upload-direct').click()
    await (await choice).setFiles(desktop || sample)
    await joined.waitFor()
    await joined.getByText(/你想先看什么？/).waitFor()
    assert.match(await joined.innerText(), /你想先看什么/)
    assert.equal(await chat.count(), 20)
    assert.equal(await page.locator('.watch-name').count(), 2)
    await page.goto('http://127.0.0.1:4210/?workspace=standard#dashboard')
    await page.getByRole('button', { name: '原型说明' }).waitFor()
    assert.equal(await reset.count(), 0)
  })
for (const fault of ['normal', 'once', 'quota', 'blocked'])
  test('腾讯原表直接选择，建档及重开原件 · ' + fault, async (t) => {
    const page = await start(t, fault)
    await confirmImport(page)
  })
test('选取的文件不可读，须明确选择留存原表才能继续', async (t) => {
  const page = await start(t, 'revoked')
  const recovery = page.getByRole('button', { name: '使用本机留存的腾讯原表' })
  await recovery.waitFor()
  assert.equal(await page.locator('.watch-name').count(), 1)
  await recovery.click()
  await confirmImport(page)
})
test('同名同大小的异版无法保存时不套用原表', async (t) => {
  const changed = Buffer.from(body)
  changed[changed.length - 1] ^= 1
  const page = await start(t, 'quota', { ...sample, buffer: changed })
  await page.locator('.modal-attach [role=alert]').waitFor()
  assert.equal(await page.locator('.watch-name').count(), 1)
  assert.equal(await page.getByRole('button', { name: '使用本机留存的腾讯原表' }).count(), 0)
})

test('存储拒绝且本机留存内容错误时不能返回成功', async (t) => {
  const page = await start(t, 'quota')
  const changed = Buffer.from(body)
  changed[changed.length - 1] ^= 1
  await page.route('**/__originals/' + original.id, (r) => r.fulfill({ body: changed }))
  await page.locator('.modal-attach [role=alert]').waitFor()
  assert.equal(await page.locator('.watch-name').count(), 1)
})
test('保存时取消上传不能事后再新增腾讯', async (t) => {
  const page = await start(t, 'blocked')
  await page.getByText('正在保存原件…').waitFor()
  await page.locator('.modal-attach').getByRole('button', { name: '关闭' }).click()
  await page.waitForTimeout(3850)
  assert.equal(await page.locator('.watch-name').count(), 1)
  assert.equal(await page.locator('.personal-task').count(), 0)
})
test('重开时留存原表内容异常，改用用户已上传的正确版本', async (t) => {
  const page = await start(t, 'normal')
  await page.locator('.exchange').filter({ hasText: '已加入腾讯控股' }).waitFor()
  const changed = Buffer.from(body)
  changed[changed.length - 1] ^= 1
  let requests = 0
  await page.route('**/__originals/' + original.id, (r) => {
    requests++
    return r.fulfill({ body: changed })
  })
  await confirmImport(page)
  assert.ok(requests > 0)
})
test('普通工作区数据库启动较慢时仍能保存并重开资料', async (t) => {
  const p = await browser.newPage()
  t.after(() => p.close())
  p.setDefaultTimeout(12500)
  await p.addInitScript(() => {
    const open = indexedDB.open.bind(indexedDB)
    indexedDB.open = (dbname, ...args) => {
      if (dbname !== 'research-originals-v1') return open(dbname, ...args)
      const delayed = {}
      indexedDB.open = open
      setTimeout(() => {
        const request = open(dbname, ...args)
        for (const k of ['result', 'transaction', 'error'])
          Object.defineProperty(delayed, k, { get: () => request[k] })
        for (const handler of ['onupgradeneeded', 'onsuccess', 'onerror', 'onblocked'])
          if (delayed[handler]) request[handler] = delayed[handler]
      }, 4000)
      return delayed
    }
  })
  await p.goto('http://127.0.0.1:4210/?workspace=standard#files')
  const note = '长鑫科技_存储延时检查.txt'
  const text = '长鑫科技\n本地延时存储检查'
  await p
    .locator('.shell>input[type=file]')
    .setInputFiles({ name: note, mimeType: 'text/plain', buffer: Buffer.from(text) })
  await p.locator('.modal-attach').waitFor({ state: 'hidden' })
  await p.locator('.collection .list-row').filter({ hasText: note }).first().click()
  assert.equal(await p.locator('.original-viewport pre').innerText(), text)
})

test('演示上传分阶段过渡，问答实际读原件，按两季披露值复算再逐段作答', async (t) => {
  const p = await start(t, 'normal')
  const begin = Date.now()
  const panel = p.locator('.workbook-progress')
  await panel.getByText('读取文件', { exact: true }).waitFor()
  await panel.locator('.running').filter({ hasText: '解析表格' }).waitFor()
  await panel.locator('.running').filter({ hasText: '识别标的' }).waitFor()
  assert.match(await panel.innerText(), /腾讯控股.*0700/)
  await panel.locator('.running').filter({ hasText: '加入标的' }).waitFor()
  assert.equal(await p.locator('.watch-name').count(), 1)
  const joined = p.locator('.exchange').filter({ hasText: '已加入腾讯控股' })
  await joined.waitFor()
  assert.ok(Date.now() - begin >= 8100)
  await joined.locator('.finding-text.reply-stream').waitFor()
  assert.doesNotMatch(await joined.innerText(), /你想先看/)
  await joined.getByText(/你想先看什么？/).waitFor()
  const files = JSON.parse(readFileSync(new URL('manifest.json', folder))).files
  const ids = ['tx-q3', 'tx-h1'].map((ref) => files.find((f) => f.refs[ref]).id)
  const reads = new Set()
  p.on('response', (r) => {
    if (r.ok() && r.url().includes('/__originals/')) reads.add(r.url().split('/').at(-1))
  })
  const ask = async (text) => {
    const input = p.getByLabel('交代工作或提问')
    await input.fill(text)
    await input.press('Enter')
    return p.locator('.entry-scroll .exchange').filter({ hasText: text })
  }
  const firstAt = Date.now()
  const q = await ask('腾讯最近的经营情况怎么样？有哪些变化值得关注？')
  await q.locator('.reply-intro.reply-stream').waitFor({ timeout: 2500 })
  assert.equal(await q.locator('.reply-activity, .finding-text, .personal-links button').count(), 0)
  await q.locator('.reply-intro:not(.reply-stream)').waitFor()
  assert.match(await q.innerText(), /两季的业绩/)
  assert.ok(ids.every((id) => !reads.has(id)))
  await q.getByRole('status').filter({ hasText: '查找相关资料' }).waitFor()
  assert.doesNotMatch(await q.innerText(), /691|收入同比增长/)
  await q
    .getByText(/三季度业绩.*第 17 页/)
    .first()
    .waitFor()
  await q
    .getByText(/中期业绩.*第 17 页/)
    .first()
    .waitFor()
  await q.locator('.finding-text.reply-stream').waitFor()
  assert.equal(await q.locator('.reply-intro + .reply-trace + .finding-text').count(), 1)
  assert.doesNotMatch(await q.innerText(), /拆开看看/)
  await q.getByText(/自由现金流连续两季为负/).waitFor()
  await q.getByRole('button', { name: '2026 年三季度业绩' }).waitFor()
  assert.ok(Date.now() - firstAt >= 14500)
  assert.ok(ids.every((id) => reads.has(id)))
  const followAt = Date.now()
  const follow = await ask('那收入还在涨，钱都花到哪儿去了？')
  await follow.locator('.reply-intro').filter({ hasText: '现金支出' }).waitFor()
  assert.doesNotMatch(await follow.innerText(), /预付|514|860/)
  await follow.getByRole('status').filter({ hasText: '计算算力预付款' }).waitFor()
  assert.equal(await follow.locator('.finding-text').count(), 0)
  await follow.locator('.finding-text').filter({ hasText: '三季度仍比二季度少了 207' }).waitFor()
  await follow.locator('.personal-links button').first().waitFor()
  assert.ok(Date.now() - followAt >= 17500)
  assert.equal(await p.getByText('投资框架已更新', { exact: true }).count(), 0)
  await follow.locator('summary').click()
  assert.match(await follow.innerText(), /376.*138.*514/)
  assert.match(await follow.innerText(), /169.*691.*860/)
  await ask('再看腾讯的广告')
  await p.getByRole('button', { name: '一键重置演示' }).click()
  await p.getByText('已恢复初始演示').waitFor()
  await p.waitForTimeout(3200)
  assert.equal(await p.locator('.entry-scroll .exchange').count(), 19)
  assert.doesNotMatch(await p.locator('body').innerText(), /腾讯/)
})

test('最后一步按 Esc 取消建档，不留下文件缓存', async (t) => {
  const p = await start(t, 'normal')
  await p.locator('.progress-steps .running').filter({ hasText: '加入标的' }).waitFor()
  await p.waitForTimeout(690)
  await p.keyboard.press('Escape')
  await p.locator('.modal-attach').waitFor({ state: 'detached' })
  await p.waitForTimeout(1600)
  assert.equal(await p.locator('.watch-name').count(), 1)
  const count = await p.evaluate(async () => {
    const dbName = 'personal-originals-v1'
    if (!(await indexedDB.databases()).some((d) => d.name === dbName)) return 0
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName)
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const db = open.result
        const req = db.transaction('files').objectStore('files').count()
        req.onsuccess = () => {
          db.close()
          resolve(req.result)
        }
        req.onerror = () => reject(req.error)
      }
    })
  })
  assert.equal(count, 0)
})
