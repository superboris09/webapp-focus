import type { ReactNode } from 'react'
import { FocusTimerContext, type FocusTimerValue } from './focusTimerContext'
import { useFocusTimerController } from './useFocusTimerController'

export type { FocusTimerValue }
export { FocusTimerFallbackProvider, useFocusTimer } from './focusTimerContext'

/**
 * One countdown for the whole app. Leaving the timer page does not stop it,
 * so a heads-up can show on another page. Closing the tab still ends the
 * saved session, the same way leaving the timer page used to.
 */
export function FocusTimerProvider({ children }: { children: ReactNode }) {
  const value = useFocusTimerController()
  return <FocusTimerContext.Provider value={value}>{children}</FocusTimerContext.Provider>
}
