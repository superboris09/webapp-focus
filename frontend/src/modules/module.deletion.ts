import type { StudyModule } from './module.types.ts'

/** Cancel never calls the store. Storage errors propagate without reporting success. */
export async function deleteModuleWithConfirmation(
  module: Pick<StudyModule, 'id' | 'name'>,
  remove: (id: string) => Promise<void>,
  confirm: (message: string) => boolean,
): Promise<boolean> {
  if (!confirm(`Modul „${module.name}“ endgültig löschen? Diese Aktion kann nicht rückgängig gemacht werden.`)) return false
  await remove(module.id)
  return true
}
