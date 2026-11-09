import { Link } from 'react-router-dom'
import type { ModuleDifficulty, StudyModule } from '../../modules/module.types'

export const difficultyLabels: Record<ModuleDifficulty, string> = { easy: 'Leicht', medium: 'Mittel', hard: 'Schwer' }

export function formatExamDate(date: string | null): string {
  if (!date) return 'Noch kein Prüfungstermin'
  const [year, month, day] = date.split('-')
  return `${day}.${month}.${year}`
}

export default function ModuleList({ modules }: { modules: readonly StudyModule[] }) {
  return <ul className="focus-demo-module-list">
    {modules.map(module => <li key={module.id} className="focus-demo-card">
      <h2><Link to={`/demo/modules/${module.id}`}>{module.name}</Link></h2>
      <p>{formatExamDate(module.examDate)} · {module.creditPoints.toLocaleString('de-DE')} CP</p>
      <p>Prüfungsversuch {module.examAttempt} · {difficultyLabels[module.difficulty]}</p>
      <div className="focus-demo-actions">
        <Link to={`/demo/modules/${module.id}`}>Details anzeigen</Link>
        <Link to={`/demo/modules/${module.id}/edit`}>Bearbeiten</Link>
      </div>
    </li>)}
  </ul>
}
