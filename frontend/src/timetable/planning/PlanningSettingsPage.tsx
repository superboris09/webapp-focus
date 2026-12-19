import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useModules } from '../../modules/useModules'
import type { DeepReadonly, PlanningDocument } from './types'
import { usePlanningSettings } from './WeeklyPlanningProvider'
import { PlanningEditorSession, type PlanningArea } from './editor'
import { PlanningErrors, inputId } from './PlanningFields'
import WeeklyProfileForm from './WeeklyProfileForm'
import CommitmentEditor from './CommitmentEditor'
import ModuleLearningDemandForm from './ModuleLearningDemandForm'
import './planning.css'

const areaLabels: Record<PlanningArea, string> = { availability: 'Lernzeiten', commitments: 'Verpflichtungen', demands: 'Lernziele' }
const areaQuestions: Record<PlanningArea, string> = { availability: 'Wann kann ich lernen?', commitments: 'Wann habe ich feste Termine?', demands: 'Wie viel möchte ich lernen?' }
const discardMessage = 'Du hast ungespeicherte Änderungen. Möchtest du sie verwerfen?'

/** Browser unload and ordinary in-app links. Browser-history SPA navigation has no blocker in BrowserRouter. */
function useUnsavedWarning(active: boolean) {
  useEffect(() => {
    if (!active) return
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    const link = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return
      const anchor = event.target.closest('a[href]')
      if (!anchor || anchor.getAttribute('href')?.startsWith('#') || anchor.getAttribute('target') === '_blank' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return
      if (!window.confirm(discardMessage)) { event.preventDefault(); event.stopPropagation() }
    }
    window.addEventListener('beforeunload', unload)
    document.addEventListener('click', link, true)
    return () => { window.removeEventListener('beforeunload', unload); document.removeEventListener('click', link, true) }
  }, [active])
}

