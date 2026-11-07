import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { motion } from 'framer-motion'
import { puppySchedule, type PuppyBeat } from './dashboardHub'

type PuppyCompanionProps = {
  focusId: string
  look: number
  reduced: boolean
  pan: { x: number; y: number }
  eyeRef?: Ref<SVGCircleElement>
}

export default function PuppyCompanion({ focusId, look, reduced, pan, eyeRef }: PuppyCompanionProps) {
  const [phase, setPhase] = useState<PuppyBeat>(reduced ? 'track' : 'hop')
  const settledFocus = useRef(focusId)

  useLayoutEffect(() => {
    if (reduced) {
      setPhase('track')
      settledFocus.current = focusId
      return
    }
    if (settledFocus.current === focusId) {
      setPhase('hop')
      return
    }
    const timers: number[] = []
    for (const step of puppySchedule(false)) {
      if (step.at === 0) {
        setPhase(step.beat)
        continue
      }
      timers.push(
        window.setTimeout(() => {
          if (step.beat === 'hop') settledFocus.current = focusId
          setPhase(step.beat)
        }, step.at),
      )
    }
    return () => {
      for (const timer of timers) window.clearTimeout(timer)
    }
  }, [focusId, reduced])

  const hopping = phase === 'hop' && !reduced
  const facingCamera = phase === 'glance' && !reduced
  const headRotate = facingCamera ? 0 : look * 0.55
  const pupilX = facingCamera ? 0 : -7
  const pupilY = facingCamera ? 0 : Math.max(-5, Math.min(5, look * 0.22))
  const frame = facingCamera || reduced ? { x: 0, y: 0 } : pan
  const motionTime = reduced ? 0 : 0.45

  return (
    <motion.div
      className="select-hero"
      aria-hidden="true"
      data-puppy-phase={phase}
      animate={frame}
      transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 120, damping: 22, mass: 0.9 }}
    >
      <div className="puppy">
        <svg viewBox="0 0 880 1040" preserveAspectRatio="xMidYMid slice">
          <defs>
            <filter id="focus-portrait-grain" x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="4" stitchTiles="stitch" />
            </filter>
            <filter id="focus-portrait-shadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="22" stdDeviation="18" floodColor="#050403" floodOpacity="0.62" />
            </filter>
          </defs>
          <ellipse cx="520" cy="500" rx="340" ry="390" fill="#3a241c" />
          <ellipse cx="470" cy="450" rx="210" ry="230" fill="#6d4034" opacity="0.55" />
          <motion.g
            filter="url(#focus-portrait-shadow)"
            animate={
              hopping
                ? { scale: [1, 1.018, 1] }
                : { scale: facingCamera ? 1.025 : 1 }
            }
            transition={
              hopping
                ? { duration: 3.6, repeat: Infinity, ease: 'easeInOut' }
                : spring(motionTime)
            }
            style={{ transformOrigin: '470px 520px', transformBox: 'view-box' }}
          >
            <path
              d="M340 760c80-40 220-30 300 30 50 40 40 150-40 190-120 60-280 10-300-80-16-70-10-110 40-140z"
              fill="#f3eadf"
              stroke="#1c140f"
              strokeWidth="6"
              strokeLinejoin="round"
            />
            <path d="M430 820c30-28 110-18 140 16 22 28 8 70-36 86-62 22-130-10-140-48-8-28 6-36 36-54z" fill="#355646" />
            <motion.g
              animate={{ rotate: headRotate, scale: facingCamera ? 1.03 : 1 }}
              transition={spring(motionTime)}
              style={{ transformOrigin: '500px 620px', transformBox: 'view-box' }}
            >
              <ellipse cx="500" cy="640" rx="90" ry="54" fill="#e7d7c6" />
              <circle cx="500" cy="430" r="196" fill="#f4ece1" stroke="#1c140f" strokeWidth="7" />
              <Ear
                origin="250px 360px"
                hopping={hopping}
                perk={facingCamera}
                reduced={reduced}
                rest={0}
                perked={-6}
                flop={[-2, 3.5, -2]}
              >
                <path
                  d="M390 250C280 150 120 250 145 430c18 140 120 210 220 140 40-28 55-150 25-240-12-36-20-70 0-80z"
                  fill="#c98570"
                  stroke="#1c140f"
                  strokeWidth="6"
                  strokeLinejoin="round"
                />
                <path d="M360 290C290 230 190 310 210 430c12 70 70 90 120 40 18-18 20-110 30-180z" fill="#e7b5a4" />
              </Ear>
              <Ear
                origin="720px 340px"
                hopping={hopping}
                perk={facingCamera}
                reduced={reduced}
                rest={0}
                perked={6}
                flop={[2, -3.5, 2]}
              >
                <path
                  d="M610 240c110-40 250 40 230 210-14 130-130 200-230 120-40-32-40-160-20-250 8-36 8-70 20-80z"
                  fill="#c98570"
                  stroke="#1c140f"
                  strokeWidth="6"
                  strokeLinejoin="round"
                />
                <path d="M640 290c70-10 140 70 120 160-12 60-70 80-120 30-16-16-16-120 0-190z" fill="#e7b5a4" />
              </Ear>
              <ellipse cx="360" cy="510" rx="148" ry="88" fill="#f7f2e8" stroke="#1c140f" strokeWidth="6" />
              <ellipse cx="250" cy="488" rx="32" ry="24" fill="#8c3b22" />
              <path d="M275 538c44 38 112 32 158-12" fill="none" stroke="#1c140f" strokeWidth="4" strokeLinecap="round" />
              <Eye cx={410} cy={392} pupilX={pupilX} pupilY={pupilY} duration={motionTime} eyeRef={eyeRef} />
              <Eye cx={555} cy={378} pupilX={pupilX} pupilY={pupilY} duration={motionTime} />
            </motion.g>
            <ellipse cx="430" cy="980" rx="42" ry="20" fill="#f4ece1" stroke="#1c140f" strokeWidth="5" />
            <ellipse cx="560" cy="992" rx="42" ry="20" fill="#f4ece1" stroke="#1c140f" strokeWidth="5" />
          </motion.g>
          <rect width="880" height="1040" filter="url(#focus-portrait-grain)" opacity="0.16" style={{ mixBlendMode: 'multiply' }} />
        </svg>
      </div>
    </motion.div>
  )
}

