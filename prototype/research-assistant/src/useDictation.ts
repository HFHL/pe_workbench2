import { useEffect, useRef, useState } from 'react'

type Recognition = {
  processLocally?: boolean
  lang: string
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
  onerror: () => void
  onend: () => void
  start(): void
  stop(): void
  abort(): void
}
type Engine = new () => Recognition
const speech = window as Window & { SpeechRecognition?: Engine; webkitSpeechRecognition?: Engine }
const EngineType = speech.SpeechRecognition ?? speech.webkitSpeechRecognition

export function useDictation(onText: (value: string, hint: string) => void) {
  const [held, setHeld] = useState(false)
  const active = useRef<Recognition | null>(null)
  const pressed = useRef(false)
  const fallback = '本机听写不可用。请直接输入修改意见。'

  function cancel() {
    pressed.current = false
    const recognizer = active.current
    active.current = null
    recognizer?.abort()
    setHeld(false)
  }

  useEffect(() => {
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('blur', cancel)
      cancel()
    }
  }, [])

  function start() {
    cancel()
    pressed.current = true
    if (!EngineType) return
    const recognizer = new EngineType()
    if (!('processLocally' in recognizer)) return
    // Never fall back to a browser vendor's remote speech service.
    recognizer.processLocally = true
    recognizer.lang = 'zh-CN'
    active.current = recognizer
    let text = ''
    function finish() {
      if (active.current !== recognizer) return
      active.current = null
      pressed.current = false
      setHeld(false)
      onText(text, text ? '确认听写内容后再修改晨会稿。' : fallback)
    }
    recognizer.onresult = (e) => {
      text = e.results[0]?.[0]?.transcript.trim() || ''
    }
    recognizer.onend = finish
    recognizer.onerror = finish
    try {
      recognizer.start()
      setHeld(true)
    } catch {
      finish()
    }
  }

  function stop() {
    if (!pressed.current) return
    pressed.current = false
    if (active.current) active.current.stop()
    else onText('', fallback)
    setHeld(false)
  }
  return { held, start, stop, cancel }
}
