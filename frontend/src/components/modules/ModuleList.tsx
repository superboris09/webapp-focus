import { Link } from 'react-router-dom'
import { t } from '../../i18n/translate'
import { formatIsoDate } from '../../i18n/format'
import { useI18n } from '../../i18n'
import type { ModuleDifficulty, StudyModule } from '../../modules/module.types'
import { demoModuleNavigation, type ModuleNavigation } from '../../modules/moduleNavigation'
import DeleteModuleButton from './DeleteModuleButton'

export const difficultyLabels: Record<ModuleDifficulty, string> = new Proxy({} as Record<ModuleDifficulty, string>, {
  get: (_target, key) => typeof key === 'string' ? t(`modules.difficulty.${key}`) : undefined,
}) as Record<ModuleDifficulty, string>

export function formatExamDate(date: string | null): string {
  if (!date) return t('modules.noExamDate')
  return formatIsoDate(date)
}

export default function ModuleList({ modules, navigation = demoModuleNavigation }: {
  modules: readonly StudyModule[]
  navigation?: ModuleNavigation
}) {
  const { t, formatNumber } = useI18n()
  return <ul className="module-list">
    {modules.map(module => <li key={module.id} className="module-card">
      <h2><Link to={navigation.detail(module.id)}>{module.name}</Link></h2>
      <p>{formatExamDate(module.examDate)} · {formatNumber(module.creditPoints)} CP</p>
      <p>{t('modules.examAttemptLabel', { count: module.examAttempt })} · {t(`modules.difficulty.${module.difficulty}`)}</p>
      <div className="module-actions">
        <Link to={navigation.detail(module.id)}>{t('modules.details')}</Link>
        <Link to={navigation.edit(module.id)}>{t('modules.edit')}</Link>
        <DeleteModuleButton module={module} />
      </div>
    </li>)}
  </ul>
}
