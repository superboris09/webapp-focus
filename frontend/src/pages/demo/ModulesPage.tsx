import { Link } from 'react-router-dom'
import ModuleList from '../../components/modules/ModuleList'
import { useModules } from '../../modules/useModules'

export default function ModulesPage() {
  const { modules } = useModules()
  return <section aria-labelledby="demo-modules-title">
    <h1 id="demo-modules-title">Deine Module</h1>
    {modules.length === 0 ? <div className="focus-demo-card">
      <p>Du hast noch keine Module angelegt. Erstelle dein erstes Modul mit Prüfungstermin und Lernschwierigkeit.</p>
      <Link className="focus-demo-button" to="/demo/modules/new">Erstes Modul erstellen</Link>
    </div> : <>
      <Link className="focus-demo-button" to="/demo/modules/new">Modul hinzufügen</Link>
      <ModuleList modules={modules} />
    </>}
  </section>
}
