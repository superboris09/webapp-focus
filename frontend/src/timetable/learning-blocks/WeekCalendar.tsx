import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useModules } from '../../modules/useModules'
import { displayDate, localDate, minutes, weekDays, weekNumber, weekStart } from './calendar'
import WeekNavigation, { selectedCalendarDay } from './WeekNavigation'
import { calendarEntries } from './calendarEntries'
import { LearningBlockProvider, useLearningBlocks } from './LearningBlockProvider'
import LearningBlockForm from './LearningBlockForm'
import LearningBlockDetails from './LearningBlockDetails'
import type { LearningBlock } from './types'
import './calendar.css'
import { CalendarScrollPositions } from './scrollPosition'
import type { ResolvedCommitment } from '../planning/engine/types'
import type { PreviewBlock } from '../planning/preview'
import { browserTimeZone, useSessionActivities, useSessionInstant } from '../sessions/useSessionActivities'
import { sessionStatus } from '../sessions/selectors'
import { statusLabels } from '../sessions/editor'
import { countLabel } from '../ui/countLabel'

const weekdays = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']
type Panel = { mode: 'new'; date: string } | { mode: 'details' | 'edit'; id: string } | null

export type WeekCalendarProps = {
  toolbar?: ReactNode
  planningNotice?: ReactNode
  week?: string
  onWeekChange?: (week: string) => void
  today?: string
  timeZone?: string
  planningInstant?: string
  commitments?: readonly ResolvedCommitment[]
  proposals?: readonly PreviewBlock[]
  proposalStale?: boolean
  onProposalOpen?: (id: string) => void
  onStoredEntryOpen?: () => void
  adaptiveLabels?: Readonly<Record<string, string>>
}

