import { createContext, useContext, type ReactNode } from 'react'
import { EMPTY_STUDY_LINK, type StudyLinkValue } from '../study-link/options'
import type { SessionMode } from './focusSession'
import type { Phase, SaveState } from './timerRun'

export type FocusTimerValue = {
  mode: SessionMode
  hours: string
  minutes: string
  seconds: string
  setHours: (value: string) => void
  setMinutes: (value: string) => void
  setSeconds: (value: string) => void
  duration: number
  remaining: number
  phase: Phase
  save: SaveState
  runId: string
  startedAt: string
  deadlineMs: number
  extendGeneration: number
  canExtend: boolean
  choosePreset: (minutes: number) => void
  chooseMode: (mode: SessionMode) => void
  start: () => void
  stop: () => void
  studyLink: StudyLinkValue
  setStudyLink: (value: StudyLinkValue) => void
  extend: (extraSeconds?: number) => boolean
  applyVisitMinutes: (value: string | null) => void
}

export const FocusTimerContext = createContext<FocusTimerValue | null>(null)

const FALLBACK_TIMER: FocusTimerValue = {
  mode: 'work',
  hours: '0',
  minutes: '30',
  seconds: '0',
  setHours: () => {},
  setMinutes: () => {},
  setSeconds: () => {},
  duration: 30 * 60,
  remaining: 30 * 60,
  phase: 'idle',
  save: 'idle',
  runId: '',
  startedAt: '',
  deadlineMs: 0,
  extendGeneration: 0,
  canExtend: false,
  choosePreset: () => {},
  chooseMode: () => {},
  start: () => {},
  stop: () => {},
  studyLink: EMPTY_STUDY_LINK,
  setStudyLink: () => {},
  extend: () => false,
  applyVisitMinutes: () => {},
}

export function useFocusTimer(): FocusTimerValue {
  const value = useContext(FocusTimerContext)
  if (!value) throw new Error('The focus timer is not available here')
  return value
}

/** Idle timer used when the live provider cannot stay mounted. */
export function FocusTimerFallbackProvider({ children }: { children: ReactNode }) {
  return <FocusTimerContext.Provider value={FALLBACK_TIMER}>{children}</FocusTimerContext.Provider>
}
