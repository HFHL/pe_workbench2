import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'

test('A previous dictation cannot replace a newer edit after cancellation', async () => {
  const sessions = []
  class LocalRecognition {
    processLocally = false
    start() {
      sessions.push(this)
    }
    stop() {}
    abort() {
      this.onend()
    }
  }
  globalThis.window = { SpeechRecognition: LocalRecognition }
  try {
    const { useDictation } = await import('../src/useDictation.ts')
    const output = []
    let mic
    function Probe() {
      mic = useDictation((value) => output.push(value))
      return null
    }
    renderToString(createElement(Probe))
    mic.start()
    assert.equal(sessions[0].processLocally, true)
    mic.stop()
    mic.cancel() // Opening the keyboard or another sheet cancels any pending callbacks.
    sessions[0].onresult({ results: [[{ transcript: '上一条' }]] })
    sessions[0].onerror()
    sessions[0].onend()
    assert.deepEqual(output, [])
    mic.start()
    mic.stop()
    sessions[1].onresult({ results: [[{ transcript: '补充同比变化' }]] })
    sessions[1].onend()
    sessions[1].onend()
    assert.deepEqual(output, ['补充同比变化'])
  } finally {
    delete globalThis.window
  }
})
