import type { StudyModule } from '../../modules/module.types'
import type { ModuleLearningDemand, PlanningSettings } from './types'
import type { DraftChange } from './WeeklyProfileForm'
import { FieldError, NumberField } from './PlanningFields'
import { setRemainingEstimate } from './editor'
import { Link } from 'react-router-dom'
import { useI18n } from '../../i18n'
import { formatIsoDate } from '../../i18n/format'

export default function ModuleLearningDemandForm({ draft, change, modules }: { draft: PlanningSettings; change: DraftChange; modules: readonly StudyModule[] }) {
  const { t } = useI18n()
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
    <h2>{t('timetable.planning.goalsTitle')}</h2>
    <p>{t('timetable.planning.goalsIntro')}</p>
    <FieldError path="moduleDemands" />
    {!modules.length && <p>{t('timetable.planning.noModules')} <Link to="/timetable/modules/new">{t('timetable.planning.createFirst')}</Link></p>}
    <div className="planning-demand-list">{modules.map(module => {
      const index = draft.moduleDemands.findIndex(demand => demand.moduleId === module.id)
      const demand: ModuleLearningDemand | undefined = draft.moduleDemands[index]
      const path = index < 0 ? `newDemand.${module.id}` : `moduleDemands.${index}`
      return <fieldset key={module.id}><legend>{module.name}</legend><FieldError path={path} />
        <NumberField path={`${path}.weeklyTargetMinutes`} label={t('timetable.planning.weeklyHours')} value={demand?.weeklyTargetMinutes ?? null} hours optional
          onChange={value => update(module.id, (settings, i) => { settings.moduleDemands[i].weeklyTargetMinutes = value })} />
        <details className="planning-advanced"><summary>{t('timetable.planning.remainingProgress')}</summary>
          <NumberField path={`${path}.remainingMinutes`} label={t('timetable.planning.remainingHours')} value={demand?.remainingMinutes ?? null} hours optional
            onChange={value => update(module.id, (settings, i) => setRemainingEstimate(settings, i, value))} />
          <NumberField path={`${path}.progressPercent`} label={t('timetable.planning.progressPercent')} value={demand?.progressPercent ?? null} optional
            onChange={value => update(module.id, (settings, i) => { settings.moduleDemands[i].progressPercent = value })} />
          <small>{t('timetable.planning.progressHint')}</small>
          {demand?.estimateUpdatedAt && <p>{t('timetable.planning.estimate', { source: demand.estimateSource === 'user' ? t('timetable.planning.estimateUser') : t('timetable.planning.estimateDerived'), date: formatIsoDate(demand.estimateUpdatedAt.slice(0, 10)) })}</p>}
        </details>
      </fieldset>
    })}</div>
    {orphans.length > 0 && <p>{t('timetable.planning.orphanDemands', { count: orphans.length })}</p>}
  </>
}
