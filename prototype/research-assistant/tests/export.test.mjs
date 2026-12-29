import { test } from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
import { initialState } from '../src/examples.ts'
import { adopt, addNote, memoText } from '../src/core.ts'
import { workbook } from '../src/workbook.ts'
import { docFile, slidesFile } from '../src/files.ts'
const p = addNote(adopt(initialState().projects[0]), '不能带入任何交付文件')
const read = (pack, key) => strFromU8(pack[key])
test('the spreadsheet contains live formulas and matching base/scenario values', () => {
  const zip = unzipSync(workbook({ ...p, name: '甲<乙 &amp;' }))
  const xml = read(zip, 'xl/worksheets/sheet1.xml')
  assert.match(xml, /甲&lt;乙 &amp;amp;/)
  assert.match(xml, /<f>ROUND\(C2\*\(C3-C4\)\/100\*\(1-C5\/100\)\*C6\/C7,2\)<\/f><v>30<\/v>/)
  assert.match(xml, /<\/f><v>36<\/v>/)
  assert.ok(!xml.includes('不能带入'))
})
test('word file includes current scenario, sources and questions but no private notes', async () => {
  const zip = unzipSync(new Uint8Array(await (await docFile(p)).arrayBuffer()))
  const xml = read(zip, 'word/document.xml')
  for (const text of [p.draft.title, '晨会追问', '情景测算', '¥30.00', '资料来源']) assert.ok(xml.includes(text))
  assert.ok(!xml.includes('不能带入'))
  assert.ok(!memoText(p).includes('不能带入'))
})
test('slide deck includes all public sections and excludes notes', async () => {
  const zip = unzipSync(new Uint8Array(await (await slidesFile(p)).arrayBuffer()))
  const slides = Object.keys(zip).filter((k) => /^ppt\/slides\/slide\d+.xml$/.test(k))
  const xml = slides.map((s) => read(zip, s)).join('')
  assert.ok(slides.length >= 5)
  for (const text of [p.draft.title, '晨会追问', '情景测算', '资料来源']) assert.ok(xml.includes(text))
  assert.ok(!xml.includes('不能带入'))
})

test('all Office exports preserve valid text and filter illegal XML characters', async () => {
  const dirty = '换页\f尾部\u0001\uffff\u0000👋'
  const project = { ...p, name: dirty, draft: { ...p.draft, body: dirty, title: dirty } }
  for (const bytes of [
    workbook(project),
    new Uint8Array(await (await docFile(project)).arrayBuffer()),
    new Uint8Array(await (await slidesFile(project)).arrayBuffer()),
  ]) {
    const entries = unzipSync(bytes)
    const xml = Object.keys(entries)
      .filter((k) => k.endsWith('.xml'))
      .map((k) => read(entries, k))
      .join(' ')
    assert.equal(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(xml), false)
    assert.ok(xml.includes('换页') && xml.includes('尾部') && xml.includes('👋'))
  }
})
