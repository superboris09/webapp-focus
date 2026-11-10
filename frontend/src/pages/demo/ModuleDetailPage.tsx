import { Link, useNavigate, useParams } from 'react-router-dom'
import DeleteModuleButton from '../../components/modules/DeleteModuleButton'
import { difficultyLabels, formatExamDate } from '../../components/modules/ModuleList'
import { useModules } from '../../modules/useModules'
import { demoModuleNavigation, type ModuleNavigation } from '../../modules/moduleNavigation'

export function ModuleNotFound({ navigation = demoModuleNavigation }: { navigation?: ModuleNavigation }) {
  return <section><h1>Modul nicht gefunden</h1>
    <p>Unter dieser Adresse ist kein gespeichertes Modul vorhanden.</p>
    <Link to={navigation.overview}>Zur Modulübersicht</Link>
  </section>
}

export default function ModuleDetailPage({ navigation = demoModuleNavigation }: { navigation?: ModuleNavigation }) {
  const { moduleId } = useParams()
  const navigate = useNavigate()
  const { modules } = useModules()
  const module = modules.find(item => item.id === moduleId)
  if (!module) return <ModuleNotFound navigation={navigation} />
  return <section>
    <h1>{module.name}</h1>
    <dl className="module-details module-card">
      <dt>Prüfungstermin</dt><dd>{formatExamDate(module.examDate)}</dd>
      <dt>Credit Points</dt><dd>{module.creditPoints.toLocaleString('de-DE')} CP</dd>
      <dt>Prüfungsversuch</dt><dd>{module.examAttempt}</dd>
      <dt>Schwierigkeit</dt><dd>{difficultyLabels[module.difficulty]}</dd>
    </dl>
    <div className="module-actions">
      <Link className="module-button" to={navigation.edit(module.id)}>Modul bearbeiten</Link>
      <Link to={navigation.overview}>Zur Modulübersicht</Link>
      <DeleteModuleButton module={module} onDeleted={() => navigate(navigation.overview)} />
    </div>
  </section>
}
