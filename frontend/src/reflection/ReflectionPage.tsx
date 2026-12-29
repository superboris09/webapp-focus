import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { ownerForSave, readPresence, signedOutForCertain, viewerFor, type Viewer } from '../device'
import { mapUserFacingMessage, useI18n } from '../i18n'
import { returnQuery } from '../identity/returnPath'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import {
  accountSaveBody,
  bringInReflections,
  importableReflections,
  persistReflection,
  reflectionCanSave,
} from './actions'
import { fetchWeek, saveReflection } from './client'
import { MAX_TEXT_LENGTH, type WeekSummary } from './domain'
import { clearDraft, readDraft, readGuestReflection, writeDraft } from './guestStore'
import {
  buildLocalSummary,
  ensureReflectionsImported,
  loadVisitFocus,
  taskChoices,
} from './localSummary'
import {
  chooseForm,
  formFromReflection,
  sameForm,
  toggleFocusTask,
  tryNextChips,
  wasHardChips,
  wentWellChips,
  type FormFields,
} from './present'
import ReflectionPrompt from './ReflectionPrompt'
import { addCivilDays, currentWeekStart, isMondayDate } from './week'
import { PerformanceBlock, WeekSections } from './WeekSummaryView'
import './reflection.css'

export default function ReflectionPage() {
  const { t, formatIsoDate } = useI18n()
  const [params, setParams] = useSearchParams()
  const [timeZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')
  const current = currentWeekStart(Date.now(), timeZone) ?? '2026-11-16'
  const requested = params.get('week')
  const picked = requested && isMondayDate(requested) ? requested : current
  const weekStart = picked > current ? current : picked
  const weekEnd = addCivilDays(weekStart, 6) ?? weekStart
  const isCurrent = weekStart >= current

  const [phase, setPhase] = useState<'loading' | 'ready'>('loading')
  const [mode, setMode] = useState<'student' | 'guest' | 'offline'>('guest')
  const [guestAccount, setGuestAccount] = useState(false)
  const [summary, setSummary] = useState<WeekSummary | null>(null)
  const [form, setForm] = useState<FormFields>({ wentWell: '', wasHard: '', tryNext: '', focusTaskIds: [] })
  const userIdRef = useRef<string | null>(null)
  const [problem, setProblem] = useState('')
  const [status, setStatus] = useState('')
  const [draftProblem, setDraftProblem] = useState('')
  const [importNote, setImportNote] = useState('')
  const [guestCount, setGuestCount] = useState(0)
  const importingGuest = useRef(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const formRef = useRef(form)
  const dirty = useRef(false)
  const generation = useRef(0)
  formRef.current = form

  useEffect(() => {
    if (params.get('week') === weekStart) return
    setParams({ week: weekStart }, { replace: true })
  }, [params, setParams, weekStart])

  useEffect(() => {
    const token = generation.current + 1
    generation.current = token
    dirty.current = false
    let active = true
    setPhase('loading')
    setProblem('')
    setStatus('')
    void (async () => {
      const [presence, focus] = await Promise.all([readPresence(localStorage), loadVisitFocus()])
      if (!active || token !== generation.current) return
      const nextMode = presence.mode
      userIdRef.current = presence.userId
      setGuestAccount(presence.mode === 'student' && presence.guest === true)
      const viewer: Viewer = viewerFor(presence)
      const notesReason = nextMode === 'guest' ? 'guest' : 'unavailable'
      const local = buildLocalSummary(weekStart, timeZone, notesReason, focus, viewer)
      if (nextMode !== 'student' || !presence.userId) {
        setMode(nextMode === 'student' ? 'offline' : nextMode)
        setSummary(local)
        if (!dirty.current) {
          const device = readGuestReflection(localStorage, weekStart, viewer)
          const draft = readDraft(localStorage, weekStart, viewer)
          setForm(chooseForm(draft, null, formFromReflection(device), true))
          setSaved(device !== null && draft === null)
        }
        setPhase('ready')
        return
      }

      const note = await ensureReflectionsImported(timeZone, presence.userId)
      if (!active || token !== generation.current) return
      if (note) setImportNote(note)
      setGuestCount(importableReflections(localStorage).length)
      const loaded = await fetchWeek(weekStart, timeZone)
      if (!active || token !== generation.current) return
      let shown = viewer
      if (!loaded.ok) {
        if (loaded.status === 401 && (await signedOutForCertain(localStorage))) {
          shown = 'guest'
          setMode('guest')
          userIdRef.current = null
          setSummary(buildLocalSummary(weekStart, timeZone, 'guest', focus, 'guest'))
        } else {
          setMode('offline')
          setSummary(local)
          setProblem(
            loaded.status === 401
              ? t('reflection.accountUnreachable')
              : loaded.message || t('reflection.loadFailed'),
          )
        }
      } else {
        setMode('student')
        setSummary(loaded.summary)
        setProblem('')
      }
      if (!dirty.current && token === generation.current) {
        const serverForm = loaded.ok ? formFromReflection(loaded.summary.reflection) : null
        const device = readGuestReflection(localStorage, weekStart, shown)
        const draft = readDraft(localStorage, weekStart, shown)
        const deviceForm = formFromReflection(device)
        const deviceIsNewer = Boolean(
          device && loaded.ok && loaded.summary.reflection && device.updatedAt > loaded.summary.reflection.updatedAt,
        )
        setForm(chooseForm(draft, serverForm, deviceForm, deviceIsNewer || !loaded.ok))
        setSaved(Boolean(serverForm) && draft === null && !(device && deviceIsNewer))
      }
      if (active) setPhase('ready')
    })()

    return () => {
      active = false
    }
  }, [timeZone, weekStart])

  const edit = (next: FormFields) => {
    dirty.current = true
    formRef.current = next
    setForm(next)
    setSaved(false)
    const owner = ownerForSave(mode, userIdRef.current)
    const wrote = owner ? writeDraft(localStorage, weekStart, next, owner) : { ok: false as const }
    setDraftProblem(wrote.ok ? '' : t('reflection.draftFailed'))
  }

  const onSubmit = async () => {
    if (!reflectionCanSave(phase)) return
    const snapshot = formRef.current
    if (
      [...snapshot.wentWell].length > MAX_TEXT_LENGTH ||
      [...snapshot.wasHard].length > MAX_TEXT_LENGTH ||
      [...snapshot.tryNext].length > MAX_TEXT_LENGTH
    ) {
      setProblem(t('reflection.textTooLong'))
      return
    }
    setSaving(true)
    setProblem('')
    const result = await persistReflection({
      mode,
      weekStart,
      timeZone,
      form: snapshot,
      storage: localStorage,
      nowIso: new Date().toISOString(),
      userId: userIdRef.current,
    })
    setSaving(false)
    if (!result.ok) {
      setProblem(result.message)
      return
    }
    if (!sameForm(formRef.current, snapshot)) {
      setStatus(`${result.message} ${t('reflection.newerWriting')}`)
      setSaved(false)
      return
    }
    clearDraft(localStorage, weekStart, ownerForSave(mode, userIdRef.current))
    dirty.current = false
    setStatus(result.message)
    setSaved(true)
    setSummary((currentSummary) =>
      currentSummary
        ? {
            ...currentSummary,
            reflection: {
              weekStart,
              wentWell: snapshot.wentWell.trim() || null,
              wasHard: snapshot.wasHard.trim() || null,
              tryNext: snapshot.tryNext.trim() || null,
              focusTaskIds: [...snapshot.focusTaskIds],
              createdAt: result.reflection.updatedAt,
              updatedAt: result.reflection.updatedAt,
              focusTasks: snapshot.focusTaskIds.map((id) => ({
                id,
                text:
                  currentSummary.brainDump.openTasks.find((task) => task.id === id)?.text ??
                  currentSummary.reflection?.focusTasks.find((task) => task.id === id)?.text ??
                  null,
              })),
            },
          }
        : currentSummary,
    )
  }

  const onImportReflections = async () => {
    if (importingGuest.current) return
    importingGuest.current = true
    setProblem('')
    try {
      const result = await bringInReflections(localStorage, async (item) => {
        const saved = await saveReflection(accountSaveBody(item, timeZone))
        return saved.ok ? { ok: true } : { ok: false }
      })
      setGuestCount(result.failed.length)
      if (result.failed.length > 0) {
        setProblem(t('reflection.importPartial'))
      } else {
        setImportNote('')
        setStatus(t('reflection.importDone'))
      }
    } finally {
      importingGuest.current = false
    }
  }

  const tasks = taskChoices(summary, form.focusTaskIds)
  const storageLabel = guestAccount
    ? t('auth.guestNotice')
    : mode === 'student'
      ? t('reflection.accountStorage')
      : mode === 'offline'
        ? t('reflection.offlineStorage')
        : t('reflection.guestStorage')
  const signIn = `/login${returnQuery(`/reflection?week=${weekStart}`)}`

  return (
    <>
      <a className="reflection-skip" href="#weekly-reflection-form">
        {t('reflection.skip')}
      </a>
      <SiteHeader />
      <main className="reflection">
        <p className="reflection-kicker">{t('reflection.kicker')}</p>
        <h1>{t('reflection.title')}</h1>
        <p className="reflection-lead">{t('reflection.lead')}</p>
        <nav className="reflection-nav" aria-label={t('reflection.week')}>
          <button type="button" className="button" onClick={() => go(-7)}>
            {t('reflection.previousWeek')}
          </button>
          <p className="reflection-range">
            <span className="reflection-range-label">
              {isCurrent ? t('reflection.thisWeek') : t('reflection.pastWeek')}
            </span>
            {formatIsoDate(weekStart)} – {formatIsoDate(weekEnd)}
          </p>
          <button type="button" className="button" onClick={() => go(7)} disabled={isCurrent}>
            {t('reflection.nextWeek')}
            {isCurrent ? <span className="sr-only">{t('reflection.notOpenYet')}</span> : null}
          </button>
        </nav>

        {problem ? (
          <p className="reflection-alert" role="alert">
            {mapUserFacingMessage(problem)}
          </p>
        ) : null}
        {importNote ? <p className="reflection-note">{mapUserFacingMessage(importNote)}</p> : null}
        {mode === 'student' && guestCount > 0 ? (
          <div className="reflection-note">
            <p>{t('reflection.guestReflections')}</p>
            <button type="button" className="button button-solid" onClick={() => void onImportReflections()}>
              {t('reflection.bringIn')}
            </button>
          </div>
        ) : null}
        {phase === 'loading' && !summary ? <p aria-live="polite">{t('reflection.loading')}</p> : null}

        {summary ? <WeekSections summary={summary} /> : null}
        <PerformanceBlock />

        <form
          id="weekly-reflection-form"
          className="reflection-form"
          onSubmit={(event) => {
            event.preventDefault()
            void onSubmit()
          }}
        >
          <h2>{t('reflection.yourReflection')}</h2>
          <p className="reflection-hint">{t('reflection.optionalHint')}</p>
          <p className="reflection-note">{storageLabel}</p>
          {saved ? (
            <p className="reflection-saved">{t('reflection.savedForWeek', { date: formatIsoDate(weekStart) })}</p>
          ) : null}
          {status ? (
            <p className="reflection-status" role="status">
              {mapUserFacingMessage(status)}
            </p>
          ) : null}
          {draftProblem ? (
            <p className="reflection-alert" role="alert">
              {draftProblem}
            </p>
          ) : null}

          <ReflectionPrompt
            legend={t('reflection.wentWell')}
            name="went-well"
            value={form.wentWell}
            chips={wentWellChips()}
            onChange={(wentWell) => edit({ ...formRef.current, wentWell })}
          />
          <ReflectionPrompt
            legend={t('reflection.wasHard')}
            name="was-hard"
            value={form.wasHard}
            chips={wasHardChips()}
            onChange={(wasHard) => edit({ ...formRef.current, wasHard })}
          />
          <ReflectionPrompt
            legend={t('reflection.tryNext')}
            name="try-next"
            value={form.tryNext}
            chips={tryNextChips()}
            onChange={(tryNext) => edit({ ...formRef.current, tryNext })}
          />

          <fieldset className="reflection-carry">
            <legend>{t('reflection.carry')}</legend>
            <p id="carry-hint">{t('reflection.carryHint')}</p>
            {tasks.length === 0 ? (
              <p>{t('reflection.noOpenTasks')}</p>
            ) : (
              <ul className="reflection-tasks">
                {tasks.map((task) => {
                  const checked = form.focusTaskIds.includes(task.id)
                  const locked = !checked && form.focusTaskIds.length >= 2
                  return (
                    <li key={task.id}>
                      <label>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={locked}
                          onChange={() =>
                            edit({
                              ...formRef.current,
                              focusTaskIds: toggleFocusTask(formRef.current.focusTaskIds, task.id),
                            })
                          }
                        />
                        <span>{task.text}</span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            )}
            {form.focusTaskIds.length >= 2 ? <p>{t('reflection.twoSelected')}</p> : null}
            {mode !== 'student' ? (
              <p>
                <Link to={signIn}>{t('reflection.signIn')}</Link>
                {t('reflection.signInKeep')}
              </p>
            ) : null}
          </fieldset>

          <button type="submit" className="button button-solid" disabled={saving || !reflectionCanSave(phase)}>
            {saving ? t('reflection.saving') : t('reflection.save')}
          </button>
        </form>
      </main>
      <SiteFooter />
    </>
  )

  function go(days: number) {
    const next = addCivilDays(weekStart, days)
    if (!next || !isMondayDate(next)) return
    if (days > 0 && next > current) return
    dirty.current = false
    setParams({ week: next })
  }
}
