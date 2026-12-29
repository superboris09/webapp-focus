import { guestItems } from '../brain-dump/actions'
import { visibleCheckIns } from '../check-in'
import type { Viewer } from '../device'
import { loadFocusHistory } from '../focus/focusHistory'
import { t as translate } from '../i18n/translate'
import { accountSaveBody, cachedImport, syncAccountReflections } from './actions'
import { saveReflection } from './client'
import {
  buildWeekSummary,
  type BrainFact,
  type CheckInFact,
  type FocusFact,
  type ReflectionView,
  type WeekSummary,
} from './domain'
import { readGuestReflection } from './guestStore'
import { weekWindow } from './week'

const importing = new Map<string, Promise<string>>()

export function taskChoices(summary: WeekSummary | null, selected: readonly string[]) {
  const tasks = new Map<string, string>()
  for (const task of summary?.brainDump.openTasks ?? []) tasks.set(task.id, task.text)
  for (const task of summary?.reflection?.focusTasks ?? []) {
    if (!tasks.has(task.id) && selected.includes(task.id)) {
      tasks.set(task.id, task.text ?? translate('reflection.missingTask'))
    }
  }
  for (const id of selected) {
    if (!tasks.has(id)) tasks.set(id, translate('reflection.missingTask'))
  }
  return [...tasks].map(([id, text]) => ({ id, text }))
}

export function buildLocalSummary(
  weekStart: string,
  timeZone: string,
  notesReason: 'guest' | 'unavailable',
  focus: FocusFact[],
  viewer: Viewer,
): WeekSummary | null {
  const week = weekWindow(weekStart, timeZone)
  if (!week) return null
  const guest = readGuestReflection(localStorage, weekStart, viewer)
  const reflection: ReflectionView | null = guest
    ? {
        weekStart: guest.weekStart,
        wentWell: guest.wentWell.trim() || null,
        wasHard: guest.wasHard.trim() || null,
        tryNext: guest.tryNext.trim() || null,
        focusTaskIds: [...guest.focusTaskIds],
        createdAt: guest.updatedAt,
        updatedAt: guest.updatedAt,
      }
    : null
  return buildWeekSummary(
    week,
    {
      focus,
      brain: brainFromDevice(viewer),
      checkIns: checkInsFromDevice(viewer),
      notes: [],
    },
    reflection,
    { notesKnown: false, notesReason },
  )
}

export async function loadVisitFocus(): Promise<FocusFact[]> {
  try {
    const history = await loadFocusHistory('month')
    return history.sessions.flatMap((session) => {
      if (session.mode !== 'work' && session.mode !== 'pause') return []
      return [
        {
          id: session.id,
          mode: session.mode,
          status: session.status === 'running' ? 'running' : 'stopped',
          startedAt: session.startedAt,
          elapsedSeconds: session.elapsedSeconds,
        },
      ]
    })
  } catch {
    return []
  }
}

export function ensureReflectionsImported(timeZone: string, userId: string): Promise<string> {
  return cachedImport(importing, userId, () => runImport(timeZone, userId))
}

async function runImport(timeZone: string, userId: string): Promise<string> {
  const result = await syncAccountReflections(localStorage, userId, async (item) => {
    const saved = await saveReflection(accountSaveBody(item, timeZone))
    return saved.ok ? { ok: true } : { ok: false, status: saved.status }
  })
  if (result.failed.length > 0) {
    return translate('reflection.waitingImport')
  }
  return ''
}

function brainFromDevice(viewer: Viewer): BrainFact[] {
  return guestItems(localStorage, viewer).map((item) => ({
    id: item.id,
    text: item.text,
    bucket: item.bucket,
    done: item.done,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }))
}

function checkInsFromDevice(viewer: Viewer): CheckInFact[] {
  return visibleCheckIns(localStorage, viewer).map((item) => ({
    id: item.id,
    energy: item.energy,
    mood: item.mood,
    note: item.note,
    createdAt: item.createdAt,
  }))
}
