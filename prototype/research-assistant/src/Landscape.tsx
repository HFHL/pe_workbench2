import { useLayoutEffect, useRef } from 'react'

// The brand and contour landscape come from the supplied PE Workbench HTML.
export function Brand() {
  return (
    <svg width="27" height="27" viewBox="0 0 36 36" aria-hidden="true">
      <path fill="#008578" d="M2 30V15L16 2h15L17 15V30L9 35V23z" />
      <path fill="#005d54" d="M2 30V15h15z" />
      <path fill="#2ab399" d="M12 19 30 2q4 1 4 6v8L20 29V19z" />
      <path fill="#007b70" d="m20 19 14-11v8L20 29z" />
    </svg>
  )
}
export function Spark() {
  return (
    <svg width="44" height="44" viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id="jade" x1="0" y1="0" x2=".8" y2="1">
          <stop stopColor="#48d1b7" />
          <stop offset="1" stopColor="#007465" />
        </linearGradient>
      </defs>
      <path
        d="M21 4C25 17 27 20 41 24 27 27 25 31 21 45 18 31 14 27 1 24 14 20 18 17 21 4"
        fill="url(#jade)"
      />
      <path d="M38 0Q39 8 47 9 39 10 38 18 37 10 29 9 37 8 38 0" fill="#45bca6" />
    </svg>
  )
}

function draw(canvas: HTMLCanvasElement) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    r = Math.min(window.devicePixelRatio || 1.5, 2)
  canvas.width = w * r
  canvas.height = h * r
  const c = canvas.getContext('2d')
  if (!c || !w || !h) return
  c.scale(r, (h * r) / 440)
  const g = c.createLinearGradient(0, 0, 0, 440)
  g.addColorStop(0, '#fcfefd')
  g.addColorStop(0.55, '#ebf9f5')
  g.addColorStop(1, '#fff')
  c.fillStyle = g
  c.fillRect(0, 0, w, 440)
  const bell = (x: number, mu: number, s: number) => Math.exp(-(((x - mu) / s) ** 2))
  for (let layer = 0; layer < 3; layer++) {
    const ridge = (x: number, t: number) => {
      let a = x + 0.044 * t * Math.sin(x * 7 + layer),
        amp = w < 680 ? 0.78 : 1
      return (
        312 +
        layer * 20 +
        t * 105 -
        amp *
          ([155, 148, 90][layer] * bell(a, [0.015, 0.103, -0.03][layer], 0.14) +
            [110, 105, 162][layer] * bell(a, [0.87, 0.98, 0.92][layer], 0.155) +
            [92, 78, 72][layer] * bell(a, [0.998, 0.78, 1.05][layer], 0.103) +
            40 * bell(a, 0.28, 0.18)) +
        11 * Math.sin(a * 32 + t * 5 + layer * 3) +
        7 * Math.cos(a * 20 + t * 3 + layer) -
        16 * t * Math.sin(a * 20 + t + layer * 4)
      )
    }
    c.beginPath()
    c.moveTo(0, 440)
    for (let x = 0; x <= w; x += 2) c.lineTo(x, ridge(x / w, 0))
    c.lineTo(w, 440)
    c.closePath()
    const fill = c.createLinearGradient(0, 130, 0, 425)
    fill.addColorStop(0, ['#d8f3ec', '#c3ebe2', '#b0e6d8'][layer])
    fill.addColorStop(1, '#ffffff')
    c.fillStyle = fill
    c.fill()
    for (let j = 0; j < 62; j++) {
      const t = j / 61
      c.beginPath()
      for (let x = 0; x <= w; x += 2) c.lineTo(x, ridge(x / w, t))
      c.lineWidth = 0.73
      c.strokeStyle = 'rgba(10,157,130,' + (0.14 + layer * 0.039) * (1 - t) ** 1.3 + ')'
      c.stroke()
    }
  }
  const veil = c.createLinearGradient(0, 0, w, 0)
  for (const [x, v] of [
    [0, 0.24],
    [0.16, 0.42],
    [0.36, 0.96],
    [0.61, 0.97],
    [0.84, 0.48],
    [1, 0.22],
  ])
    veil.addColorStop(x, 'rgba(251,254,253,' + v + ')')
  c.fillStyle = veil
  c.fillRect(0, 0, w, 440)
  const fade = c.createLinearGradient(0, 225, 0, 422)
  fade.addColorStop(0, 'rgba(255,255,255,0)')
  fade.addColorStop(1, 'white')
  c.fillStyle = fade
  c.fillRect(0, 225, w, 220)
}
export function Landscape() {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    const observer = new ResizeObserver(() => draw(el))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return <canvas aria-hidden="true" className="desk-landscape" ref={ref} />
}
