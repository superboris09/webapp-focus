/**
 * Brain dump.
 *
 * One student's unsorted thoughts. Capture has no category. Sorting later
 * moves a thought to a task, a real note, or the trash. Rows live in
 * `brain_dump_items`. A guest never reaches this module.
 */

import type { IncomingMessage, ServerResponse } from 'node:http'

import { handleBrainDumpRequest, type SendJson } from './http.js'
import type { BrainDumpRepository } from './repository.js'
import { createBrainDumpService, type NotePort } from './service.js'

export function createBrainDump(repository: BrainDumpRepository, notes: NotePort) {
  const service = createBrainDumpService(repository, notes)
  return {
    name: 'brain-dump' as const,
    implemented: true as const,
    list(studentId: string) {
      return service.list(studentId, null)
    },
    handleRequest(req: IncomingMessage, res: ServerResponse, studentId: string, sendJson: SendJson) {
      return handleBrainDumpRequest(req, res, studentId, service, sendJson)
    },
  }
}

export { createBrainDumpService, BrainDumpError } from './service.js'
export type { BrainDumpService, BrainDumpView, NotePort } from './service.js'
export { saveThoughtAsNote } from './save-note.js'
export type { BrainDumpRepository, BrainDumpRow } from './repository.js'
