import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { guestItems } from '../brain-dump/actions'
import { visibleCheckIns } from '../check-in'
import { ownerForSave, readPresence, signedOutForCertain, viewerFor, type Viewer } from '../device'
import { loadFocusHistory } from '../focus/focusHistory'
import { mapUserFacingMessage, useI18n } from '../i18n'
import { t as translate } from '../i18n/translate'
import { returnQuery } from '../identity/returnPath'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import { accountSaveBody, bringInReflections, cachedImport, importableReflections, persistReflection, reflectionCanSave, syncAccountReflections } from './actions'
import { fetchWeek, saveReflection } from './client'
import {
  MAX_TEXT_LENGTH,
  buildWeekSummary,
  dayLabel,
  displaySentence,
  energyDisplay,
  moodDisplay,
  type BrainFact,
  type CheckInFact,
  type FocusFact,
  type ReflectionView,
  type WeekSummary,
} from './domain'
import { clearDraft, readDraft, readGuestReflection, writeDraft } from './guestStore'
import {
  bestDayLabel,
  brainLine,
  chipSelected,
  chooseForm,
  dayLine,
  emptyBrain,
  emptyCheckIn,
  emptyFocus,
  energyLine,
  focusTimeLabel,
  followLine,
  formFromReflection,
  notesCopy,
  sameForm,
  sessionCountLabel,
  toggleChip,
  toggleFocusTask,
  tryNextChips,
  wasHardChips,
  wentWellChips,
  type FormFields,
} from './present'
import { addCivilDays, currentWeekStart, isMondayDate, weekWindow } from './week'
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
      const [presence, focus] = await Promise.all([readPresence(localStorage), visitFocus()])
      if (!active || token !== generation.current) return
      const nextMode = presence.mode
      userIdRef.current = presence.userId
      setGuestAccount(presence.mode === 'student' && presence.guest === true)
      const viewer: Viewer = viewerFor(presence)
      const notesReason = nextMode === 'guest' ? 'guest' : 'unavailable'
      const local = buildLocal(weekStart, timeZone, notesReason, focus, viewer)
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

      const note = await ensureImported(timeZone, presence.userId)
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
          setSummary(buildLocal(weekStart, timeZone, 'guest', focus, 'guest'))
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
    if ([...snapshot.wentWell].length > MAX_TEXT_LENGTH || [...snapshot.wasHard].length > MAX_TEXT_LENGTH || [...snapshot.tryNext].length > MAX_TEXT_LENGTH) {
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
                text: currentSummary.brainDump.openTasks.find((task) => task.id === id)?.text ?? currentSummary.reflection?.focusTasks.find((task) => task.id === id)?.text ?? null,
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
        <p className="reflection-lead">
          {t('reflection.lead')}
        </p>
        <nav className="reflection-nav" aria-label={t('reflection.week')}>
          <button type="button" className="button" onClick={() => go(-7)}>
            {t('reflection.previousWeek')}
          </button>
          <p className="reflection-range">
            <span className="reflection-range-label">{isCurrent ? t('reflection.thisWeek') : t('reflection.pastWeek')}</span>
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
          {saved ? <p className="reflection-saved">{t('reflection.savedForWeek', { date: formatIsoDate(weekStart) })}</p> : null}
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
          <Prompt
            legend={t('reflection.wentWell')}
            name="went-well"
            value={form.wentWell}
            chips={wentWellChips()}
            onChange={(wentWell) => edit({ ...formRef.current, wentWell })}
          />
          <Prompt
            legend={t('reflection.wasHard')}
            name="was-hard"
            value={form.wasHard}
            chips={wasHardChips()}
            onChange={(wasHard) => edit({ ...formRef.current, wasHard })}
          />
          <Prompt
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
                          onChange={() => edit({ ...formRef.current, focusTaskIds: toggleFocusTask(formRef.current.focusTaskIds, task.id) })}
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
                <Link to={signIn}>{t('reflection.signIn')}</Link>{t('reflection.signInKeep')}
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

function Prompt({
  legend,
  name,
  value,
  chips,
  onChange,
}: {
  legend: string
  name: string
  value: string
  chips: readonly string[]
  onChange: (value: string) => void
}) {
  const { t } = useI18n()
  const fieldId = `reflection-${name}`
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="reflection-chips" role="group" aria-label={t('reflection.quickPicks', { legend })}>
        {chips.map((chip) => {
          const pressed = chipSelected(value, chip)
          return (
            <button
              key={chip}
              type="button"
              className="reflection-chip"
              aria-pressed={pressed}
              onClick={() => onChange(toggleChip(value, chip))}
            >
              {chip}
            </button>
          )
        })}
      </div>
      <label className="reflection-field" htmlFor={fieldId}>
        <span className="sr-only">{legend}</span>
        <textarea id={fieldId} value={value} rows={3} onChange={(event) => onChange(event.target.value)} />
      </label>
    </fieldset>
  )
}

