import { useEffect, useRef, useState } from 'react'
import type WaveSurfer from 'wavesurfer.js'
import levels from './levels.json'

// Smooth measured 250ms RMS samples for the wider desktop waveform.
const envelope = levels.map((_, i) => {
  const window = levels.slice(Math.max(0, i - 2), i + 3)
  return (window.reduce((sum, v) => sum + v, 0) / window.length) ** 4
})
export const duration = 54
export function clock(seconds: number) {
  return '00:' + String(Math.floor(seconds)).padStart(2, '0')
}

export function usePlayer(initial = 0, remember?: (time: number) => void) {
  const wave = useRef<HTMLDivElement>(null)
  const player = useRef<WaveSurfer | null>(null)
  const [time, setTime] = useState(initial)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [rate, setRate] = useState(1)
  const [error, setError] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!wave.current) return
    let cancelled = false
    import('wavesurfer.js')
      .then(({ default: WaveSurfer }) => {
        if (cancelled || !wave.current) return
        const audio = WaveSurfer.create({
          container: wave.current,
          url: '/brief.mp3',
          duration,
          waveColor: '#555350',
          progressColor: '#ffb574',
          cursorWidth: 0,
          height: 'auto',
          barWidth: 3,
          barGap: 3,
          barRadius: 2,
          barMinHeight: 6,
          normalize: true,
          peaks: [envelope],
          dragToSeek: true,
          hideScrollbar: true,
        })
        player.current = audio
        audio.on('ready', () => {
          if (cancelled) return
          audio.setTime(initial >= duration ? 0 : initial)
          audio.play().catch(() => {
            /* The browser may require a second tap. */
          })
          setReady(true)
        })
        audio.on('play', () => setPlaying(true))
        audio.on('pause', () => setPlaying(false))
        audio.on('timeupdate', (value) => setTime(Math.min(duration, Math.floor(value))))
        audio.on('finish', () => {
          setPlaying(false)
          setTime(duration)
        })
        audio.on('error', () => setError(true))
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
    return () => {
      cancelled = true
      if (player.current) {
        remember?.(player.current.getCurrentTime())
        player.current.pause()
        player.current.destroy()
      }
      player.current = null
    }
  }, [])

  function seek(to: number) {
    player.current?.setTime(Math.min(duration, Math.max(0, to)))
  }
  function skip(offset: number) {
    if (player.current) seek(player.current.getCurrentTime() + offset)
  }
  function play() {
    if ((player.current?.getCurrentTime() ?? 0) >= duration) seek(0)
    setError(false)
    player.current?.play().catch((err) => {
      if (err.name !== 'AbortError') setError(true)
    })
  }
  function speed(next: number) {
    player.current?.setPlaybackRate(next, true)
    setRate(next)
  }
  function toggleMute() {
    if (!player.current) return
    player.current.setMuted(!muted)
    setMuted(!muted)
  }
  return {
    wave,
    muted,
    toggleMute,
    playing,
    ready,
    time,
    rate,
    speed,
    error,
    play,
    seek,
    skip,
    pause: () => player.current?.pause(),
  }
}
