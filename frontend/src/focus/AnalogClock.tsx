type AnalogClockProps = {
  remaining: number
  duration: number
  mode?: 'work' | 'pause'
}

function polar(index: number, count: number, radius: number) {
  const angle = (index / count) * Math.PI * 2 - Math.PI / 2
  return {
    x: 100 + Math.cos(angle) * radius,
    y: 100 + Math.sin(angle) * radius,
  }
}

export default function AnalogClock({ remaining, duration, mode = 'work' }: AnalogClockProps) {
  const safe = Math.max(0, remaining)
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  const hourAngle = (((hours % 12) + minutes / 60 + seconds / 3600) / 12) * 360
  const minuteAngle = ((minutes + seconds / 60) / 60) * 360
  const secondAngle = (seconds / 60) * 360
  const ratio = duration > 0 ? Math.min(1, Math.max(0, safe / duration)) : 0
  const ring = 90
  const circumference = 2 * Math.PI * ring
  const ticks = Array.from({ length: 60 }, (_, index) => {
    const major = index % 5 === 0
    const inner = polar(index, 60, major ? 72 : 79)
    const outer = polar(index, 60, 86)
    return { index, major, inner, outer }
  })
  const numerals = [12, 3, 6, 9].map((label, index) => ({
    label,
    ...polar(index, 4, 56),
  }))

  return (
    <svg className="analog-clock" data-mode={mode} viewBox="0 0 200 200" aria-hidden="true">
      <circle className="analog-face" cx="100" cy="100" r="97" />
      <circle className="analog-wash" cx="100" cy="100" r="70" />
      <circle className="analog-track" cx="100" cy="100" r={ring} />
      <circle
        className="analog-progress"
        cx="100"
        cy="100"
        r={ring}
        strokeDasharray={`${circumference * ratio} ${circumference}`}
        transform="rotate(-90 100 100)"
      />
      {ticks.map((tick) => (
        <line
          key={tick.index}
          className={tick.major ? 'analog-tick analog-tick-major' : 'analog-tick'}
          x1={tick.inner.x}
          y1={tick.inner.y}
          x2={tick.outer.x}
          y2={tick.outer.y}
        />
      ))}
      {numerals.map((mark) => (
        <text key={mark.label} className="analog-numeral" x={mark.x} y={mark.y}>
          {mark.label}
        </text>
      ))}
      <line className="analog-hand analog-hour" x1="100" y1="108" x2="100" y2="58" transform={`rotate(${hourAngle} 100 100)`} />
      <line className="analog-hand analog-minute" x1="100" y1="112" x2="100" y2="42" transform={`rotate(${minuteAngle} 100 100)`} />
      <line className="analog-hand analog-second" x1="100" y1="118" x2="100" y2="34" transform={`rotate(${secondAngle} 100 100)`} />
      <circle className="analog-hub" cx="100" cy="100" r="4.5" />
    </svg>
  )
}
