/**
 * The account id this browser last saw from a real sign-in response.
 * It is used to label a copy made while the network is down.
 * It is not proof of who is signed in, and a missing id is never filled from it.
 */

export const DEVICE_USER_KEY = 'focus.device.user'
const DEVICE_USER_NAME_KEY = 'focus.device.user.name'

export type DeviceStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export function rememberDeviceUser(storage: DeviceStorage, userId: string, username?: string): void {
  if (!userId || userId === 'guest') return
  try {
    storage.setItem(DEVICE_USER_KEY, userId)
    if (username) storage.setItem(DEVICE_USER_NAME_KEY, username)
  } catch {
    /* the id from this response can still label the copy in memory */
  }
}

export function forgetDeviceUser(storage: DeviceStorage): void {
  try {
    storage.removeItem(DEVICE_USER_KEY)
    storage.removeItem(DEVICE_USER_NAME_KEY)
  } catch {
    /* a later read treats a missing key as nobody remembered */
  }
}

export function rememberedDeviceName(storage: DeviceStorage): string {
  try {
    const value = storage.getItem(DEVICE_USER_NAME_KEY)
    return value && value !== 'guest' ? value : ''
  } catch {
    return ''
  }
}

export function rememberedDeviceUser(storage: DeviceStorage): string | null {
  try {
    const value = storage.getItem(DEVICE_USER_KEY)
    if (!value || value === 'guest') return null
    return value
  } catch {
    return null
  }
}
