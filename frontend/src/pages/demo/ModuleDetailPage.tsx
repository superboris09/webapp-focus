import { Link, useNavigate, useParams } from 'react-router-dom'
import { useI18n } from '../../i18n'
import DeleteModuleButton from '../../components/modules/DeleteModuleButton'
import { formatExamDate } from '../../components/modules/ModuleList'
import { useModules } from '../../modules/useModules'
import { demoModuleNavigation, type ModuleNavigation } from '../../modules/moduleNavigation'

export function ModuleNotFound({ navigation = demoModuleNavigation }: { navigation?: ModuleNavigation }) {
  const { t } = useI18n()
  return <section><h1>{t('modules.notFoundTitle')}</h1>
    <p>{t('modules.notFoundBody')}</p>
    <Link to={navigation.overview}>{t('modules.backToOverview')}</Link>
  </section>
}

export default function ModuleDetailPage({ navigation = demoModuleNavigation }: { navigation?: ModuleNavigation }) {
  const { t, formatNumber } = useI18n()
  const { moduleId } = useParams()
  const navigate = useNavigate()
  const { modules } = useModules()
  const module = modules.find(item => item.id === moduleId)
  if (!module) return <ModuleNotFound navigation={navigation} />
  return <section>
    <h1>{module.name}</h1>
    <dl className="module-details module-card">
      <dt>{t('modules.examDate')}</dt><dd>{formatExamDate(module.examDate)}</dd>
      <dt>{t('modules.creditPointsLabel')}</dt><dd>{formatNumber(module.creditPoints)} CP</dd>
      <dt>{t('modules.examAttemptTitle')}</dt><dd>{module.examAttempt}</dd>
      <dt>{t('modules.difficultyTitle')}</dt><dd>{t(`modules.difficulty.${module.difficulty}`)}</dd>
    </dl>
    <div className="module-actions">
      <Link className="module-button" to={navigation.edit(module.id)}>{t('modules.editModule')}</Link>
      <Link to={navigation.overview}>{t('modules.backToOverview')}</Link>
      <DeleteModuleButton module={module} onDeleted={() => navigate(navigation.overview)} />
    </div>
  </section>
}
