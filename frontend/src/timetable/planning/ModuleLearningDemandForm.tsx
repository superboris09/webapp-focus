import type { StudyModule } from '../../modules/module.types'
import type { ModuleLearningDemand, PlanningSettings } from './types'
import type { DraftChange } from './WeeklyProfileForm'
import { FieldError, NumberField } from './PlanningFields'
import { setRemainingEstimate } from './editor'
import { Link } from 'react-router-dom'

export default function ModuleLearningDemandForm({ draft, change, modules }: { draft: PlanningSettings; change: DraftChange; modules: readonly StudyModule[] }) {
  function update(moduleId: string, apply: (settings: PlanningSettings, index: number) => void) {
    change(settings => {
      let index = settings.moduleDemands.findIndex(demand => demand.moduleId === moduleId)
      if (index < 0) {
        index = settings.moduleDemands.length
        settings.moduleDemands.push({ moduleId, remainingMinutes: null, weeklyTargetMinutes: null, progressPercent: null, estimateSource: null, estimateUpdatedAt: null })
      }
      apply(settings, index)
    })
  }
  const orphans = draft.moduleDemands.filter(demand => !modules.some(module => module.id === demand.moduleId))
  return <>
    <h2>Lernziele</h2>
    <p>Ein Wochenziel reicht für den Einstieg. Restaufwand und Fortschritt sind freiwillig. Leere Felder bleiben unbekannt; 0 ist ein ausdrücklich gesetzter Wert.</p>
    <FieldError path="moduleDemands" />
    {!modules.length && <p>Du hast noch keine Module. <Link to="/timetable/modules/new">Erstes Modul erstellen</Link></p>}
    <div className="planning-demand-list">{modules.map(module => {
      const index = draft.moduleDemands.findIndex(demand => demand.moduleId === module.id)
      const demand: ModuleLearningDemand | undefined = draft.moduleDemands[index]
      const path = index < 0 ? `newDemand.${module.id}` : `moduleDemands.${index}`
      return <fieldset key={module.id}><legend>{module.name}</legend><FieldError path={path} />
        <NumberField path={`${path}.weeklyTargetMinutes`} label="Gewünschte Lernstunden pro Woche (optional)" value={demand?.weeklyTargetMinutes ?? null} hours optional
          onChange={value => update(module.id, (settings, i) => { settings.moduleDemands[i].weeklyTargetMinutes = value })} />
        <details className="planning-advanced"><summary>Restaufwand und Fortschritt (optional)</summary>
          <NumberField path={`${path}.remainingMinutes`} label="Geschätzter verbleibender Lernaufwand (Stunden)" value={demand?.remainingMinutes ?? null} hours optional
            onChange={value => update(module.id, (settings, i) => setRemainingEstimate(settings, i, value))} />
          <NumberField path={`${path}.progressPercent`} label="Aktueller Lernfortschritt (%)" value={demand?.progressPercent ?? null} optional
            onChange={value => update(module.id, (settings, i) => { settings.moduleDemands[i].progressPercent = value })} />
          <small>Der Fortschritt wird nicht erneut vom verbleibenden Aufwand abgezogen.</small>
          {demand?.estimateUpdatedAt && <p>Schätzung: {demand.estimateSource === 'user' ? 'selbst angegeben' : 'abgeleitet'}, Stand {demand.estimateUpdatedAt.slice(0, 10).split('-').reverse().join('.')}.</p>}
        </details>
      </fieldset>
    })}</div>
    {orphans.length > 0 && <p>{orphans.length} Lernbedarfseinträge gehören zu inzwischen gelöschten Modulen. Sie bleiben unverändert erhalten.</p>}
  </>
}
