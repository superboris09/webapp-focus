export const POMODORO_HREF = '/timer'
export const POMODORO_TITLE = 'Pomodoro'
export const POMODORO_ACTION = 'Open timer'

export type FeatureOption = {
  id: string
  label: string
  available: boolean
  href: string
}

/** Frontend-only select list. Locked rows stay visible and never navigate. */
export const FEATURE_MENU: FeatureOption[] = [
  { id: 'pomodoro', label: POMODORO_TITLE, available: true, href: POMODORO_HREF },
  { id: 'timetable', label: 'Timetable', available: false, href: '' },
  { id: 'notes', label: 'Notes', available: false, href: '' },
  { id: 'quiz', label: 'Quiz', available: false, href: '' },
  { id: 'chat', label: 'Chat', available: false, href: '' },
]

export const INITIAL_FEATURE_ID = FEATURE_MENU[0].id

export type FeatureInput = { type: 'hover'; id: string } | { type: 'key'; key: string }

export type FeatureResult = {
  focusId: string
  navigateTo: string | null
  soon: boolean
}

export type PuppyBeat = 'glance' | 'track' | 'hop'

/**
 * After the focused row changes, the puppy stops and glances at the camera,
 * tracks that row, then hops. Reduced motion snaps to the tracked pose.
 */
export function puppySchedule(reduced: boolean): Array<{ beat: PuppyBeat; at: number }> {
  if (reduced) return [{ beat: 'track', at: 0 }]
  return [
    { beat: 'glance', at: 0 },
    { beat: 'track', at: 360 },
    { beat: 'hop', at: 820 },
  ]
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
