import { useNavigate, useParams } from 'react-router-dom'
import ModuleForm from '../../components/modules/ModuleForm'
import { useModules } from '../../modules/useModules'
import type { ModuleInput } from '../../modules/module.types'
import { ModuleNotFound } from './ModuleDetailPage'
import { demoModuleNavigation, type ModuleNavigation } from '../../modules/moduleNavigation'

export default function ModuleEditorPage({ navigation = demoModuleNavigation }: { navigation?: ModuleNavigation }) {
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
    <h1>{moduleId ? 'Modul bearbeiten' : 'Modul erstellen'}</h1>
    <ModuleForm key={`${navigation.overview}:${moduleId ?? 'new'}`} initialModule={module}
      busy={isLoading || isSaving} onSave={save} cancelTo={navigation.overview} />
  </section>
}
