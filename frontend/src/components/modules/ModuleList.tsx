import { Link } from 'react-router-dom'
import type { ModuleDifficulty, StudyModule } from '../../modules/module.types'
import { demoModuleNavigation, type ModuleNavigation } from '../../modules/moduleNavigation'
import DeleteModuleButton from './DeleteModuleButton'

export const difficultyLabels: Record<ModuleDifficulty, string> = { easy: 'Leicht', medium: 'Mittel', hard: 'Schwer' }

export function formatExamDate(date: string | null): string {
  if (!date) return 'Noch kein Prüfungstermin'
  const [year, month, day] = date.split('-')
  return `${day}.${month}.${year}`
}

export default function ModuleList({ modules, navigation = demoModuleNavigation }: {
  modules: readonly StudyModule[]
  navigation?: ModuleNavigation
}) {
  return <ul className="module-list">
    {modules.map(module => <li key={module.id} className="module-card">
      <h2><Link to={navigation.detail(module.id)}>{module.name}</Link></h2>
      <p>{formatExamDate(module.examDate)} · {module.creditPoints.toLocaleString('de-DE')} CP</p>
      <p>Prüfungsversuch {module.examAttempt} · {difficultyLabels[module.difficulty]}</p>
      <div className="module-actions">
        <Link to={navigation.detail(module.id)}>Details anzeigen</Link>
        <Link to={navigation.edit(module.id)}>Bearbeiten</Link>
        <DeleteModuleButton module={module} />
      </div>
    </li>)}
  </ul>
}
