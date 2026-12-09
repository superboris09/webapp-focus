import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { guestItems } from '../brain-dump/actions'
import { visibleCheckIns } from '../check-in'
import { ownerForSave, readPresence, signedOutForCertain, viewerFor, type Viewer } from '../device'
import { loadFocusHistory } from '../focus/focusHistory'
import { returnQuery } from '../identity/returnPath'
import { shortDate } from '../insights/domain/dates'
import { DEMO_SNAPSHOT } from '../insights/data/demoFixture'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import { accountSaveBody, bringInReflections, cachedImport, importableReflections, persistReflection, reflectionCanSave, syncAccountReflections } from './actions'
import { fetchWeek, saveReflection } from './client'
import {
  MAX_TEXT_LENGTH,
  TEXT_TOO_LONG,
  buildWeekSummary,
  type BrainFact,
  type CheckInFact,
  type FocusFact,
  type ReflectionView,
  type WeekSummary,
} from './domain'
import { clearDraft, readDraft, readGuestReflection, writeDraft } from './guestStore'
import { performancePreview } from './performancePreview'
import {
  ACCOUNT_STORAGE_LABEL,
  BRAIN_EMPTY,
  CHECK_IN_EMPTY,
  DRAFT_FAILED,
  FOCUS_EMPTY,
  GUEST_STORAGE_LABEL,
  LOAD_FAILED,
  TRY_NEXT_CHIPS,
  WAS_HARD_CHIPS,
  WENT_WELL_CHIPS,
  bestDayLabel,
  brainLine,
  chipSelected,
  chooseForm,
  dayLine,
  energyLine,
  focusTimeLabel,
  followLine,
  formFromReflection,
  notesCopy,
  sameForm,
  sessionCountLabel,
  toggleChip,
  toggleFocusTask,
  type FormFields,
} from './present'
import { addCivilDays, currentWeekStart, isMondayDate, weekWindow } from './week'
import './reflection.css'