export function WeekCalendar(props: WeekCalendarProps = {}) {
  return props.week && props.onWeekChange ? <CalendarView {...props} week={props.week} onWeekChange={props.onWeekChange} /> : <StandaloneWeekCalendar {...props} />
}
function StandaloneWeekCalendar(props: WeekCalendarProps) {
  const [week, onWeekChange] = useState(() => weekStart(props.today ?? localDate()))
  return <CalendarView {...props} week={week} onWeekChange={onWeekChange} />
}
function CalendarView({ week: monday, onWeekChange: setMonday, today = localDate(), timeZone = browserTimeZone(), planningInstant,
  commitments = [], proposals = [], proposalStale = false, onProposalOpen, onStoredEntryOpen, adaptiveLabels = {}, toolbar, planningNotice }: WeekCalendarProps & { week: string; onWeekChange: (week: string) => void }) {
  const { modules } = useModules()
  const { blocks, hasLoaded, isLoading, isSaving, error, reload } = useLearningBlocks()
  const activity = useSessionActivities()
  const now = useSessionInstant(planningInstant)
  const [panel, setPanel] = useState<Panel>(null)
  const [fixedId, setFixedId] = useState<string | null>(null)
  const [listView, setListView] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [selectedDate, setSelectedDate] = useState(today)
  const scroll = useRef<HTMLDivElement>(null)
  const scrollPositions = useRef(new CalendarScrollPositions())
  const returnFocus = useRef<HTMLButtonElement | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const fixedHeading = useRef<HTMLHeadingElement>(null)
  const days = weekDays(monday)
  const selectedDay = selectedCalendarDay(monday, today, selectedDate)
  const week = weekNumber(monday)
  const visible = calendarEntries(monday, blocks, modules, commitments, proposals)
  const fixed = commitments.find(commitment => commitment.occurrenceId === fixedId && days.includes(commitment.date))
  const selected = panel && panel.mode !== 'new' ? blocks.find(block => block.id === panel.id) : undefined
  const busy = isLoading || isSaving
  useLayoutEffect(() => { if (fixed) fixedHeading.current?.focus() }, [fixed?.occurrenceId])

  useLayoutEffect(() => {
    if (scroll.current && !listView && !expanded) scrollPositions.current.restore(monday, scroll.current)
  }, [monday, listView, expanded, hasLoaded])

  function close() {
    setPanel(null)
    setFixedId(null)
    requestAnimationFrame(() => (returnFocus.current?.isConnected ? returnFocus.current : addButton.current)?.focus({ preventScroll: true }))
  }
  function saved(block: LearningBlock) {
    setMonday(weekStart(block.date))
    setSelectedDate(block.date)
    setPanel({ mode: 'details', id: block.id })
  }
  function changeWeek(next: string) {
    setPanel(null); setFixedId(null)
    setSelectedDate(weekDays(next).includes(today) ? today : next)
    setMonday(next)
  }

  return <section className="week-calendar" aria-labelledby="week-calendar-title">
    <h2 id="week-calendar-title">Dein Wochenkalender</h2>
    <WeekNavigation week={monday} today={today} onWeekChange={changeWeek} disabled={panel?.mode === 'new' || panel?.mode === 'edit'} />
    <div className="week-overview-row"><p className="week-range" aria-live="polite">KW {week.week} · {week.year} · {displayDate(days[0])}–{displayDate(days[6])}</p>
    {hasLoaded && <p className="week-overview">{countLabel(visible.filter(entry => entry.kind === 'saved').length, 'Lernblock', 'Lernblöcke')} · {countLabel(visible.filter(entry => entry.kind === 'commitment').length, 'fester Termin', 'feste Termine')}{proposals.length > 0 ? ` · ${countLabel(visible.filter(entry => entry.kind === 'proposal').length, 'Vorschlag', 'Vorschläge')}` : ''}</p>}
    </div>
    <div className="module-actions calendar-toolbar">
      {toolbar}
      <button type="button" ref={addButton} disabled={!hasLoaded || busy || panel?.mode === 'new' || panel?.mode === 'edit'}
        onClick={event => { returnFocus.current = event.currentTarget; setFixedId(null); onStoredEntryOpen?.(); setPanel({ mode: 'new', date: selectedDay }) }}>
        Lernblock hinzufügen
      </button>
      <button type="button" className="week-view-toggle" aria-pressed={listView} onClick={() => setListView(value => !value)}>Listenansicht</button>
    </div>
    {planningNotice}

    <nav className="week-day-picker" aria-label="Tag auswählen">
      {days.map((day, index) => <button key={day} type="button" aria-pressed={day === selectedDay}
        aria-label={`${weekdays[index]}, ${displayDate(day)}${day === today ? ', Heute' : ''}, ${countLabel(visible.filter(entry => entry.date === day).length, 'Termin', 'Termine')}`}
        disabled={panel?.mode === 'new' || panel?.mode === 'edit'} onClick={() => { setSelectedDate(day); setPanel(null); setFixedId(null) }}>
        {weekdays[index].slice(0, 2)} <time dateTime={day}>{day.slice(8)}.{day.slice(5, 7)}.</time>{day === today ? ' · Heute' : ''}
        <span className="week-day-count">{countLabel(visible.filter(entry => entry.date === day).length, 'Termin', 'Termine')}</span>
      </button>)}
    </nav>
    {isLoading && <p role="status">Lernblöcke werden geladen …</p>}
    {isSaving && <p role="status">Lernblock wird gespeichert …</p>}
    {error && <p className="module-error" role="alert">{error.message}</p>}
    {!hasLoaded && !error && !isLoading && <p role="status">Kalender wird vorbereitet …</p>}
    {panel?.mode === 'new' && <LearningBlockForm key="new" date={panel.date} onSaved={saved} onCancel={close} />}
    {panel?.mode === 'edit' && selected && <LearningBlockForm key={selected.id} block={selected} date={selected.date} onSaved={saved} onCancel={close} />}
    {panel?.mode === 'details' && selected && <LearningBlockDetails key={selected.id} block={selected} timeZone={timeZone} planningInstant={now}
      onEdit={() => setPanel({ mode: 'edit', id: selected.id })} onClose={close} />}
    {panel && panel.mode !== 'new' && !selected && hasLoaded && <p role="status">Lernblock nicht gefunden. <button type="button" onClick={close}>Schließen</button></p>}
    {fixed && <section className="learning-block-panel" aria-label="Fester Termin">
      <h3 ref={fixedHeading} tabIndex={-1}>Fester Termin: {fixed.title}</h3><p>{displayDate(fixed.date)} · {fixed.startTime}–{fixed.endTime} Uhr</p>
      <p>Dieser Termin stammt aus deinen Planungseinstellungen und wird durch die Vorschau nicht verändert.</p>
      <button type="button" onClick={close}>Schließen</button>
    </section>}
    {hasLoaded && <>
      {visible.length === 0 && <p>Für diese Woche sind noch keine Lernblöcke geplant.</p>}
      <div ref={scroll} className={`week-scroll${listView ? ' week-list-view' : ''}${expanded ? ' week-expanded' : ''}`} tabIndex={0} role="region" aria-label="Wochenkalender Montag bis Sonntag"
        onScroll={event => {
          const viewport = event.currentTarget
          if (!listView && viewport.scrollHeight > viewport.clientHeight) scrollPositions.current.remember(monday, viewport.scrollTop)
        }}>
        <div className="week-headers" aria-hidden="true"><span />{days.map((day, index) => <strong key={day}>{weekdays[index]}<br />{displayDate(day)}</strong>)}</div>
        <div className="week-columns">
          <div className="week-hours" aria-hidden="true">{Array.from({ length: 24 }, (_, hour) => <span key={hour} style={{ top: `${hour * 48}px` }}>{String(hour).padStart(2, '0')}:00</span>)}</div>
          {days.map((day, index) => <section key={day} data-selected={day === selectedDay} className={`week-day${day === today ? ' week-today' : ''}`} aria-label={`${weekdays[index]}, ${displayDate(day)}`}>
            <h3>{weekdays[index]}, <time dateTime={day}>{displayDate(day)}</time>{day === today ? ' · Heute' : ''}</h3>
            {visible.filter(block => block.date === day).map(block => {
              const kind = block.kind === 'saved' ? adaptiveLabels[block.id] ?? (block.source === 'planner' ? 'Gespeichert – aus Wochenplan' : 'Gespeichert – manuell') : block.kind === 'commitment' ? 'Fester Termin' : proposalStale ? 'Vorschlag – veraltet' : 'Vorschlag – nicht gespeichert'
              let status = ''
              let statusCode = ''
              if (block.kind === 'saved') {
                const stored = blocks.find(value => value.id === block.id)!
                try { statusCode = sessionStatus(stored, activity.document?.sessions ?? [], now, timeZone); status = statusLabels[statusCode as keyof typeof statusLabels] }
                catch { status = 'Zeitangaben prüfen' }
              }
              const label = `${kind}: ${block.title}, ${displayDate(day)}, ${block.startTime}–${block.endTime} Uhr${block.goal ? `, ${block.goal}` : ''}${status ? `, Status: ${status}` : ''}`
              return <button type="button" key={block.key} className={`week-block week-${block.kind}${block.kind === 'proposal' && proposalStale ? ' week-proposal-stale' : ''}${statusCode ? ` week-status-${statusCode}` : ''}`} aria-label={label} title={label}
                data-proposal-id={block.kind === 'proposal' ? block.id : undefined}
                disabled={busy || panel?.mode === 'new' || panel?.mode === 'edit'}
                style={{ '--block-top': `${minutes(block.startTime) * 0.8}px`, '--block-height': `${(minutes(block.endTime) - minutes(block.startTime)) * 0.8}px`,
                  '--block-lane-left': `${block.lane / block.lanes * 100}%`, '--block-lane-width': `${100 / block.lanes}%` } as CSSProperties}
                onClick={event => {
                  returnFocus.current = event.currentTarget; setFixedId(null)
                  if (block.kind === 'proposal') { setPanel(null); onProposalOpen?.(block.id) }
                  else if (block.kind === 'commitment') { setPanel(null); setFixedId(block.id); onStoredEntryOpen?.() }
                  else { setPanel({ mode: 'details', id: block.id }); onStoredEntryOpen?.() }
                }}>
                <strong>{block.title}</strong>{status && <span className="session-status">{status}</span>}<span className="week-entry-time">{block.kind === 'commitment' ? 'Fest · ' : block.kind === 'proposal' ? 'Vorschlag · ' : ''}{block.startTime}–{block.endTime}</span>
                <span className="week-entry-kind">{kind}</span>{block.goal && <span className="week-entry-goal">{block.goal}</span>}
              </button>
            })}
            {!visible.some(block => block.date === day) && <p className="week-empty-day">Keine Lernblöcke</p>}
          </section>)}
        </div>
      </div>
    </>}
    <details className="calendar-options"><summary>Kalenderoptionen und Legende</summary>
      <p>Gespeicherte Lernblöcke, feste Termine und ungespeicherte Vorschläge. Zeiten gelten als lokale Kalenderzeiten{timeZone ? ` (${timeZone})` : ''}; jeder Block beginnt und endet am selben Tag.</p>
      <p className="week-entry-legend">Gespeichert · Fester Termin · Vorschlag (nicht gespeichert){proposalStale ? ' · Vorschau veraltet' : ''}</p>
      <button type="button" disabled={busy} onClick={() => { void reload().catch(() => undefined) }}>Lernblöcke neu laden</button>
      <button type="button" className="week-matrix-option" aria-pressed={expanded} onClick={() => setExpanded(value => !value)}>Alle Stunden auf der Seite anzeigen</button>
    </details>
  </section>
}

export default function LearningCalendar() {
  return <LearningBlockProvider><WeekCalendar /></LearningBlockProvider>
}
