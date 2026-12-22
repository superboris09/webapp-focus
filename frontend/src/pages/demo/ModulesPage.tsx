import { Link } from 'react-router-dom'
import { useI18n } from '../../i18n'
import ModuleList from '../../components/modules/ModuleList'
import { useModules } from '../../modules/useModules'
import { demoModuleNavigation, type ModuleNavigation } from '../../modules/moduleNavigation'

export default function ModulesPage({ navigation = demoModuleNavigation }: { navigation?: ModuleNavigation }) {
  const { t } = useI18n()
  const { modules } = useModules()
  return <section aria-labelledby="modules-title">
    <h1 id="modules-title">{t('modules.yourModules')}</h1>
    {modules.length === 0 ? <div className="module-card">
      <p>{t('modules.empty')}</p>
      <Link className="module-button" to={navigation.create}>{t('modules.createFirst')}</Link>
    </div> : <>
      <Link className="module-button" to={navigation.create}>{t('modules.add')}</Link>
      <ModuleList modules={modules} navigation={navigation} />
    </>}
  </section>
}
