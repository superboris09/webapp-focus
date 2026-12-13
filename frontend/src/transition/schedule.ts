/**
 * When a heads-up is due.
 * Remaining time comes from a deadline timestamp, never from how many ticks ran.
 * Pause, skip, and reset produce nothing. A short session or a jump while the
 * tab was asleep produces one note, and the other lead times are marked used.
 */

import { remainingWholeSeconds } from '../focus/timerRun'
import { isLeadMinute, type LeadMinute } from './model'

export type SessionMode = 'work' | 'pause'
export type ClockPhase = 'idle' | 'running' | 'paused' | 'finished'
export type FinishReason = 'completed' | 'skipped' | null

export type RunClock = {
  runId: string
  mode: SessionMode
  phase: ClockPhase
  deadlineMs: number | null
  pausedRemaining: number | null
  extendGeneration: number
  finishReason: FinishReason
}

export type Notice = {
  id: string
  runId: string
  kind: 'lead' | 'switch'
  leadMinute: LeadMinute | null
  mode: SessionMode
  message: string
  canExtend: boolean
}

export type DueResult = {
  show: Notice | null
  claimIds: string[]
}

export type ClaimMap = Record<string, number>

export type NoticePermission = 'granted' | 'denied' | 'default' | 'unsupported'

const NONE: DueResult = { show: null, claimIds: [] }
const CLAIM_TTL_MS = 7 * 24 * 60 * 60 * 1000

export function idleClock(): RunClock {
  return {
    runId: '',
    mode: 'work',
    phase: 'idle',
    deadlineMs: null,
    pausedRemaining: null,
    extendGeneration: 0,
    finishReason: null,
  }
}

export function startClock(input: { runId: string; mode: SessionMode; deadlineMs: number }): RunClock {
  return {
    runId: input.runId,
    mode: input.mode,
    phase: 'running',
    deadlineMs: input.deadlineMs,
    pausedRemaining: null,
    extendGeneration: 0,
    finishReason: null,
  }
}

export function clockRemaining(clock: RunClock, nowMs: number): number {
  if (clock.phase === 'paused') return Math.max(0, Math.floor(clock.pausedRemaining ?? 0))
  if (clock.phase !== 'running' || clock.deadlineMs === null) return 0
  return remainingWholeSeconds(clock.deadlineMs, nowMs)
}

export function pauseClock(clock: RunClock, nowMs: number): RunClock {
  if (clock.phase !== 'running') return clock
  return {
    ...clock,
    phase: 'paused',
    pausedRemaining: clockRemaining(clock, nowMs),
    deadlineMs: null,
    finishReason: null,
  }
}

export function resumeClock(clock: RunClock, nowMs: number): RunClock {
  if (clock.phase !== 'paused') return clock
  const remaining = Math.max(0, Math.floor(clock.pausedRemaining ?? 0))
  if (remaining <= 0) return finishClock(clock, 'completed')
  return {
    ...clock,
    phase: 'running',
    deadlineMs: nowMs + remaining * 1000,
    pausedRemaining: null,
    finishReason: null,
  }
}

export function skipClock(clock: RunClock): RunClock {
  if (clock.phase !== 'running' && clock.phase !== 'paused') return clock
  return finishClock(clock, 'skipped')
}

export function resetClock(): RunClock {
  return idleClock()
}

export function finishClock(clock: RunClock, reason: 'completed' | 'skipped'): RunClock {
  return {
    ...clock,
    phase: 'finished',
    deadlineMs: null,
    pausedRemaining: 0,
    finishReason: reason,
  }
}

export function extendClock(clock: RunClock, extraSeconds: number, nowMs: number): RunClock | null {
  if (clock.phase !== 'running' || clock.deadlineMs === null) return null
  if (!Number.isInteger(extraSeconds) || extraSeconds < 1) return null
  if (clockRemaining(clock, nowMs) < 1) return null
  return {
    ...clock,
    deadlineMs: clock.deadlineMs + extraSeconds * 1000,
    extendGeneration: clock.extendGeneration + 1,
  }
}

export function noticeId(clock: RunClock, kind: Notice['kind'], lead: LeadMinute | null): string {
  return `${clock.runId}:${clock.extendGeneration}:${kind}:${lead === null ? 'switch' : String(lead)}`
}

export function evaluateTransition(
  clock: RunClock,
  settings: { enabled: boolean; leadMinutes: readonly LeadMinute[] },
  nowMs: number,
  claims: Readonly<ClaimMap>,
): DueResult {
  if (!settings.enabled || clock.runId.length === 0) return NONE
  if (clock.phase === 'idle' || clock.phase === 'paused') return NONE
  if (clock.phase === 'finished') {
    if (clock.finishReason === 'skipped') return NONE
    const id = noticeId(clock, 'switch', null)
    if (claims[id] !== undefined) return NONE
    return { show: switchNotice(clock), claimIds: [id] }
  }

  const remaining = clockRemaining(clock, nowMs)
  if (remaining <= 0) return NONE
  const due = [...settings.leadMinutes]
    .filter((lead) => isLeadMinute(lead) && remaining <= lead * 60)
    .sort((left, right) => left - right)
  if (due.length === 0) return NONE
  const unclaimed = due.filter((lead) => claims[noticeId(clock, 'lead', lead)] === undefined)
  const smallest = unclaimed[0]
  if (smallest === undefined) return NONE
  return {
    show: leadNotice(clock, smallest, remaining),
    claimIds: due.map((lead) => noticeId(clock, 'lead', lead)),
  }
}

