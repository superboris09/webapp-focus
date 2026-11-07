import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { motion } from 'framer-motion'
import { puppySchedule, type PuppyBeat } from './dashboardHub'

/** Eye line inside the 360-tall viewBox. The page measures the eye element itself. */
export const PUPPY_EYE_Y = 140

type PuppyCompanionProps = {
  focusId: string
  look: number
  reduced: boolean
  eyeRef?: Ref<SVGCircleElement>
}

export default function PuppyCompanion({ focusId, look, reduced, eyeRef }: PuppyCompanionProps) {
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
  const headRotate = facingCamera ? 0 : look
  const pupilX = facingCamera ? 0 : -1.6
  const pupilY = facingCamera ? 0 : Math.max(-2.1, Math.min(2.1, look * 0.11))
  const motionTime = reduced ? 0 : 0.28

  return (
    <div className="select-companion" aria-hidden="true" data-puppy-phase={phase}>
      <div className="puppy">
        <svg viewBox="0 0 300 360">
          <motion.ellipse
            cx="156"
            cy="318"
            rx="78"
            ry="13"
            fill="var(--ink)"
            animate={hopping ? { scaleX: [1, 0.7, 1], opacity: [0.16, 0.07, 0.16] } : { scaleX: 1, opacity: 0.16 }}
            transition={hopping ? loop : snap(reduced)}
            style={{ transformOrigin: '156px 318px', transformBox: 'fill-box' }}
          />
          <motion.g
            animate={hopping ? { y: [0, -22, 0] } : { y: 0 }}
            transition={hopping ? { ...loop, times: [0, 0.42, 1] } : snap(reduced)}
          >
            <motion.g
              style={{ transformOrigin: '228px 206px', transformBox: 'view-box' }}
              animate={hopping ? { rotate: [4, 16, 0, 4] } : { rotate: 4 }}
              transition={hopping ? loop : snap(reduced)}
            >
              <path
                d="M220 214c36-2 46-34 24-50"
                fill="none"
                stroke="var(--moss)"
                strokeWidth="12"
                strokeLinecap="round"
              />
            </motion.g>

            <ellipse cx="172" cy="228" rx="64" ry="50" fill="var(--paper-raised)" stroke="var(--ink)" strokeWidth="3" />
            <ellipse cx="160" cy="240" rx="24" ry="26" fill="var(--clay-wash)" />

            <motion.g
              animate={{ rotate: headRotate, scale: facingCamera ? 1.045 : 1 }}
              transition={spring(motionTime)}
              style={{ transformOrigin: '150px 188px', transformBox: 'view-box' }}
            >
              <Ear
                origin="124px 118px"
                hopping={hopping}
                perk={facingCamera}
                reduced={reduced}
                rest={0}
                perked={-8}
                flop={[-2, 8, -5, -2]}
              >
                <path
                  d="M124 116C98 78 58 112 70 150c6 20 34 16 48-8 4-8 8-16 6-26z"
                  fill="var(--clay)"
                  stroke="var(--ink)"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
              </Ear>
              <Ear
                origin="178px 112px"
                hopping={hopping}
                perk={facingCamera}
                reduced={reduced}
                rest={0}
                perked={8}
                flop={[2, -7, 5, 2]}
              >
                <path
                  d="M176 108c28-34 68-6 54 32-8 18-34 16-46-4-4-8-8-18-8-28z"
                  fill="var(--clay)"
                  stroke="var(--ink)"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
              </Ear>
              <circle cx="150" cy="146" r="54" fill="var(--paper-raised)" stroke="var(--ink)" strokeWidth="3" />
              <path
                d="M118 186c18 16 46 16 66-2"
                fill="none"
                stroke="var(--moss)"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <ellipse cx="112" cy="168" rx="28" ry="18" fill="var(--paper-raised)" stroke="var(--ink)" strokeWidth="3" />
              <ellipse cx="90" cy="164" rx="8" ry="6.5" fill="var(--clay)" />
              <path
                d="M100 176c8 10 22 10 32 0"
                fill="none"
                stroke="var(--ink)"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <Eye cx={128} cy={PUPPY_EYE_Y} pupilX={pupilX} pupilY={pupilY} duration={motionTime} eyeRef={eyeRef} />
              <Eye cx={162} cy={134} pupilX={pupilX} pupilY={pupilY} duration={motionTime} />
            </motion.g>

            <ellipse cx="148" cy="276" rx="16" ry="9" fill="var(--paper-raised)" stroke="var(--ink)" strokeWidth="3" />
            <ellipse cx="186" cy="280" rx="16" ry="9" fill="var(--paper-raised)" stroke="var(--ink)" strokeWidth="3" />
          </motion.g>
        </svg>
      </div>
    </div>
  )
}

const loop = { duration: 0.62, repeat: Infinity, ease: 'easeInOut' as const }

function snap(reduced: boolean) {
  return { duration: reduced ? 0 : 0.16, ease: 'easeOut' as const }
}

function spring(duration: number) {
  if (duration === 0) return { duration: 0 }
  return { type: 'spring' as const, stiffness: 280, damping: 22 }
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
      transition={hopping ? loop : snap(reduced)}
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
      <circle ref={eyeRef} cx={cx} cy={cy} r="7.4" fill="var(--paper-raised)" stroke="var(--ink)" strokeWidth="2" />
      <motion.g animate={{ x: pupilX, y: pupilY }} transition={spring(duration)}>
        <circle cx={cx} cy={cy} r="3.3" fill="var(--clay)" />
        <circle cx={cx + 1.2} cy={cy - 1.3} r="1.05" fill="var(--paper)" />
      </motion.g>
    </g>
  )
}
