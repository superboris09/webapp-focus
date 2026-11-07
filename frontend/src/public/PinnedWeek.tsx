import { useRef } from 'react'
import { useScroll } from 'framer-motion'
import SplitScrollText from './SplitScrollText'
import { usePrefersReducedMotion } from './usePrefersReducedMotion'
import { useScrollProgress } from './useScrollProgress'

const days = [
  { name: 'Mon', subject: 'Algebra', level: 'Hard', minutes: '90 min', lag: '36px' },
  { name: 'Tue', subject: 'Biology', level: 'Medium', minutes: '60 min', lag: '28px' },
  { name: 'Wed', subject: 'History', level: 'Easy', minutes: '45 min', lag: '20px' },
  { name: 'Thu', subject: 'Chemistry', level: 'Medium', minutes: '60 min', lag: '16px' },
  { name: 'Fri', subject: 'Essay', level: 'Easy', minutes: '45 min', lag: '12px' },
  { name: 'Sat', subject: 'Review', level: 'Easy', minutes: '30 min', lag: '8px' },
  { name: 'Sun', subject: 'Open', level: 'Buffer', minutes: 'Rest', lag: '0px' },
]

export default function PinnedWeek() {
  const stageRef = useRef<HTMLElement>(null)
  const reduced = usePrefersReducedMotion()
  useScrollProgress(stageRef, 'pin')
  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ['start start', 'end end'],
  })

  return (
    <section className="pin-stage" ref={stageRef} aria-labelledby="week-picture-title">
      <div className="pin-sticky">
        <div className="pin-copy">
          <p className="kicker">Picture of an accepted week</p>
          <SplitScrollText
            as="h2"
            id="week-picture-title"
            text="Algebra is the only hard subject."
            progress={scrollYProgress}
            from={0.55}
            to={1}
          />
          <p>
            The other days stay lighter. The open band is the three-hour buffer.
            {reduced ? '' : ' Scroll back up and the week returns to where it started.'}
          </p>
        </div>
        <div className="week-sheet" aria-label="Sample week">
          <ol className="week">
            {days.map((day) => (
              <li
                className={`day day-${day.level.toLowerCase()}`}
                key={day.name}
                style={{ ['--lag' as string]: day.lag }}
              >
                <span className="day-name">{day.name}</span>
                <span className="day-subject">{day.subject}</span>
                <span className="day-level">{day.level}</span>
                <span className="day-minutes">{day.minutes}</span>
              </li>
            ))}
          </ol>
          <p className="buffer-band">
            <span>3 hours left open</span>
            <span>Buffer on every day</span>
          </p>
        </div>
      </div>
    </section>
  )
}