export function readClaims(raw: string | null, nowMs: number): ClaimMap {
  if (!raw) return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    return {}
  }
  if (!isRecord(parsed)) return {}
  const claims: ClaimMap = {}
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    if (nowMs - value > CLAIM_TTL_MS) continue
    claims[key] = value
  }
  return claims
}

export function claimFresh(
  claims: Readonly<ClaimMap>,
  ids: readonly string[],
  nowMs: number,
): { claims: ClaimMap; fresh: string[] } {
  const next: ClaimMap = { ...claims }
  const fresh: string[] = []
  for (const id of ids) {
    if (next[id] !== undefined) continue
    next[id] = nowMs
    fresh.push(id)
  }
  return { claims: next, fresh }
}

export function serializeClock(clock: RunClock): string {
  return JSON.stringify(clock)
}

export function parseClock(raw: string | null): RunClock | null {
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    return null
  }
  if (!isRecord(parsed)) return null
  if (typeof parsed.runId !== 'string') return null
  if (parsed.mode !== 'work' && parsed.mode !== 'pause') return null
  if (parsed.phase !== 'idle' && parsed.phase !== 'running' && parsed.phase !== 'paused' && parsed.phase !== 'finished') {
    return null
  }
  if (parsed.deadlineMs !== null && typeof parsed.deadlineMs !== 'number') return null
  if (parsed.pausedRemaining !== null && typeof parsed.pausedRemaining !== 'number') return null
  if (typeof parsed.extendGeneration !== 'number' || !Number.isInteger(parsed.extendGeneration)) return null
  if (parsed.finishReason !== null && parsed.finishReason !== 'completed' && parsed.finishReason !== 'skipped') return null
  return {
    runId: parsed.runId,
    mode: parsed.mode,
    phase: parsed.phase,
    deadlineMs: typeof parsed.deadlineMs === 'number' ? parsed.deadlineMs : null,
    pausedRemaining: typeof parsed.pausedRemaining === 'number' ? parsed.pausedRemaining : null,
    extendGeneration: parsed.extendGeneration,
    finishReason: parsed.finishReason === 'completed' || parsed.finishReason === 'skipped' ? parsed.finishReason : null,
  }
}

export function presentationFor(input: {
  visibility: 'visible' | 'hidden'
  soundEnabled: boolean
  backgroundEnabled: boolean
  permission: NoticePermission
}): { toast: boolean; sound: boolean; notification: boolean } {
  const toast = input.visibility === 'visible'
  return {
    toast,
    sound: toast && input.soundEnabled,
    notification: !toast && input.backgroundEnabled && input.permission === 'granted',
  }
}

/** Permission is asked only after the person turns background notes on. */
export function shouldAskNotificationPermission(input: { userTurnedOn: boolean; permission: NoticePermission }): boolean {
  return input.userTurnedOn && input.permission === 'default'
}

/**
 * While the tab is hidden, wait until the next real boundary.
 * While it is visible, look again once a second. Both paths read the deadline.
 */
export function nextCheckDelay(
  clock: RunClock,
  leadMinutes: readonly LeadMinute[],
  nowMs: number,
  hidden: boolean,
): number {
  if (!hidden || clock.phase !== 'running' || clock.deadlineMs === null) return 1000
  const remainingMs = clock.deadlineMs - nowMs
  if (remainingMs <= 0) return 1000
  let wait = remainingMs
  for (const lead of leadMinutes) {
    const at = remainingMs - lead * 60 * 1000
    if (at > 0 && at < wait) wait = at
  }
  return Math.max(250, Math.min(wait, 60 * 60 * 1000))
}

export function leadMessage(mode: SessionMode, lead: LeadMinute, remainingSeconds: number): string {
  const nearLead = remainingSeconds >= lead * 60 - 15
  if (mode === 'pause') {
    if (!nearLead || remainingSeconds < 45) return `Your break ends in about ${humanSpan(remainingSeconds)}.`
    return `Your break ends in ${quantity(lead, 'minute')}.`
  }
  if (!nearLead || remainingSeconds < 45) return `About ${humanSpan(remainingSeconds)} left in this focus session.`
  return `${quantity(lead, 'minute')} left in this focus session.`
}

function leadNotice(clock: RunClock, lead: LeadMinute, remaining: number): Notice {
  return {
    id: noticeId(clock, 'lead', lead),
    runId: clock.runId,
    kind: 'lead',
    leadMinute: lead,
    mode: clock.mode,
    message: leadMessage(clock.mode, lead, remaining),
    canExtend: clock.mode === 'work',
  }
}

function switchNotice(clock: RunClock): Notice {
  return {
    id: noticeId(clock, 'switch', null),
    runId: clock.runId,
    kind: 'switch',
    leadMinute: null,
    mode: clock.mode,
    message:
      clock.mode === 'pause'
        ? 'Your break is wrapping up. You can start again whenever you are ready.'
        : 'This focus session is wrapping up. A break can wait until you want it.',
    canExtend: false,
  }
}

function quantity(amount: number, unit: string): string {
  return `${amount} ${unit}${amount === 1 ? '' : 's'}`
}

function humanSpan(totalSeconds: number): string {
  const safe = Math.max(1, Math.round(totalSeconds))
  if (safe >= 90) return quantity(Math.max(1, Math.round(safe / 60)), 'minute')
  if (safe >= 60) return quantity(1, 'minute')
  return quantity(safe, 'second')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