export default function ReflectionPage() {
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
              ? 'The account could not be reached. Your reflection is still on this page.'
              : loaded.message || LOAD_FAILED,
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
    setDraftProblem(wrote.ok ? '' : DRAFT_FAILED)
  }

  const onSubmit = async () => {
    if (!reflectionCanSave(phase)) return
    const snapshot = formRef.current
    if ([...snapshot.wentWell].length > MAX_TEXT_LENGTH || [...snapshot.wasHard].length > MAX_TEXT_LENGTH || [...snapshot.tryNext].length > MAX_TEXT_LENGTH) {
      setProblem(TEXT_TOO_LONG)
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
      setStatus(`${result.message} Newer writing on this page is still here.`)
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
        setProblem('Some reflections could not be brought in. They are still saved only on this device.')
      } else {
        setImportNote('')
        setStatus('Those reflections are now on your account.')
      }
    } finally {
      importingGuest.current = false
    }
  }

  const tasks = taskChoices(summary, form.focusTaskIds)
  const storageLabel = mode === 'student' ? ACCOUNT_STORAGE_LABEL : mode === 'offline' ? 'Saved only on this device.' : GUEST_STORAGE_LABEL
  const signIn = `/login${returnQuery(`/reflection?week=${weekStart}`)}`

  return (
    <>
      <a className="reflection-skip" href="#weekly-reflection-form">
        Skip to reflection
      </a>
      <SiteHeader />
      <main className="reflection">
        <p className="reflection-kicker">About two minutes</p>
        <h1>Weekly reflection</h1>
        <p className="reflection-lead">
          A calm look at Monday to Sunday. Sunday is a natural day for it, and any day works.
        </p>
        <nav className="reflection-nav" aria-label="Week">
          <button type="button" className="button" onClick={() => go(-7)}>
            Previous week
          </button>
          <p className="reflection-range">
            <span className="reflection-range-label">{isCurrent ? 'This week' : 'A past week'}</span>
            {shortDate(weekStart)} – {shortDate(weekEnd)}
          </p>
          <button type="button" className="button" onClick={() => go(7)} disabled={isCurrent}>
            Next week
            {isCurrent ? <span className="sr-only">, not open yet</span> : null}
          </button>
        </nav>
        {problem ? (
          <p className="reflection-alert" role="alert">
            {problem}
          </p>
        ) : null}
        {importNote ? <p className="reflection-note">{importNote}</p> : null}
        {mode === 'student' && guestCount > 0 ? (
          <div className="reflection-note">
            <p>There are reflections saved only on this device.</p>
            <button type="button" className="button button-solid" onClick={() => void onImportReflections()}>
              Bring them into my account
            </button>
          </div>
        ) : null}
        {phase === 'loading' && !summary ? <p aria-live="polite">Loading this week.</p> : null}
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
          <h2>Your reflection</h2>
          <p className="reflection-hint">All three are optional. A chip is enough if typing feels like too much.</p>
          <p className="reflection-note">{storageLabel}</p>
          {saved ? <p className="reflection-saved">Saved for the week of {shortDate(weekStart)}.</p> : null}
          {status ? (
            <p className="reflection-status" role="status">
              {status}
            </p>
          ) : null}
          {draftProblem ? (
            <p className="reflection-alert" role="alert">
              {draftProblem}
            </p>
          ) : null}
          <Prompt
            legend="What went well?"
            name="went-well"
            value={form.wentWell}
            chips={WENT_WELL_CHIPS}
            onChange={(wentWell) => edit({ ...formRef.current, wentWell })}
          />
          <Prompt
            legend="What was hard?"
            name="was-hard"
            value={form.wasHard}
            chips={WAS_HARD_CHIPS}
            onChange={(wasHard) => edit({ ...formRef.current, wasHard })}
          />
          <Prompt
            legend="One small thing to try next week"
            name="try-next"
            value={form.tryNext}
            chips={TRY_NEXT_CHIPS}
            onChange={(tryNext) => edit({ ...formRef.current, tryNext })}
          />
          <fieldset className="reflection-carry">
            <legend>Carry into next week</legend>
            <p id="carry-hint">Choose one or two open tasks from Brain dump. This is optional.</p>
            {tasks.length === 0 ? (
              <p>No open tasks yet. You can leave this blank.</p>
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
            {form.focusTaskIds.length >= 2 ? <p>Two tasks are selected. Clear one to choose another.</p> : null}
            {mode !== 'student' ? (
              <p>
                <Link to={signIn}>Sign in</Link> when you want this kept with your account.
              </p>
            ) : null}
          </fieldset>
          <button type="submit" className="button button-solid" disabled={saving || !reflectionCanSave(phase)}>
            {saving ? 'Saving' : 'Save reflection'}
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
  const fieldId = `reflection-${name}`
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="reflection-chips" role="group" aria-label={`Quick picks for ${legend}`}>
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
  const brain = brainLine(summary.brainDump)
  const notes = notesCopy(summary.notes)
  const maxFocus = Math.max(1, ...summary.focus.days.map((day) => day.seconds))
  const maxEnergy = Math.max(1, summary.checkIn.distribution.low, summary.checkIn.distribution.okay, summary.checkIn.distribution.great)
  return (
    <div className="reflection-sections">
      <p className="reflection-summary">{summary.sentence}</p>
      <section aria-labelledby="reflection-focus">
        <h2 id="reflection-focus">Focus</h2>
        {summary.focus.sessionsCompleted === 0 ? (
          <Empty title={FOCUS_EMPTY.title} detail={FOCUS_EMPTY.detail} />
        ) : (
          <>
            <p>
              {sessionCountLabel(summary.focus.sessionsCompleted)}. {focusTimeLabel(summary.focus.totalSeconds)}.
            </p>
            {summary.focus.bestDay ? <p>{bestDayLabel(summary.focus.bestDay.label)}.</p> : null}
            <table className="reflection-table">
              <caption>Focus time each day</caption>
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  <th scope="col">Time</th>
                </tr>
              </thead>
              <tbody>
                {summary.focus.days.map((day) => (
                  <tr key={day.date}>
                    <th scope="row">{day.label}</th>
                    <td>
                      <span className="reflection-count">{dayLine(day.label, day.seconds, day.sessions).replace(`${day.label}: `, '')}</span>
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
        <h2 id="reflection-brain">Brain dump</h2>
        {brain ? <p>{brain}.</p> : <Empty title={BRAIN_EMPTY.title} detail={BRAIN_EMPTY.detail} />}
        {summary.brainDump.openTasks.length > 0 ? (
          <ul className="reflection-open">
            {summary.brainDump.openTasks.map((task) => (
              <li key={task.id}>{task.text}</li>
            ))}
          </ul>
        ) : null}
        {summary.brainDump.openTaskCount > summary.brainDump.openTasks.length ? (
          <p>More open tasks are in Brain dump.</p>
        ) : null}
      </section>
      <section aria-labelledby="reflection-energy">
        <h2 id="reflection-energy">Energy and mood</h2>
        {summary.checkIn.total === 0 ? (
          <Empty title={CHECK_IN_EMPTY.title} detail={CHECK_IN_EMPTY.detail} />
        ) : (
          <>
            <p>{summary.checkIn.total === 1 ? '1 check-in' : `${summary.checkIn.total} check-ins`}.</p>
            {summary.checkIn.highest?.when ? <p>Highest energy {summary.checkIn.highest.when}.</p> : null}
            <table className="reflection-table">
              <caption>Energy this week</caption>
              <thead>
                <tr>
                  <th scope="col">Energy</th>
                  <th scope="col">Check-ins</th>
                </tr>
              </thead>
              <tbody>
                {(['low', 'okay', 'great'] as const).map((energy) => (
                  <tr key={energy}>
                    <th scope="row">{energy === 'low' ? 'Low' : energy === 'okay' ? 'Okay' : 'Great'}</th>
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
            <h3>Mood over the week</h3>
            <ol className="reflection-moods">
              {summary.checkIn.items.map((item) => (
                <li key={item.id}>
                  <p>
                    <strong>{item.dayLabel}</strong>
                    {` · ${item.energyLabel}`}
                    {item.moodLabel ? ` · ${item.moodLabel}` : ''}
                  </p>
                  {item.note ? <p>{item.note}</p> : null}
                  <time dateTime={item.createdAt}>{formatWhen(item.createdAt)}</time>
                </li>
              ))}
            </ol>
            <h3>Focus sessions after a check-in</h3>
            <ul className="reflection-follow">
              {summary.checkIn.sessionsByEnergy.map((row) => (
                <li key={row.energy}>{followLine(row.label, row.sessions)}</li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section aria-labelledby="reflection-notes">
        <h2 id="reflection-notes">Notes</h2>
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
  const preview = performancePreview(DEMO_SNAPSHOT)
  return (
    <section className="reflection-sample" aria-labelledby="reflection-performance">
      <h2 id="reflection-performance">Performance</h2>
      {preview.kind === 'sample' ? (
        <>
          <p className="reflection-sample-label" role="note">
            {preview.label}
          </p>
          <p>{preview.note}</p>
          <dl className="reflection-sample-stats">
            <div>
              <dt>Sample study time</dt>
              <dd>{preview.study}</dd>
            </div>
            <div>
              <dt>Sample target</dt>
              <dd>{preview.goal}</dd>
            </div>
            <div>
              <dt>Sample credits</dt>
              <dd>
                {preview.earned} of {preview.target}
              </dd>
            </div>
          </dl>
          <h3>Module progress</h3>
          <ul className="reflection-modules">
            {preview.modules.map((module) => (
              <li key={module.id}>
                {module.name}: {module.statusLabel}, {module.ects} credits
              </li>
            ))}
          </ul>
          {preview.exam ? (
            <>
              <h3>Exam recommendation</h3>
              <p>
                {preview.exam.name}, {preview.exam.dateLabel}. {preview.exam.verdict}. Estimate {preview.exam.score} out of 100.
              </p>
            </>
          ) : (
            <p>No sample exam is scheduled.</p>
          )}
          <p>
            <Link className="button" to="/performance">
              Open the sample performance page
            </Link>
          </p>
        </>
      ) : (
        <p>{preview.message}</p>
      )}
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
    if (!tasks.has(task.id) && selected.includes(task.id)) tasks.set(task.id, task.text ?? 'A task that is no longer in Brain dump')
  }
  for (const id of selected) {
    if (!tasks.has(id)) tasks.set(id, 'A task that is no longer in Brain dump')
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
    return 'Some reflections saved on this device are still waiting to join your account.'
  }
  return ''
}

function meterWidth(value: number, max: number): string {
  if (value <= 0 || max <= 0) return '0%'
  return `${Math.max(8, Math.round((value / max) * 100))}%`
}

function formatWhen(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Time unavailable'
  return new Intl.DateTimeFormat('en', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}
