import { mt } from './moduleText.ts'
import type { StudyModule } from './module.types.ts'

/** Cancel never calls the store. Storage errors propagate without reporting success. */
export async function deleteModuleWithConfirmation(
  module: Pick<StudyModule, 'id' | 'name'>,
  remove: (id: string) => Promise<void>,
  confirm: (message: string) => boolean,
): Promise<boolean> {
  if (!confirm(mt('modules.confirmDelete', { name: module.name }))) return false
  await remove(module.id)
  return true
}
