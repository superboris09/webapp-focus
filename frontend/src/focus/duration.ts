import { t } from '../i18n/translate'

export const PRESETS = [15, 30, 45, 60] as const

export type DurationErrors = {
  hours?: string
  minutes?: string
  seconds?: string
  form?: string
}

export type DurationDraft = {
  hours: number | null
  minutes: number | null
  seconds: number | null
  total: number | null
  errors: DurationErrors
}

function parseWhole(value: string) {
  const trimmed = value.trim()
  if (!/^\d+$/.test(trimmed)) return null
  return Number(trimmed)
}

export function resolveDuration(hours: string, minutes: string, seconds: string): DurationDraft {
  const parsedHours = parseWhole(hours)
  const parsedMinutes = parseWhole(minutes)
  const parsedSeconds = parseWhole(seconds)
  const errors: DurationErrors = {}

  if (parsedHours === null || parsedHours < 0) errors.hours = t('timer.hoursWhole')
  else if (parsedHours > 99) errors.hours = t('timer.hoursRange')
  if (parsedMinutes === null || parsedMinutes < 0 || parsedMinutes > 59) {
    errors.minutes = t('timer.minutesRange')
  }
  if (parsedSeconds === null || parsedSeconds < 0 || parsedSeconds > 59) {
    errors.seconds = t('timer.secondsRange')
  }

  const total =
    parsedHours !== null && parsedMinutes !== null && parsedSeconds !== null && Object.keys(errors).length === 0
      ? parsedHours * 3600 + parsedMinutes * 60 + parsedSeconds
      : null

  if (total === 0) errors.form = t('timer.durationGreater')

  return {
    hours: parsedHours,
    minutes: parsedMinutes,
    seconds: parsedSeconds,
    total: total && total > 0 ? total : null,
    errors,
  }
}

export function firstDurationError(draft: DurationDraft) {
  return draft.errors.hours || draft.errors.minutes || draft.errors.seconds || draft.errors.form || ''
}

export function formatClock(totalSeconds: number) {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  const pad = (value: number) => String(value).padStart(2, '0')
  if (hours > 0) return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
  return `${pad(minutes)}:${pad(seconds)}`
}

export function describeRemaining(totalSeconds: number) {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const seconds = safe % 60
  const parts: string[] = []
  if (hours > 0) parts.push(t('timer.hour', { count: hours }))
  if (hours > 0 || minutes > 0) parts.push(t('timer.minute', { count: minutes }))
  parts.push(t('timer.second', { count: seconds }))
  return t('timer.remaining', { span: parts.join(', ') })
}