const breath = { duration: 3.6, repeat: Infinity, ease: 'easeInOut' as const }

function spring(duration: number) {
  if (duration === 0) return { duration: 0 }
  return { type: 'spring' as const, stiffness: 220, damping: 24 }
}

function Ear({
  origin,
  hopping,
  perk,
  reduced,
  rest,
  perked,
  flop,
  children,
}: {
  origin: string
  hopping: boolean
  perk: boolean
  reduced: boolean
  rest: number
  perked: number
  flop: number[]
  children: ReactNode
}) {
  return (
    <motion.g
      style={{ transformOrigin: origin, transformBox: 'view-box' }}
      animate={hopping ? { rotate: flop } : { rotate: perk ? perked : rest }}
      transition={hopping ? breath : { duration: reduced ? 0 : 0.35 }}
    >
      {children}
    </motion.g>
  )
}

function Eye({
  cx,
  cy,
  pupilX,
  pupilY,
  duration,
  eyeRef,
}: {
  cx: number
  cy: number
  pupilX: number
  pupilY: number
  duration: number
  eyeRef?: Ref<SVGCircleElement>
}) {
  return (
    <g>
      <circle ref={eyeRef} cx={cx} cy={cy} r="34" fill="#f7f2e8" stroke="#1c140f" strokeWidth="4" />
      <motion.g animate={{ x: pupilX, y: pupilY }} transition={spring(duration)}>
        <circle cx={cx} cy={cy} r="14" fill="#8c3b22" />
        <circle cx={cx + 5} cy={cy - 6} r="4.5" fill="#fffaf4" />
      </motion.g>
    </g>
  )
}
