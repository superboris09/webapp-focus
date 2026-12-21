import type { IncomingMessage, ServerResponse } from 'node:http'

import type { SqlDatabase } from '../storage/sql.js'
import { handlePerformanceRequest, type SendJson } from './http.js'
import { SqlitePerformanceReader } from './sqlite-reader.js'

export function createPerformance(db: SqlDatabase, now?: () => Date) {
  const reader = new SqlitePerformanceReader(db)
  return {
    name: 'performance' as const,
    implemented: true as const,
    handleRequest(req: IncomingMessage, res: ServerResponse, studentId: string, sendJson: SendJson) {
      return handlePerformanceRequest(req, res, studentId, reader, sendJson, now)
    },
  }
}

export { aggregatePerformance, dateInTimeZone, percentOf, todayInTimeZone } from './domain.js'
export type { PerformanceSnapshot, StudyLinkRollup } from './domain.js'
