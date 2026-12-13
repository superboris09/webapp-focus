import type { NoticePermission } from './schedule'

export function readNotificationPermission(): NoticePermission {
  if (typeof Notification === 'undefined') return 'unsupported'
  if (Notification.permission === 'granted' || Notification.permission === 'denied' || Notification.permission === 'default') {
    return Notification.permission
  }
  return 'unsupported'
}

/** Call this only from a click or key press. Never from page load. */
export async function askNotificationPermission(): Promise<NoticePermission> {
  if (typeof Notification === 'undefined') return 'unsupported'
  try {
    const result = await Notification.requestPermission()
    if (result === 'granted' || result === 'denied' || result === 'default') return result
    return 'unsupported'
  } catch {
    return 'denied'
  }
}

export function showBackgroundNotice(id: string, message: string): void {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  if (typeof document !== 'undefined' && document.visibilityState === 'visible') return
  try {
    new Notification('Focus', { body: message, tag: id, silent: true })
  } catch {
    /* the in-app note still shows when the tab is open */
  }
}
