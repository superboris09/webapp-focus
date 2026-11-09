import { Link, useParams } from 'react-router-dom'
import { difficultyLabels, formatExamDate } from '../../components/modules/ModuleList'
import { useModules } from '../../modules/useModules'

export function ModuleNotFound() {
  return <section><h1>Modul nicht gefunden</h1>
    <p>Unter dieser Adresse ist kein gespeichertes Modul vorhanden.</p>
    <Link to="/demo/modules">Zur Modulübersicht</Link>
  </section>
}

export default function ModuleDetailPage() {
  const { moduleId } = useParams()
  const { modules } = useModules()
  const module = modules.find(item => item.id === moduleId)
  if (!module) return <ModuleNotFound />
  return <section>
    <h1>{module.name}</h1>
    <dl className="focus-demo-details focus-demo-card">
      <dt>Prüfungstermin</dt><dd>{formatExamDate(module.examDate)}</dd>
      <dt>Credit Points</dt><dd>{module.creditPoints.toLocaleString('de-DE')} CP</dd>
      <dt>Prüfungsversuch</dt><dd>{module.examAttempt}</dd>
      <dt>Schwierigkeit</dt><dd>{difficultyLabels[module.difficulty]}</dd>
    </dl>
    <div className="focus-demo-actions">
      <Link className="focus-demo-button" to={`/demo/modules/${module.id}/edit`}>Modul bearbeiten</Link>
      <Link to="/demo/modules">Zur Modulübersicht</Link>
    </div>
  </section>
}
