import { Link } from 'react-router-dom'
import ModuleList from '../../components/modules/ModuleList'
import { useModules } from '../../modules/useModules'
import { demoModuleNavigation, type ModuleNavigation } from '../../modules/moduleNavigation'

export default function ModulesPage({ navigation = demoModuleNavigation }: { navigation?: ModuleNavigation }) {
  const { modules } = useModules()
  return <section aria-labelledby="modules-title">
    <h1 id="modules-title">Deine Module</h1>
    {modules.length === 0 ? <div className="module-card">
      <p>Du hast noch keine Module angelegt. Erstelle dein erstes Modul mit Prüfungstermin und Lernschwierigkeit.</p>
      <Link className="module-button" to={navigation.create}>Erstes Modul erstellen</Link>
    </div> : <>
      <Link className="module-button" to={navigation.create}>Modul hinzufügen</Link>
      <ModuleList modules={modules} navigation={navigation} />
    </>}
  </section>
}
