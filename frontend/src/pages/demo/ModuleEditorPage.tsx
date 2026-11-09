import { useNavigate, useParams } from 'react-router-dom'
import ModuleForm from '../../components/modules/ModuleForm'
import { useModules } from '../../modules/useModules'
import type { ModuleInput } from '../../modules/module.types'
import { ModuleNotFound } from './ModuleDetailPage'

export default function ModuleEditorPage() {
  const { moduleId } = useParams()
  const { modules, create, update, isLoading, isSaving } = useModules()
  const navigate = useNavigate()
  const module = modules.find(item => item.id === moduleId)
  if (moduleId && !module) return <ModuleNotFound />

  async function save(input: ModuleInput) {
    if (moduleId) await update(moduleId, input)
    else await create(input)
    navigate('/demo/modules')
  }

  return <section>
    <h1>{moduleId ? 'Modul bearbeiten' : 'Modul erstellen'}</h1>
    <ModuleForm key={moduleId ?? 'new'} initialModule={module} busy={isLoading || isSaving} onSave={save} />
  </section>
}
