export const POMODORO_HREF = '/timer'
export const POMODORO_TITLE = 'Pomodoro'
export const POMODORO_ACTION = 'Open timer'
export const TIMETABLE_HREF = '/timetable'
export const PERFORMANCE_HREF = '/performance'
export const PERFORMANCE_TITLE = 'Performance'

export type FeatureOption = {
  id: string
  label: string
  available: boolean
  href: string
}

/** Frontend-only select list. Locked rows stay visible and never navigate. */
export const FEATURE_MENU: FeatureOption[] = [
  { id: 'pomodoro', label: POMODORO_TITLE, available: true, href: POMODORO_HREF },
  { id: 'timetable', label: 'Timetable', available: true, href: TIMETABLE_HREF },
  { id: 'performance', label: PERFORMANCE_TITLE, available: true, href: PERFORMANCE_HREF },
  { id: 'notes', label: 'Notes', available: true, href: '/notes' },
  { id: 'brain-dump', label: 'Brain dump', available: true, href: '/brain-dump' },
  { id: 'check-in', label: 'Check-in', available: true, href: '/check-in' },
  { id: 'reflection', label: 'Weekly reflection', available: true, href: '/reflection' },
  { id: 'quiz', label: 'Quiz', available: false, href: '' },
  { id: 'chat', label: 'Chat', available: false, href: '' },
]

export const INITIAL_FEATURE_ID = FEATURE_MENU[0].id

export function featureAction(item: FeatureOption): string {
  return item.id === 'pomodoro' ? POMODORO_ACTION : `Open ${item.label}`
}

export type FeatureInput = { type: 'hover'; id: string } | { type: 'key'; key: string }

export type FeatureResult = {
  focusId: string
  navigateTo: string | null
  soon: boolean
}

export type PuppyBeat = 'glance' | 'track' | 'hop'

/**
 * After the focused row changes, the portrait stops, glances at the camera,
 * tracks that row, then returns to a quiet breath. Reduced motion snaps to the tracked pose.
 */
export function puppySchedule(reduced: boolean): Array<{ beat: PuppyBeat; at: number }> {
  if (reduced) return [{ beat: 'track', at: 0 }]
  return [
    { beat: 'glance', at: 0 },
    { beat: 'track', at: 500 },
    { beat: 'hop', at: 960 },
  ]
}

/** Shift the hero artwork toward the focused row. Reduced motion stays framed. */
export function heroPan(
  focusId: string,
  reduced: boolean,
  menu: readonly FeatureOption[] = FEATURE_MENU,
): { x: number; y: number } {
  if (reduced) return { x: 0, y: 0 }
  const index = menu.findIndex((item) => item.id === focusId)
  const current = index < 0 ? 0 : index
  const centered = current / Math.max(1, menu.length - 1) - 0.5
  const x = Math.round(centered * 72)
  const y = Math.round(centered * -48)
  return { x: x === 0 ? 0 : x, y: y === 0 ? 0 : y }
}

/**
 * The same shift as heroPan, traced from the first row to the last.
 * A landing page can follow scroll with this. Reduced motion stays framed.
 */
export function heroPanAlong(
  unit: number,
  reduced: boolean,
  menu: readonly FeatureOption[] = FEATURE_MENU,
): { x: number; y: number } {
  if (reduced || menu.length === 0) return { x: 0, y: 0 }
  const start = heroPan(menu[0].id, false, menu)
  const end = heroPan(menu[menu.length - 1].id, false, menu)
  const t = Math.min(1, Math.max(0, unit))
  if (!Number.isFinite(t)) return start
  const x = Math.round(start.x + (end.x - start.x) * t)
  const y = Math.round(start.y + (end.y - start.y) * t)
  return { x: x === 0 ? 0 : x, y: y === 0 ? 0 : y }
}

/** Head tilt that matches a heroPan y, in the same range the menu rows use. */
export function heroLook(panY: number, reduced: boolean): number {
  if (reduced) return 0
  return Math.max(-20, Math.min(22, Math.round(-panY * (20 / 24))))
}

export function applyFeatureInput(
  focusId: string,
  input: FeatureInput,
  menu: readonly FeatureOption[] = FEATURE_MENU,
): FeatureResult {
  const stay = (id: string): FeatureResult => ({ focusId: id, navigateTo: null, soon: false })
  const index = menu.findIndex((item) => item.id === focusId)
  const current = index < 0 ? 0 : index

  if (input.type === 'hover') {
    const next = menu.find((item) => item.id === input.id)
    return stay(next ? next.id : menu[current]?.id ?? focusId)
  }

  if (input.key === 'ArrowDown') return stay(menu[(current + 1) % menu.length].id)
  if (input.key === 'ArrowUp') return stay(menu[(current - 1 + menu.length) % menu.length].id)

  if (input.key === 'Enter' || input.key === ' ') {
    const item = menu[current]
    if (!item) return stay(focusId)
    if (item.available && item.href) return { focusId: item.id, navigateTo: item.href, soon: false }
    return { focusId: item.id, navigateTo: null, soon: true }
  }

  return stay(menu[current]?.id ?? focusId)
}
