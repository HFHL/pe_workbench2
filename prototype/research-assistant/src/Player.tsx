import { useEffect } from 'react'
import { Icon } from '@iconify/react/offline'
import backward from '@iconify-icons/solar/rewind-10-seconds-back-linear'
import forward from '@iconify-icons/solar/rewind-10-seconds-forward-linear'
import {
  IconCheck,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconVolume,
  IconVolumeOff,
} from '@tabler/icons-react'
import { clock, duration, usePlayer } from './usePlayer'
import cues from './brief.json'
import { Popover } from './Popover'

export type AudioControl = ReturnType<typeof usePlayer>
export function Player({ audio }: { audio: AudioControl }) {
  const index = cues.filter(([t]) => Number(t) <= audio.time).length - 1
  const toggle = audio.playing ? audio.pause : audio.play
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (
        document.querySelector('dialog[open]') ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.repeat ||
        !audio.ready ||
        (e.target as HTMLElement)?.closest('textarea,input,button,a,[contenteditable]')
      )
        return
      if (e.code === 'Space') {
        e.preventDefault()
        toggle()
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        audio.skip(e.key === 'ArrowRight' ? 10 : -10)
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [audio, toggle])
  const playLabel = audio.playing ? '暂停' : audio.time >= duration ? '重新播放' : '播放'
  return (
    <>
      <div className="transport">
        <div
          ref={audio.wave}
          className="wave"
          role="slider"
          tabIndex={0}
          aria-label="简报播放进度"
          aria-valuenow={audio.time}
          aria-valuetext={clock(audio.time)}
          aria-valuemin={0}
          aria-valuemax={duration}
          onKeyDown={(e) => {
            if (e.key === 'Home' || e.key === 'End') {
              e.preventDefault()
              audio.seek(e.key === 'Home' ? 0 : duration)
            }
          }}
        />
        <div className="times">
          <time>{clock(audio.time)}</time>
          <time>{clock(duration)}</time>
        </div>
        <div className="controls">
          <Popover
            label="播放速度"
            className="speed"
            trigger={<>{audio.rate.toFixed(audio.rate % 1 === 0.25 ? 2 : 1)}×</>}
          >
            {[0.8, 1, 1.25, 1.5, 2].map((rate) => (
              <button key={rate} aria-pressed={audio.rate === rate} onClick={() => audio.speed(rate)}>
                {rate}× {audio.rate === rate && <IconCheck size={16} />}
              </button>
            ))}
          </Popover>
          <div className="playback">
            <button disabled={!audio.ready} aria-label="后退十秒" title="后退十秒" onClick={() => audio.skip(-10)}>
              <Icon icon={backward} width={31} />
            </button>
            <button
              disabled={!audio.ready}
              aria-label={playLabel}
              title={playLabel + ' · 空格键'}
              className="primary play"
              onClick={toggle}
            >
              {audio.playing ? <IconPlayerPauseFilled size={31} /> : <IconPlayerPlayFilled size={31} />}
            </button>
            <button disabled={!audio.ready} aria-label="前进十秒" title="前进十秒" onClick={() => audio.skip(10)}>
              <Icon icon={forward} width={31} />
            </button>
          </div>
          <button
            className="volume"
            title={audio.muted ? '取消静音' : '静音'}
            aria-label={audio.muted ? '取消静音' : '静音'}
            onClick={audio.toggleMute}
          >
            {audio.muted ? <IconVolumeOff /> : <IconVolume />}
          </button>
        </div>
      </div>
      <section className="transcript" aria-label="同步字幕">
        {audio.error ? (
          <p role="alert">简报音频未加载，请刷新重试。</p>
        ) : (
          [index - 1, index, index + 1].map((i) =>
            cues[i] ? (
              <button
                key={i}
                className={i === index ? 'line current' : 'line'}
                title={'从 ' + clock(Number(cues[i][0])) + ' 播放'}
                aria-current={i === index}
                onClick={() => {
                  audio.seek(Number(cues[i][0]))
                  audio.play()
                }}
              >
                {cues[i][1]}
              </button>
            ) : (
              <div key={i} className="line" />
            ),
          )
        )}
      </section>
    </>
  )
}