function PlanningEditor({ document: current }: { document: DeepReadonly<PlanningDocument> }) {
  const { store, isLoading, isSaving, error } = usePlanningSettings()
  const { modules, hasLoaded: modulesLoaded, isLoading: modulesLoading, error: moduleError } = useModules()
  const [session] = useState(() => new PlanningEditorSession(current, Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin'))
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot)
  const summary = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const pending = useRef(false)
  const busy = isLoading || isSaving || state.saving
  const stale = current.revision !== state.revision
  useUnsavedWarning(state.dirty || state.saving)

  async function save(event: FormEvent) {
    event.preventDefault()
    if (pending.current || busy || stale || !modulesLoaded || modulesLoading || moduleError) return
    pending.current = true
    try {
      if (!await session.save(store)) requestAnimationFrame(() => {
        // Reveal field errors inside optional settings before moving focus.
        const fields = session.getSnapshot().fields
        for (const path of Object.keys(fields)) {
          const input = window.document.getElementById(inputId(path))
          let parent = input?.parentElement
          while (parent) { if (parent instanceof HTMLDetailsElement) parent.open = true; parent = parent.parentElement }
        }
        // Cross-record errors belong to a list, rather than one input.
        window.document.querySelectorAll('.planning-settings details').forEach(details => {
          if (details.querySelector('.module-field-error')) (details as HTMLDetailsElement).open = true
        })
        summary.current?.focus()
      })
    } finally { pending.current = false }
  }

  async function reload() {
    if (busy || (state.dirty && !window.confirm(discardMessage))) return
    try {
      await store.reload()
      const loaded = store.getSnapshot().document
      if (loaded) session.reset(loaded)
    } catch { /* Store displays the error; the editing copy stays intact. */ }
  }

  return <section className="planning-settings" aria-labelledby="planning-title">
    <header><p className="kicker">Deine Planung vorbereiten</p><h1 id="planning-title">Persönliche Planungseinstellungen</h1>
      <p>Ändere nur den Bereich, den du gerade brauchst.</p>
      <p className="planning-local">Nur lokal in diesem Browser gespeichert. Deine Änderungen gelten für künftige Planungsvorschläge.</p>
    </header>
    <nav className="planning-area-nav" aria-label="Einstellungsbereiche">{(Object.keys(areaLabels) as PlanningArea[]).map(area =>
      <button key={area} type="button" aria-pressed={state.area === area} disabled={busy} onClick={() => {
        if (area !== state.area && session.reset(current, area, () => window.confirm(discardMessage))) requestAnimationFrame(() => heading.current?.focus())
      }}>{areaQuestions[area]}</button>)}</nav>
    <div className="planning-feedback" aria-live="polite">
      {busy && <p role="status">{isLoading ? 'Planungseinstellungen werden geladen …' : 'Planungseinstellungen werden gespeichert …'}</p>}
      {state.saved && <p role="status">{areaLabels[state.area]} gespeichert.</p>}
      {state.dirty && <p>Ungespeicherte Änderungen in diesem Bereich.</p>}
    </div>
    {stale && <p role="alert" className="module-error">Ein neuerer Stand wurde geladen. Deine Eingaben bleiben erhalten. Lade die Einstellungen nach deiner Prüfung bewusst neu.</p>}
    {(state.error || error) && <div ref={summary} tabIndex={-1} role="alert" className="module-error">
      <strong>{state.error ? 'Nicht gespeichert.' : 'Planungsoperation fehlgeschlagen.'}</strong><p>{state.error || error?.message}</p><p>Deine Eingaben bleiben erhalten.</p>
      {Object.entries(state.fields).map(([path, message]) => <p key={path}><a href={`#${inputId(path)}`} onClick={event => {
        event.preventDefault()
        const input = window.document.getElementById(inputId(path))
        input?.focus(); input?.scrollIntoView({ block: 'center' })
      }}>{message}</a></p>)}
    </div>}
    {(!modulesLoaded || modulesLoading || moduleError) && <p role="alert">Bitte die Module zuerst erfolgreich laden, bevor du Einstellungen speicherst.</p>}
    <h2 tabIndex={-1} ref={heading} className="planning-sr-only">{areaLabels[state.area]} bearbeiten</h2>
    <PlanningErrors.Provider value={state.fields}>
      <form noValidate onSubmit={save} className="module-form planning-form">
        <fieldset className="planning-form-body" disabled={busy}><legend className="planning-sr-only">{areaLabels[state.area]}</legend>
          {state.area === 'availability' && <WeeklyProfileForm draft={state.draft} change={session.change} />}
          {state.area === 'commitments' && <CommitmentEditor draft={state.draft} change={session.change} modules={modules} />}
          {state.area === 'demands' && <ModuleLearningDemandForm draft={state.draft} change={session.change} modules={modules} />}
          <div className="planning-save-actions">
            <button type="submit" disabled={stale || !modulesLoaded || modulesLoading || !!moduleError}>{state.saving ? 'Wird gespeichert …' : `${areaLabels[state.area]} speichern`}</button>
            <button type="button" className="planning-secondary" onClick={() => session.reset(current, state.area, () => window.confirm(discardMessage))}>Änderungen verwerfen</button>
          </div>
        </fieldset>
      </form>
    </PlanningErrors.Provider>
    <div className="module-actions">
      <button type="button" className="planning-secondary" disabled={busy} onClick={() => { void reload() }}>Gespeicherten Stand neu laden</button>
      <Link to="/timetable/calendar">Zurück zum Wochenkalender</Link>
    </div>
  </section>
}

export default function PlanningSettingsPage() {
  const { document, hasLoaded, isLoading, error, store } = usePlanningSettings()
  if (!document || !hasLoaded) return <section className="planning-settings" aria-labelledby="planning-loading-title">
    <h1 id="planning-loading-title">Persönliche Planungseinstellungen</h1>
    {error ? <div className="module-error" role="alert"><p>{error.message}</p><p>Vorhandene Daten werden nicht zurückgesetzt.</p>
      <button type="button" disabled={isLoading} onClick={() => { void store.reload().catch(() => undefined) }}>Planungseinstellungen erneut laden</button></div>
      : <p role="status">Planungseinstellungen werden geladen …</p>}
  </section>
  return <PlanningEditor document={document} />
}
