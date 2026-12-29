import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { readPresence, viewerFor } from '../device'
import { useFocusTimer } from '../focus/FocusTimerProvider'
import { useI18n } from '../i18n'
import { t } from '../i18n/translate'
import { usePrefersReducedMotion } from '../public/usePrefersReducedMotion'
import { bringInSettings, importGuestSettings, loadSettingsForImport, persistSettings, settingsWaitingToImport } from './actions'
import { fetchSettings, saveSettings } from './client'
import { clearGuestSettings, readExtendRequest, readGuestSettings, readOwnedSettings, readPublishedRun, writeExtendRequest, writePublishedRun, CLAIM_STORAGE_KEY, EXTEND_STORAGE_KEY, RUN_STORAGE_KEY } from './guestStore'
import {
  DEFAULT_SETTINGS,
  storageLabel,
  withLead,
  type LeadMinute,
  type Settings,
} from './model'
import { askNotificationPermission, readNotificationPermission, showBackgroundNotice } from './notify'
import {
  claimFresh,
  evaluateTransition,
  idleClock,
  nextCheckDelay,
  presentationFor,
  readClaims,
  shouldAskNotificationPermission,
  type Notice,
  type RunClock,
} from './schedule'
import { SettingsPanel } from './SettingsPanel'
import { playSoftChime } from './sound'
import { TransitionToastRegion } from './TransitionToast'
import { reduceToasts, type Toast } from './toasts'
import './transition.css'

const EXTEND_SECONDS = 5 * 60

type TransitionUi = {
  openSettings: () => void
}

const TransitionUiContext = createContext<TransitionUi | null>(null)

export function useTransitionUi(): TransitionUi {
  const value = useContext(TransitionUiContext)
  if (!value) throw new Error('Heads-up settings are not available here')
  return value
}

/** Lets the timer page open without heads-up settings when that provider fails. */
export function TransitionFallbackProvider({ children }: { children: ReactNode }) {
  return <TransitionUiContext.Provider value={{ openSettings: () => {} }}>{children}</TransitionUiContext.Provider>
}

