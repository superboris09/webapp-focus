import { readAccountSession } from '../identity/accountClient'
import { forgetDeviceUser, rememberedDeviceUser, rememberDeviceUser, type DeviceStorage } from './session'

export type Presence =
  | { mode: 'student'; userId: string }
  | { mode: 'guest'; userId: null }
  | { mode: 'offline'; userId: string | null }

/**
 * Who this page may treat as the current person.
 * A signed-in id comes only from the account response.
 * Signed out clears the remembered id, so a later offline save is not labeled with that account.
 * If the account cannot be reached, the last signed-in id can label a local copy.
 * A response that does not name an account does not borrow that id.
 */
export async function readPresence(storage: DeviceStorage): Promise<Presence> {
  const session = await readAccountSession()
  if (session.state === 'out') {
    forgetDeviceUser(storage)
    return { mode: 'guest', userId: null }
  }
  if (session.state === 'down') return { mode: 'offline', userId: rememberedDeviceUser(storage) }
  if (session.state === 'blank') return { mode: 'offline', userId: null }
  rememberDeviceUser(storage, session.student.id)
  return { mode: 'student', userId: session.student.id }
}
