import { useNavigate, useParams } from 'react-router-dom'
import { useI18n } from '../../i18n'
import ModuleForm from '../../components/modules/ModuleForm'
import { useModules } from '../../modules/useModules'
import type { ModuleInput } from '../../modules/module.types'
import { ModuleNotFound } from './ModuleDetailPage'
import { demoModuleNavigation, type ModuleNavigation } from '../../modules/moduleNavigation'

export default function ModuleEditorPage({ navigation = demoModuleNavigation }: { navigation?: ModuleNavigation }) {
  const { t } = useI18n()
  const { moduleId } = useParams()
  const { modules, create, update, isLoading, isSaving } = useModules()
  const navigate = useNavigate()
  const module = modules.find(item => item.id === moduleId)
  if (moduleId && !module) return <ModuleNotFound navigation={navigation} />

  async function save(input: ModuleInput) {
    if (moduleId) await update(moduleId, input)
    else await create(input)
    navigate(navigation.overview)
  }

  return <section>
    <h1>{moduleId ? t('modules.editModule') : t('modules.createModule')}</h1>
    <ModuleForm key={`${navigation.overview}:${moduleId ?? 'new'}`} initialModule={module}
      busy={isLoading || isSaving} onSave={save} cancelTo={navigation.overview} />
  </section>
}
