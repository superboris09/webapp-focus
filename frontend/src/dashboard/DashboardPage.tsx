import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ownerForSave } from '../device/owner'
import { readPresence } from '../device/presence'
import { usePrefersReducedMotion } from '../public/usePrefersReducedMotion'
import { fetchWeek } from '../reflection/client'
import { loadReflectionNudge, type NudgeDecision } from '../reflection/nudge'
import { writeDismissedWeek } from '../reflection/guestStore'
import { useI18n } from '../i18n'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import '../reflection/reflection.css'
import PuppyCompanion from './PuppyCompanion'
import {
  FEATURE_MENU,
  INITIAL_FEATURE_ID,
  featureAction,
  featureLabel,
  applyFeatureInput,
  heroPan,
  type FeatureResult,
} from './dashboardHub'

export default function DashboardPage() {
  const { t } = useI18n()
  const reduced = usePrefersReducedMotion()
  const navigate = useNavigate()
  const [focusId, setFocusId] = useState(INITIAL_FEATURE_ID)
  const [soonId, setSoonId] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [nudge, setNudge] = useState<NudgeDecision | null>(null)
  const [nudgeNote, setNudgeNote] = useState('')
  const [look, setLook] = useState(0)
  const optionRefs = useRef(new Map<string, HTMLButtonElement>())
  const eyeRef = useRef<SVGCircleElement>(null)
  const noticeTimer = useRef<number | null>(null)

  useEffect(() => {
    let active = true
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    void readPresence(localStorage).then((presence) =>
      loadReflectionNudge({
        nowMs: Date.now(),
        timeZone,
        storage: localStorage,
        readMode: async () => presence.mode,
        userId: presence.userId,
        savedOnAccount: async (weekStart, zone) => {
          const loaded = await fetchWeek(weekStart, zone)
          if (!loaded.ok) return null
          return loaded.summary.reflection !== null
        },
      }),
    ).then((next) => {
      if (active) setNudge(next)
    })
    return () => {
      active = false
    }
  }, [])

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
    const item = FEATURE_MENU.find((entry) => entry.id === id)
    const label = item ? featureLabel(item.id, item.label) : t('dashboard.thisFeature')
    setNotice('')
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(t('dashboard.comingSoonNotice', { label })), 40)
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
          {t('dashboard.help')}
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
            <p className="select-kicker">{t('dashboard.kicker')}</p>
            <h1 className="select-title">{t('dashboard.title')}</h1>
            <p className="select-subtitle">{t('dashboard.subtitle')}</p>
            {nudge?.show ? (
              <div className="reflection-nudge">
                <p>{t('dashboard.reflectionOpen')}</p>
                <button
                  type="button"
                  onClick={() => {
                    void readPresence(localStorage).then((presence) => {
                      const owner = ownerForSave(presence.mode, presence.userId)
                      const wrote = owner ? writeDismissedWeek(localStorage, nudge.weekStart, owner) : { ok: false as const }
                      setNudge({ ...nudge, show: false })
                      if (!wrote.ok) setNudgeNote(t('dashboard.nudgeStorage'))
                    })
                  }}
                >
                  {t('dashboard.notNow')}
                </button>
              </div>
            ) : null}
            {nudgeNote ? <p className="reflection-nudge">{nudgeNote}</p> : null}
            <div
              className="select-menu"
              role="listbox"
              aria-label={t('dashboard.features')}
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
                      <span className="select-label">{featureLabel(item.id, item.label)}</span>
                      <CursorStar focused={focused} reduced={reduced} />
                      {item.available ? <span className="sr-only">. {featureAction({ ...item, label: featureLabel(item.id, item.label) })}</span> : null}
                      {locked ? <span className="sr-only">{t('dashboard.comingLater')}</span> : null}
                      {item.id === 'reflection' && nudge?.show ? <span className="select-badge">{t('dashboard.thisWeek')}</span> : null}
                      {soonId === item.id ? (
                        <span className="select-soon" aria-hidden="true">
                          {t('dashboard.soon')}
                        </span>
                      ) : null}
                    </motion.button>
                  </motion.div>
                )
              })}
            </div>
            <p className="select-prompt">
              <span>[Enter]</span> {t('dashboard.select')}
            </p>
          </div>
        </div>
        <p className="sr-only" role="status">
          {notice}
        </p>
      </main>
      <SiteFooter />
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