export function TransitionProvider({ children }: { children: ReactNode }) {
  const { language } = useI18n()
  const timer = useFocusTimer()
  const reduced = usePrefersReducedMotion()
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [mode, setMode] = useState<'student' | 'guest' | 'offline'>('guest')
  const [label, setLabel] = useState(() => storageLabel('guest'))
  const [ready, setReady] = useState(false)
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [settingsWaiting, setSettingsWaiting] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const settingsRef = useRef(settings)
  const timerRef = useRef(timer)
  const modeRef = useRef(mode)
  const userIdRef = useRef<string | null>(null)
  const openRef = useRef(open)
  const ownerId = useMemo(readTabId, [])
  const seenExtend = useRef('')
  const readyRef = useRef(false)
  const { pathname } = useLocation()
  settingsRef.current = settings
  timerRef.current = timer
  modeRef.current = mode
  openRef.current = open
  toastBridge.setToast = setToasts

  const openSettings = useCallback(() => setOpen(true), [])
  const ui = useMemo(() => ({ openSettings }), [openSettings])

  useEffect(() => {
    let active = true
    void (async () => {
      const presence = await readPresence(localStorage)
      if (!active) return
      userIdRef.current = presence.userId
      const nextMode = presence.mode
      const viewer = viewerFor(presence)
      const guest = readGuestSettings(localStorage, viewer)
      if (nextMode !== 'student' || !presence.userId) {
        if (modeRef.current === nextMode && readyRef.current) return
        setMode(nextMode)
        setSettings(guest ?? DEFAULT_SETTINGS)
        setLabel(storageLabel(nextMode))
        readyRef.current = true
        setReady(true)
        return
      }
      if (modeRef.current === 'student' && readyRef.current && !guest) return
      const remote = await fetchSettings()
      if (!active) return
      if (!remote.ok) {
        setMode('offline')
        setSettings(guest ?? settingsRef.current)
        setLabel(storageLabel('offline'))
        readyRef.current = true
        setReady(true)
        return
      }
      const owned = readOwnedSettings(localStorage).find(
        (copy) => copy.owner?.kind === 'account' && copy.owner.id === presence.userId,
      )
      const imported = owned
        ? await importGuestSettings(owned.settings, remote.settings, saveSettings)
        : { imported: false, settings: remote.settings, keepGuest: false }
      if (!active) return
      if (imported.keepGuest) {
        setMode('offline')
        setLabel(storageLabel('offline'))
      } else {
        if (owned?.owner && imported.imported) clearGuestSettings(localStorage, owned.owner)
        setMode('student')
        setLabel(storageLabel('student'))
      }
      setSettings(imported.settings)
      setSettingsWaiting(settingsWaitingToImport(localStorage))
      readyRef.current = true
      setReady(true)
    })()
    return () => {
      active = false
    }
  }, [pathname])

  const commit = useCallback(async (next: Settings) => {
    const stamped = { ...next, updatedAt: new Date().toISOString() }
    setSettings(stamped)
    const result = await persistSettings({
      mode: modeRef.current,
      settings: stamped,
      storage: localStorage,
      userId: userIdRef.current,
      save: saveSettings,
    })
    setSettings(result.settings)
    setLabel(result.label)
    setNotice(result.ok ? '' : result.label)
    if (modeRef.current === 'student' && result.label !== storageLabel('student')) setMode('offline')
  }, [])

  useEffect(() => {
    setLabel(storageLabel(mode))
  }, [language, mode])

  const onLead = (lead: LeadMinute, on: boolean) => {
    const next = withLead(settings, lead, on)
    if (!next) {
      setNotice(t('transition.keepLead'))
      return
    }
    setNotice('')
    void commit(next)
  }

  const onBackground = async (on: boolean) => {
    if (!on) {
      setNotice('')
      await commit({ ...settings, backgroundNotifications: false })
      return
    }
    const permission = readNotificationPermission()
    if (permission === 'granted') {
      setNotice('')
      await commit({ ...settings, backgroundNotifications: true })
      return
    }
    if (!shouldAskNotificationPermission({ userTurnedOn: true, permission })) {
      setNotice(permission === 'unsupported' ? t('transition.cannotNotify') : t('transition.blocked'))
      return
    }
    const asked = await askNotificationPermission()
    if (asked !== 'granted') {
      setNotice(t('transition.allowNotify'))
      return
    }
    setNotice('')
    await commit({ ...settings, backgroundNotifications: true })
  }

  useEffect(() => {
    if (!ready) return
    const clock = clockFromTimer(timer)
    if (clock.phase === 'idle') writePublishedRun(localStorage, ownerId, null)
    else {
      writePublishedRun(localStorage, ownerId, {
        ownerId,
        clock,
        canExtend: timer.canExtend,
        updatedAt: Date.now(),
      })
    }
  }, [ready, ownerId, timer.runId, timer.phase, timer.deadlineMs, timer.extendGeneration, timer.mode, timer.canExtend])

  useEffect(() => {
    if (!ready) return
    let timerId = 0
    let stopped = false

    const tick = () => {
      if (stopped) return
      const now = Date.now()
      setToasts((current) => {
        const next = reduceToasts(current, { type: 'expire', nowMs: now }).toasts
        return next.length === current.length ? current : next
      })
      const chosen = chooseClock(ownerId, timerRef.current)
      if (chosen.clock.phase === 'idle' || chosen.clock.phase === 'paused') {
        setToasts((current) => (current.length === 0 ? current : []))
      } else {
        const currentSettings = settingsRef.current
        let claims: Record<string, number> = {}
        try {
          claims = readClaims(localStorage.getItem(CLAIM_STORAGE_KEY), now)
        } catch {
          claims = {}
        }
        const result = evaluateTransition(chosen.clock, currentSettings, now, claims)
        const hidden = document.visibilityState === 'hidden'
        const plan = presentationFor({
          visibility: hidden ? 'hidden' : 'visible',
          soundEnabled: currentSettings.sound,
          backgroundEnabled: currentSettings.backgroundNotifications,
          permission: readNotificationPermission(),
        })
        if (result.show && (plan.toast || plan.notification)) void presentNotice(result.claimIds, result.show, plan, now)
      }
      const delay = nextCheckDelay(
        chosen.clock,
        settingsRef.current.leadMinutes,
        now,
        document.visibilityState === 'hidden',
      )
      timerId = window.setTimeout(tick, delay)
    }

    tick()
    const onVisible = () => {
      window.clearTimeout(timerId)
      tick()
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key !== RUN_STORAGE_KEY && event.key !== CLAIM_STORAGE_KEY && event.key !== EXTEND_STORAGE_KEY) return
      if (event.key === EXTEND_STORAGE_KEY) {
        const request = readExtendRequest(event.newValue)
        const current = timerRef.current
        if (request && request.nonce !== seenExtend.current && request.runId === current.runId && current.phase === 'running') {
          seenExtend.current = request.nonce
          current.extend(EXTEND_SECONDS)
        }
      }
      window.clearTimeout(timerId)
      tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('storage', onStorage)
    return () => {
      stopped = true
      window.clearTimeout(timerId)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('storage', onStorage)
    }
  }, [
    ready,
    ownerId,
    timer.runId,
    timer.phase,
    timer.deadlineMs,
    timer.extendGeneration,
    timer.mode,
    settings.enabled,
    settings.sound,
    settings.backgroundNotifications,
    settings.leadMinutes,
  ])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (openRef.current) {
        setOpen(false)
        return
      }
      setToasts((current) => reduceToasts(current, { type: 'escape' }).toasts)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const dismiss = (id: string) => {
    setToasts((current) => reduceToasts(current, { type: 'dismiss', id }).toasts)
  }

  const onExtend = (id: string) => {
    const toast = toasts.find((item) => item.id === id)
    if (!toast) return
    const current = timerRef.current
    if (current.runId === toast.runId) {
      if (current.extend(EXTEND_SECONDS)) dismiss(id)
      return
    }
    const nonce = crypto.randomUUID()
    seenExtend.current = nonce
    writeExtendRequest(localStorage, { runId: toast.runId, at: Date.now(), nonce })
    dismiss(id)
  }

  return (
    <TransitionUiContext.Provider value={ui}>
      {children}
      <TransitionToastRegion
        toasts={toasts.map((toast) => ({
          ...toast,
          canExtend: toast.canExtend && (timer.runId !== toast.runId || timer.canExtend),
        }))}
        reduced={reduced}
        onDismiss={dismiss}
        onExtend={onExtend}
        onSettings={openSettings}
      />
      {open ? (
        <SettingsPanel
          settings={settings}
          label={label}
          notice={notice}
          onClose={() => setOpen(false)}
          onEnabled={(enabled) => {
            setNotice('')
            void commit({ ...settings, enabled })
          }}
          onLead={onLead}
          onSound={(sound) => {
            setNotice('')
            void commit({ ...settings, sound })
          }}
          onBackground={(on) => {
            void onBackground(on)
          }}
          onImport={
            settingsWaiting
              ? () => {
                  void (async () => {
                    const remote = await loadSettingsForImport(fetchSettings)
                    if (!remote.ok) {
                      setNotice(t('transition.importFailed'))
                      setSettingsWaiting(true)
                      return
                    }
                    const brought = await bringInSettings(localStorage, remote.settings, saveSettings)
                    setSettings(brought.settings)
                    setSettingsWaiting(brought.waiting)
                    if (brought.imported) setLabel(storageLabel('student'))
                  })()
                }
              : undefined
          }
        />
      ) : null}
    </TransitionUiContext.Provider>
  )
}

