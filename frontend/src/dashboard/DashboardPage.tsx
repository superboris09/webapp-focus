import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { usePrefersReducedMotion } from '../public/usePrefersReducedMotion'
import SiteHeader from '../shell/SiteHeader'
import PuppyCompanion from './PuppyCompanion'
import {
  FEATURE_MENU,
  INITIAL_FEATURE_ID,
  POMODORO_ACTION,
  POMODORO_HREF,
  applyFeatureInput,
  heroPan,
  type FeatureResult,
} from './dashboardHub'

export default function DashboardPage() {
  const reduced = usePrefersReducedMotion()
  const navigate = useNavigate()
  const [focusId, setFocusId] = useState(INITIAL_FEATURE_ID)
  const [soonId, setSoonId] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [look, setLook] = useState(0)
  const optionRefs = useRef(new Map<string, HTMLButtonElement>())
  const eyeRef = useRef<SVGCircleElement>(null)
  const noticeTimer = useRef<number | null>(null)

  useEffect(() => {
    const node = optionRefs.current.get(focusId)
    if (!node || document.activeElement === node) return
    node.focus({ preventScroll: true })
  }, [focusId])

  useEffect(
    () => () => {
      if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current)
    },
    [],
  )

  useLayoutEffect(() => {
    const measure = () => {
      const row = optionRefs.current.get(focusId)
      const eye = eyeRef.current
      if (!row || !eye) return
      const rowBox = row.getBoundingClientRect()
      const eyeBox = eye.getBoundingClientRect()
      const delta = rowBox.top + rowBox.height / 2 - (eyeBox.top + eyeBox.height / 2)
      const next = Math.max(-20, Math.min(22, delta / 7))
      setLook((current) => (Math.abs(current - next) < 0.4 ? current : next))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [focusId])

  const announceSoon = (id: string) => {
    const label = FEATURE_MENU.find((item) => item.id === id)?.label ?? 'This feature'
    setNotice('')
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(`${label} is coming soon.`), 40)
  }

  const run = (result: FeatureResult) => {
    const moved = result.focusId !== focusId
    setFocusId(result.focusId)
    if (result.navigateTo) {
      setSoonId(null)
      navigate(result.navigateTo)
      return
    }
    if (result.soon) {
      setSoonId(result.focusId)
      announceSoon(result.focusId)
      return
    }
    if (moved) setSoonId(null)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    run(applyFeatureInput(focusId, { type: 'key', key: event.key }))
  }

  return (
    <>
      <SiteHeader />
      <main className="dashboard">
        <p id="feature-menu-help" className="sr-only">
          Use the up and down arrow keys to move. Enter opens the selected feature. Locked features are coming later.
        </p>
        <div className="select-stage">
          <PuppyCompanion
            focusId={focusId}
            look={look}
            reduced={reduced}
            pan={heroPan(focusId, reduced)}
            eyeRef={eyeRef}
          />
          <div className="select-lockup">
            <p className="select-kicker">A paper hour</p>
            <h1 className="select-title">Focus</h1>
            <p className="select-subtitle">Stay with one quiet hour.</p>
            <div
              className="select-menu"
              role="listbox"
              aria-label="Features"
              aria-describedby="feature-menu-help"
              aria-orientation="vertical"
              onKeyDown={onKeyDown}
            >
              {FEATURE_MENU.map((item, index) => {
                const focused = item.id === focusId
                const locked = !item.available
                return (
                  <motion.div
                    key={item.id}
                    role="presentation"
                    initial={reduced ? false : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={
                      reduced
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 420, damping: 30, delay: index * 0.045 }
                    }
                  >
                    <motion.button
                      id={`feature-option-${item.id}`}
                      type="button"
                      role="option"
                      className={optionClass(focused, locked)}
                      aria-selected={focused}
                      aria-disabled={locked || undefined}
                      tabIndex={focused ? 0 : -1}
                      ref={(node) => {
                        if (node) optionRefs.current.set(item.id, node)
                        else optionRefs.current.delete(item.id)
                      }}
                      animate={{ y: focused && !reduced ? -6 : 0 }}
                      transition={
                        reduced
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 640, damping: 22, mass: 0.45 }
                      }
                      onMouseEnter={() => run(applyFeatureInput(focusId, { type: 'hover', id: item.id }))}
                      onFocus={() => {
                        if (item.id !== focusId) run(applyFeatureInput(focusId, { type: 'hover', id: item.id }))
                      }}
                      onClick={() => run(applyFeatureInput(item.id, { type: 'key', key: 'Enter' }))}
                    >
                      <span className="select-mark" aria-hidden="true" />
                      <span className="select-label">{item.label}</span>
                      <CursorStar focused={focused} reduced={reduced} />
                      {item.available ? (
                        <span className="sr-only">
                          . {item.href === POMODORO_HREF ? POMODORO_ACTION : `Open ${item.label}`}
                        </span>
                      ) : null}
                      {locked ? <span className="sr-only">, coming later</span> : null}
                      {soonId === item.id ? (
                        <span className="select-soon" aria-hidden="true">
                          soon
                        </span>
                      ) : null}
                    </motion.button>
                  </motion.div>
                )
              })}
            </div>
            <p className="select-prompt">
              <span>[Enter]</span> Select
            </p>
          </div>
        </div>
        <p className="sr-only" role="status">
          {notice}
        </p>
      </main>
    </>
  )
}

function CursorStar({ focused, reduced }: { focused: boolean; reduced: boolean }) {
  return (
    <motion.span
      className="select-star"
      aria-hidden="true"
      animate={{ opacity: focused ? 1 : 0, scale: focused ? 1 : 0.4 }}
      transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 18 }}
    >
      <svg viewBox="0 0 16 16">
        <path d="M8 0.4 9.15 6.85 15.6 8 9.15 9.15 8 15.6 6.85 9.15 0.4 8 6.85 6.85 Z" />
      </svg>
    </motion.span>
  )
}

function optionClass(focused: boolean, locked: boolean) {
  const names = ['select-option']
  if (focused) names.push('is-focused')
  if (locked) names.push('is-locked')
  return names.join(' ')
}
