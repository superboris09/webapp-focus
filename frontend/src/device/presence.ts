import { readAccountSession, type AccountSession, type Student } from '../identity/accountClient'
import type { Viewer } from './owner'
import { forgetDeviceUser, rememberedDeviceName, rememberedDeviceUser, rememberDeviceUser, type DeviceStorage } from './session'

export type Presence =
  | { mode: 'student'; userId: string; guest?: boolean }
  | { mode: 'guest'; userId: null }
  | { mode: 'offline'; userId: string | null }

/**
 * Who this page may treat as the current person.
 * A signed-in id comes only from the account response.
 * Signed out clears the remembered id, so a later offline save is not labeled with that account.
 * If the account cannot be reached, the last signed-in id can label a local copy.
 * A response that does not name an account does not borrow that id.
 */
/** The person whose on-device copies this screen may show. Nobody remembered means the guest view. */
export function viewerFor(presence: { userId: string | null }): Viewer {
  return presence.userId ?? 'guest'
}

/** A 401 from the account check means this browser is signed out. A network miss keeps the remembered person. */
export function applyHeaderSession(storage: DeviceStorage, session: AccountSession): Student | null {
  if (session.state === 'out') {
    forgetDeviceUser(storage)
    return null
  }
  if (session.state === 'in') {
    rememberDeviceUser(storage, session.student.id, session.student.username)
    return session.student
  }
  if (session.state === 'down') {
    const id = rememberedDeviceUser(storage)
    if (!id) return null
    return { id, username: rememberedDeviceName(storage), email: '' }
  }
  return null
}

/** A logout that the account accepted. The remembered id is cleared here, not on a later page load. */
export function completeLogout(storage: DeviceStorage): void {
  forgetDeviceUser(storage)
}

/** A page heard 401. The remembered account is cleared the same way on every screen. */
export function noteSignedOut(storage: DeviceStorage): void {
  forgetDeviceUser(storage)
}

/**
 * A 401 on some other request is not enough to sign the student out.
 * Only `/api/me` saying signed out clears the remembered account.
 * A network miss keeps it.
 */
export async function signedOutForCertain(storage: DeviceStorage): Promise<boolean> {
  const session = await readAccountSession()
  if (session.state === 'out') {
    forgetDeviceUser(storage)
    return true
  }
  if (session.state === 'in') {
    rememberDeviceUser(storage, session.student.id, session.student.username)
  }
  return false
}

export async function readPresence(storage: DeviceStorage): Promise<Presence> {
  const session = await readAccountSession()
  if (session.state === 'out') {
    forgetDeviceUser(storage)
    return { mode: 'guest', userId: null }
  }
  if (session.state === 'down') return { mode: 'offline', userId: rememberedDeviceUser(storage) }
  if (session.state === 'blank') return { mode: 'offline', userId: null }
  rememberDeviceUser(storage, session.student.id, session.student.username)
  return session.student.isGuest === true
    ? { mode: 'student', userId: session.student.id, guest: true }
    : { mode: 'student', userId: session.student.id }
}
