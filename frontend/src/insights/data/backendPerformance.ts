export type BackendDaily = {
  date: string
  pomodoroMinutes: number
  pomodoroFinished: number
  pomodoroEndedEarly: number
  notesMinutes: number
  checkIns: number
}

export type BackendLink = {
  date: string
  moduleId: string | null
  taskId: string | null
  pomodoroMinutes: number
  pomodoroFinished: number
  pomodoroEndedEarly: number
  notesMinutes: number
  checkIns: number
}

export type BackendNote = {
  id: string
  name: string
  topicId: string | null
  topicName: string | null
  maxPercent: number
  status: 'done' | 'in_progress' | 'not_started'
  moduleId: string | null
  taskId: string | null
}

export type BackendPerformance = {
  generatedAt: string
  timeZone: string
  today: string
  daily: BackendDaily[]
  links: BackendLink[]
  notes: BackendNote[]
  checkIns: Array<{ id: string; date: string; energy: string; mood: string | null; moduleId: string | null; taskId: string | null }>
  totals: {
    pomodoroMinutes: number
    pomodoroFinished: number
    pomodoroEndedEarly: number
    notesMinutes: number
    notesDone: number
    notesInProgress: number
    notesNotStarted: number
    checkIns: number
    notesReadPercent: number
  }
}

export function emptyBackendPerformance(today: string, timeZone: string): BackendPerformance {
  return {
    generatedAt: new Date().toISOString(),
    timeZone,
    today,
    daily: [],
    links: [],
    notes: [],
    checkIns: [],
    totals: {
      pomodoroMinutes: 0,
      pomodoroFinished: 0,
      pomodoroEndedEarly: 0,
      notesMinutes: 0,
      notesDone: 0,
      notesInProgress: 0,
      notesNotStarted: 0,
      checkIns: 0,
      notesReadPercent: 0,
    },
  }
}

export async function fetchBackendPerformance(timeZone: string): Promise<BackendPerformance | null> {
  try {
    const response = await fetch(`/api/performance?tz=${encodeURIComponent(timeZone)}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    })
    if (response.status === 401) return null
    if (!response.ok) return null
    return parseBackendPerformance(await response.json())
  } catch {
    return null
  }
}

export function parseBackendPerformance(value: unknown): BackendPerformance | null {
  if (!isRecord(value)) return null
  if (typeof value.generatedAt !== 'string' || typeof value.timeZone !== 'string' || typeof value.today !== 'string') {
    return null
  }
  if (!Array.isArray(value.daily) || !Array.isArray(value.notes) || !Array.isArray(value.checkIns) || !isRecord(value.totals)) {
    return null
  }
  if (value.links !== undefined && !Array.isArray(value.links)) return null
  const daily: BackendDaily[] = []
  for (const row of value.daily) {
    const parsed = parseDaily(row)
    if (!parsed) return null
    daily.push(parsed)
  }
  const links: BackendLink[] = []
  if (Array.isArray(value.links)) {
    for (const row of value.links) {
      const parsed = parseLink(row)
      if (!parsed) return null
      links.push(parsed)
    }
  }
  const notes: BackendNote[] = []
  for (const row of value.notes) {
    const parsed = parseNote(row)
    if (!parsed) return null
    notes.push(parsed)
  }
  const checkIns: BackendPerformance['checkIns'] = []
  for (const row of value.checkIns) {
    if (!isRecord(row) || typeof row.id !== 'string' || typeof row.date !== 'string' || typeof row.energy !== 'string') {
      return null
    }
    checkIns.push({
      id: row.id,
      date: row.date,
      energy: row.energy,
      mood: typeof row.mood === 'string' ? row.mood : null,
      moduleId: typeof row.moduleId === 'string' ? row.moduleId : null,
      taskId: typeof row.taskId === 'string' ? row.taskId : null,
    })
  }
  const totals = value.totals
  return {
    generatedAt: value.generatedAt,
    timeZone: value.timeZone,
    today: value.today,
    daily,
    links,
    notes,
    checkIns,
    totals: {
      pomodoroMinutes: num(totals.pomodoroMinutes),
      pomodoroFinished: num(totals.pomodoroFinished),
      pomodoroEndedEarly: num(totals.pomodoroEndedEarly),
      notesMinutes: num(totals.notesMinutes),
      notesDone: num(totals.notesDone),
      notesInProgress: num(totals.notesInProgress),
      notesNotStarted: num(totals.notesNotStarted),
      checkIns: num(totals.checkIns),
      notesReadPercent: num(totals.notesReadPercent),
    },
  }
}

function parseLink(value: unknown): BackendLink | null {
  const daily = parseDaily(value)
  if (!daily || !isRecord(value)) return null
  return {
    ...daily,
    moduleId: typeof value.moduleId === 'string' ? value.moduleId : null,
    taskId: typeof value.taskId === 'string' ? value.taskId : null,
  }
}

function parseDaily(value: unknown): BackendDaily | null {
  if (!isRecord(value) || typeof value.date !== 'string') return null
  return {
    date: value.date,
    pomodoroMinutes: num(value.pomodoroMinutes),
    pomodoroFinished: num(value.pomodoroFinished),
    pomodoroEndedEarly: num(value.pomodoroEndedEarly),
    notesMinutes: num(value.notesMinutes),
    checkIns: num(value.checkIns),
  }
}

function parseNote(value: unknown): BackendNote | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.name !== 'string') return null
  const status = value.status
  if (status !== 'done' && status !== 'in_progress' && status !== 'not_started') return null
  return {
    id: value.id,
    name: value.name,
    topicId: typeof value.topicId === 'string' ? value.topicId : null,
    topicName: typeof value.topicName === 'string' ? value.topicName : null,
    maxPercent: num(value.maxPercent),
    status,
    moduleId: typeof value.moduleId === 'string' ? value.moduleId : null,
    taskId: typeof value.taskId === 'string' ? value.taskId : null,
  }
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function localTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    return zone && zone.length > 0 ? zone : 'UTC'
  } catch {
    return 'UTC'
  }
}
