import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useModules } from '../../modules/useModules'
import { addDays, displayDate, localDate, minutes, weekDays, weekNumber, weekStart } from './calendar'
import { blockModuleName, blocksForWeek } from './selectors'
import { LearningBlockProvider, useLearningBlocks } from './LearningBlockProvider'
import LearningBlockForm from './LearningBlockForm'
import LearningBlockDetails from './LearningBlockDetails'
import type { LearningBlock } from './types'
import './calendar.css'
import { CalendarScrollPositions } from './scrollPosition'

const weekdays = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']
type Panel = { mode: 'new'; date: string } | { mode: 'details' | 'edit'; id: string } | null

export function WeekCalendar() {
  const { modules } = useModules()
  const { blocks, hasLoaded, isLoading, isSaving, error, reload } = useLearningBlocks()
  const [monday, setMonday] = useState(() => weekStart(localDate()))
  const [panel, setPanel] = useState<Panel>(null)
  const [listView, setListView] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  const scrollPositions = useRef(new CalendarScrollPositions())
  const returnFocus = useRef<HTMLButtonElement | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const days = weekDays(monday)
  const week = weekNumber(monday)
  const visible = blocksForWeek(blocks, monday)
  const selected = panel && panel.mode !== 'new' ? blocks.find(block => block.id === panel.id) : undefined
  const busy = isLoading || isSaving

  useLayoutEffect(() => {
    if (scroll.current && !listView) scrollPositions.current.restore(monday, scroll.current)
  }, [monday, listView, hasLoaded])

  function close() {
    setPanel(null)
    requestAnimationFrame(() => (returnFocus.current?.isConnected ? returnFocus.current : addButton.current)?.focus({ preventScroll: true }))
  }
  function saved(block: LearningBlock) {
    setMonday(weekStart(block.date))
    setPanel({ mode: 'details', id: block.id })
  }
  function canMove(days: number) {
    try { weekDays(addDays(monday, days)); return true } catch { return false }
  }

  return <section className="week-calendar" aria-labelledby="week-calendar-title">
    <h2 id="week-calendar-title">Dein Wochenkalender</h2>
    <p>Plane Lernblöcke manuell. Zeiten gelten als lokale Kalenderzeiten; jeder Block beginnt und endet am selben Tag.</p>
    <div className="module-actions week-navigation">
      <button type="button" disabled={!canMove(-7)} onClick={() => setMonday(addDays(monday, -7))}>Vorherige Woche</button>
      <button type="button" onClick={() => setMonday(weekStart(localDate()))}>Aktuelle Woche</button>
      <button type="button" disabled={!canMove(7)} onClick={() => setMonday(addDays(monday, 7))}>Nächste Woche</button>
    </div>
    <p className="week-range" aria-live="polite">KW {week.week} · {week.year} · {displayDate(days[0])}–{displayDate(days[6])}</p>
    <div className="module-actions">
      <button type="button" ref={addButton} disabled={!hasLoaded || busy || panel?.mode === 'new' || panel?.mode === 'edit'}
        onClick={event => { returnFocus.current = event.currentTarget; setPanel({ mode: 'new', date: days.includes(localDate()) ? localDate() : monday }) }}>
        Lernblock hinzufügen
      </button>
      <button type="button" aria-pressed={listView} onClick={() => setListView(value => !value)}>Listenansicht</button>
      <button type="button" disabled={busy} onClick={() => { void reload().catch(() => undefined) }}>Lernblöcke neu laden</button>
    </div>
    {isLoading && <p role="status">Lernblöcke werden geladen …</p>}
    {isSaving && <p role="status">Lernblock wird gespeichert …</p>}
    {error && <p className="module-error" role="alert">{error.message}</p>}
    {!hasLoaded && !error && !isLoading && <p role="status">Kalender wird vorbereitet …</p>}
    {panel?.mode === 'new' && <LearningBlockForm key="new" date={panel.date} onSaved={saved} onCancel={close} />}
    {panel?.mode === 'edit' && selected && <LearningBlockForm key={selected.id} block={selected} date={selected.date} onSaved={saved} onCancel={close} />}
    {panel?.mode === 'details' && selected && <LearningBlockDetails block={selected}
      onEdit={() => setPanel({ mode: 'edit', id: selected.id })} onClose={close} />}
    {panel && panel.mode !== 'new' && !selected && hasLoaded && <p role="status">Lernblock nicht gefunden. <button type="button" onClick={close}>Schließen</button></p>}
    {hasLoaded && <>
      {visible.length === 0 && <p>Für diese Woche sind noch keine Lernblöcke geplant.</p>}
      <p className="week-calendar-help">Auf kleinen Bildschirmen werden die Tage als zeitlich sortierte Liste angezeigt. Kurze Termine lassen sich auch über die Listenansicht bequem öffnen.</p>
      <div ref={scroll} className={`week-scroll${listView ? ' week-list-view' : ''}`} tabIndex={0} role="region" aria-label="Wochenkalender Montag bis Sonntag"
        onScroll={event => {
          const viewport = event.currentTarget
          if (!listView && viewport.scrollHeight > viewport.clientHeight) scrollPositions.current.remember(monday, viewport.scrollTop)
        }}>
        <div className="week-headers" aria-hidden="true"><span />{days.map((day, index) => <strong key={day}>{weekdays[index]}<br />{displayDate(day)}</strong>)}</div>
        <div className="week-columns">
          <div className="week-hours" aria-hidden="true">{Array.from({ length: 24 }, (_, hour) => <span key={hour} style={{ top: `${hour * 48}px` }}>{String(hour).padStart(2, '0')}:00</span>)}</div>
          {days.map((day, index) => <section key={day} className={`week-day${day === localDate() ? ' week-today' : ''}`} aria-label={`${weekdays[index]}, ${displayDate(day)}`}>
            <h3>{weekdays[index]}, <time dateTime={day}>{displayDate(day)}</time>{day === localDate() ? ' · Heute' : ''}</h3>
            {visible.filter(block => block.date === day).map(block => {
              const name = blockModuleName(block, modules)
              const label = `${name}, ${displayDate(day)}, ${block.startTime}–${block.endTime} Uhr${block.goal ? `, ${block.goal}` : ''}`
              return <button type="button" key={block.id} className="week-block" aria-label={label} title={label}
                disabled={busy || panel?.mode === 'new' || panel?.mode === 'edit'}
                style={{ '--block-top': `${minutes(block.startTime) * 0.8}px`, '--block-height': `${(minutes(block.endTime) - minutes(block.startTime)) * 0.8}px` } as CSSProperties}
                onClick={event => { returnFocus.current = event.currentTarget; setPanel({ mode: 'details', id: block.id }) }}>
                <span>{block.startTime}–{block.endTime}</span><strong>{name}</strong>{block.goal && <span>{block.goal}</span>}
              </button>
            })}
            {!visible.some(block => block.date === day) && <p className="week-empty-day">Keine Lernblöcke</p>}
          </section>)}
        </div>
      </div>
    </>}
  </section>
}

export default function LearningCalendar() {
  return <LearningBlockProvider><WeekCalendar /></LearningBlockProvider>
}