function clockFromTimer(timer: ReturnType<typeof useFocusTimer>): RunClock {
  if (timer.runId.length === 0) return { ...idleClock(), mode: timer.mode }
  return {
    runId: timer.runId,
    mode: timer.mode,
    phase: timer.phase,
    deadlineMs: timer.phase === 'running' ? timer.deadlineMs : null,
    pausedRemaining: timer.phase === 'paused' ? timer.remaining : null,
    extendGeneration: timer.extendGeneration,
    finishReason: timer.phase === 'finished' ? 'completed' : null,
  }
}

function chooseClock(ownerId: string, timer: ReturnType<typeof useFocusTimer>): { clock: RunClock } {
  const local = clockFromTimer(timer)
  if (local.phase === 'running' || local.phase === 'finished' || (local.phase === 'paused' && local.runId.length > 0)) {
    return { clock: local }
  }
  try {
    const published = readPublishedRun(localStorage.getItem(RUN_STORAGE_KEY))
    if (
      published &&
      published.ownerId !== ownerId &&
      (published.clock.phase === 'running' || published.clock.phase === 'finished')
    ) {
      return { clock: published.clock }
    }
  } catch {
    /* keep the local clock */
  }
  return { clock: local }
}

async function presentNotice(
  claimIds: readonly string[],
  show: Notice,
  plan: { toast: boolean; sound: boolean; notification: boolean },
  now: number,
): Promise<void> {
  const apply = (): boolean => {
    let current: Record<string, number> = {}
    try {
      current = readClaims(localStorage.getItem(CLAIM_STORAGE_KEY), now)
    } catch {
      return false
    }
    if (plan.toast) {
      const claimed = claimFresh(current, claimIds, now)
      try {
        localStorage.setItem(CLAIM_STORAGE_KEY, JSON.stringify(claimed.claims))
      } catch {
        return false
      }
      return claimed.fresh.includes(show.id)
    }
    if (plan.notification) {
      const notifyId = `notify:${show.id}`
      const claimed = claimFresh(current, [notifyId], now)
      try {
        localStorage.setItem(CLAIM_STORAGE_KEY, JSON.stringify(claimed.claims))
      } catch {
        return false
      }
      if (claimed.fresh.includes(notifyId)) showBackgroundNotice(notifyId, show.message)
    }
    return false
  }

  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  const shown = locks ? await locks.request('focus-transition-warning-claims', async () => apply()) : apply()
  if (!shown) return
  toastBridge.setToast((current) => reduceToasts(current, { type: 'push', notice: show, nowMs: now }).toasts)
  if (plan.sound) playSoftChime()
}

/**
 * presentNotice runs outside the render, so the toast setter is published here
 * for the one mounted provider. A second provider would replace it; the app mounts one.
 */
const toastBridge: { setToast: (update: (current: Toast[]) => Toast[]) => void } = {
  setToast: () => {},
}

function readTabId(): string {
  const key = 'focus-transition-tab'
  try {
    const existing = sessionStorage.getItem(key)
    if (existing) return existing
    const next = crypto.randomUUID()
    sessionStorage.setItem(key, next)
    return next
  } catch {
    return crypto.randomUUID()
  }
}