function WeekSections({ summary }: { summary: WeekSummary }) {
  const { t, formatDateTime } = useI18n()
  const brain = brainLine(summary.brainDump)
  const notes = notesCopy(summary.notes)
  const focusEmpty = emptyFocus()
  const brainEmpty = emptyBrain()
  const checkInEmpty = emptyCheckIn()
  const maxFocus = Math.max(1, ...summary.focus.days.map((day) => day.seconds))
  const maxEnergy = Math.max(1, summary.checkIn.distribution.low, summary.checkIn.distribution.okay, summary.checkIn.distribution.great)
  return (
    <div className="reflection-sections">
      <p className="reflection-summary">{displaySentence(summary)}</p>
      <section aria-labelledby="reflection-focus">
        <h2 id="reflection-focus">{t('reflection.focus')}</h2>
        {summary.focus.sessionsCompleted === 0 ? (
          <Empty title={focusEmpty.title} detail={focusEmpty.detail} />
        ) : (
          <>
            <p>
              {sessionCountLabel(summary.focus.sessionsCompleted)}. {focusTimeLabel(summary.focus.totalSeconds)}.
            </p>
            {summary.focus.bestDay ? <p>{bestDayLabel(summary.focus.bestDay.label)}.</p> : null}
            <table className="reflection-table">
              <caption>{t('reflection.focusEachDay')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('reflection.day')}</th>
                  <th scope="col">{t('reflection.time')}</th>
                </tr>
              </thead>
              <tbody>
                {summary.focus.days.map((day) => (
                  <tr key={day.date}>
                    <th scope="row">{dayLabel(day.label)}</th>
                    <td>
                      <span className="reflection-count">{dayLine(day.label, day.seconds, day.sessions).replace(`${dayLabel(day.label)}: `, '')}</span>
                      <span className="reflection-meter" aria-hidden="true">
                        <span style={{ width: meterWidth(day.seconds, maxFocus) }} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
      <section aria-labelledby="reflection-brain">
        <h2 id="reflection-brain">{t('reflection.brainDump')}</h2>
        {brain ? <p>{brain}.</p> : <Empty title={brainEmpty.title} detail={brainEmpty.detail} />}
        {summary.brainDump.openTasks.length > 0 ? (
          <ul className="reflection-open">
            {summary.brainDump.openTasks.map((task) => (
              <li key={task.id}>{task.text}</li>
            ))}
          </ul>
        ) : null}
        {summary.brainDump.openTaskCount > summary.brainDump.openTasks.length ? (
          <p>{t('reflection.moreOpenTasks')}</p>
        ) : null}
      </section>
      <section aria-labelledby="reflection-energy">
        <h2 id="reflection-energy">{t('reflection.energyMood')}</h2>
        {summary.checkIn.total === 0 ? (
          <Empty title={checkInEmpty.title} detail={checkInEmpty.detail} />
        ) : (
          <>
            <p>{t('reflection.checkInCount', { count: summary.checkIn.total })}.</p>
            {summary.checkIn.highest?.when ? <p>{t('reflection.highestEnergy', { when: summary.checkIn.highest.when })}</p> : null}
            <table className="reflection-table">
              <caption>{t('reflection.energyThisWeek')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('reflection.energy')}</th>
                  <th scope="col">{t('reflection.checkIns')}</th>
                </tr>
              </thead>
              <tbody>
                {(['low', 'okay', 'great'] as const).map((energy) => (
                  <tr key={energy}>
                    <th scope="row">{energyDisplay(energy)}</th>
                    <td>
                      <span className="reflection-count">{energyLine(summary.checkIn.distribution[energy], energy)}</span>
                      <span className="reflection-meter" aria-hidden="true">
                        <span className={`is-${energy}`} style={{ width: meterWidth(summary.checkIn.distribution[energy], maxEnergy) }} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h3>{t('reflection.moodOverWeek')}</h3>
            <ol className="reflection-moods">
              {summary.checkIn.items.map((item) => (
                <li key={item.id}>
                  <p>
                    <strong>{dayLabel(item.dayLabel)}</strong>
                    {` · ${energyDisplay(item.energy)}`}
                    {item.mood ? ` · ${moodDisplay(item.mood)}` : ''}
                  </p>
                  {item.note ? <p>{item.note}</p> : null}
                  <time dateTime={item.createdAt}>{formatWhen(item.createdAt, formatDateTime, t('reflection.timeUnavailable'))}</time>
                </li>
              ))}
            </ol>
            <h3>{t('reflection.sessionsAfter')}</h3>
            <ul className="reflection-follow">
              {summary.checkIn.sessionsByEnergy.map((row) => (
                <li key={row.energy}>{followLine(row.label, row.sessions, row.energy)}</li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section aria-labelledby="reflection-notes">
        <h2 id="reflection-notes">{t('reflection.notes')}</h2>
        {notes ? (
          <Empty title={notes.title} detail={notes.detail} />
        ) : summary.notes.available ? (
          <ul className="reflection-notes">
            {summary.notes.created.map((note) => (
              <li key={note.id}>
                <Link to={`/notes/d/${encodeURIComponent(note.id)}`}>{note.name}</Link>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  )
}

function PerformanceBlock() {
  const { t } = useI18n()
  return (
    <section className="reflection-sample" aria-labelledby="reflection-performance">
      <h2 id="reflection-performance">{t('reflection.performance')}</h2>
      <p>{t('reflection.performanceLead')}</p>
      <p>
        <Link className="button" to="/performance">
          {t('reflection.openPerformance')}
        </Link>
      </p>
    </section>
  )
}

function Empty({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="reflection-empty">
      <h3>{title}</h3>
      <p>{detail}</p>
    </div>
  )
}

function taskChoices(summary: WeekSummary | null, selected: readonly string[]) {
  const tasks = new Map<string, string>()
  for (const task of summary?.brainDump.openTasks ?? []) tasks.set(task.id, task.text)
  for (const task of summary?.reflection?.focusTasks ?? []) {
    if (!tasks.has(task.id) && selected.includes(task.id)) tasks.set(task.id, task.text ?? tMissingTask())
  }
  for (const id of selected) {
    if (!tasks.has(id)) tasks.set(id, tMissingTask())
  }
  return [...tasks].map(([id, text]) => ({ id, text }))
}

function buildLocal(
  weekStart: string,
  timeZone: string,
  notesReason: 'guest' | 'unavailable',
  focus: FocusFact[],
  viewer: Viewer,
): WeekSummary | null {
  const week = weekWindow(weekStart, timeZone)
  if (!week) return null
  const guest = readGuestReflection(localStorage, weekStart, viewer)
  const reflection: ReflectionView | null = guest
    ? {
        weekStart: guest.weekStart,
        wentWell: guest.wentWell.trim() || null,
        wasHard: guest.wasHard.trim() || null,
        tryNext: guest.tryNext.trim() || null,
        focusTaskIds: [...guest.focusTaskIds],
        createdAt: guest.updatedAt,
        updatedAt: guest.updatedAt,
      }
    : null
  return buildWeekSummary(
    week,
    {
      focus,
      brain: brainFromDevice(viewer),
      checkIns: checkInsFromDevice(viewer),
      notes: [],
    },
    reflection,
    { notesKnown: false, notesReason },
  )
}

async function visitFocus(): Promise<FocusFact[]> {
  try {
    const history = await loadFocusHistory('month')
    return history.sessions.flatMap((session) => {
      if (session.mode !== 'work' && session.mode !== 'pause') return []
      return [
        {
          id: session.id,
          mode: session.mode,
          status: session.status === 'running' ? 'running' : 'stopped',
          startedAt: session.startedAt,
          elapsedSeconds: session.elapsedSeconds,
        },
      ]
    })
  } catch {
    return []
  }
}

function brainFromDevice(viewer: Viewer): BrainFact[] {
  return guestItems(localStorage, viewer).map((item) => ({
    id: item.id,
    text: item.text,
    bucket: item.bucket,
    done: item.done,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }))
}

function checkInsFromDevice(viewer: Viewer): CheckInFact[] {
  return visibleCheckIns(localStorage, viewer).map((item) => ({
    id: item.id,
    energy: item.energy,
    mood: item.mood,
    note: item.note,
    createdAt: item.createdAt,
  }))
}

const importing = new Map<string, Promise<string>>()

function ensureImported(timeZone: string, userId: string): Promise<string> {
  return cachedImport(importing, userId, () => runImport(timeZone, userId))
}

async function runImport(timeZone: string, userId: string): Promise<string> {
  const result = await syncAccountReflections(localStorage, userId, async (item) => {
    const saved = await saveReflection(accountSaveBody(item, timeZone))
    return saved.ok ? { ok: true } : { ok: false, status: saved.status }
  })
  if (result.failed.length > 0) {
    return tWaitingImport()
  }
  return ''
}

function meterWidth(value: number, max: number): string {
  if (value <= 0 || max <= 0) return '0%'
  return `${Math.max(8, Math.round((value / max) * 100))}%`
}

function formatWhen(
  iso: string,
  formatDateTime: (value: Date | number | string, options?: Intl.DateTimeFormatOptions) => string,
  unavailable: string,
): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return unavailable
  return formatDateTime(date, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function tMissingTask(): string {
  return translate('reflection.missingTask')
}

function tWaitingImport(): string {
  return translate('reflection.waitingImport')
}
