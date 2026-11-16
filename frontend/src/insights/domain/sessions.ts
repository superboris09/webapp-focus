import type { DailyStudyRollup } from './types'

export interface SessionCounts {
  /** Sessions that ran to the end. */
  finished: number
  /** Sessions that ended early. Never used in the exam score. */
  endedEarly: number
  /** finished + endedEarly. */
  total: number
}

/** Sum session counts on an inclusive date range. Dates outside the range are ignored. */
export function countSessions(
  rows: readonly DailyStudyRollup[],
  start?: string,
  end?: string,
): SessionCounts {
  let finished = 0
  let endedEarly = 0
  for (const row of rows) {
    if (start && row.date < start) continue
    if (end && row.date > end) continue
    finished += row.sessionsCompleted
    endedEarly += row.sessionsLeftEarly
  }
  return { finished, endedEarly, total: finished + endedEarly }
}
