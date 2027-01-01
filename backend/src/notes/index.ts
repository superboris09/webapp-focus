/**
 * Notes.
 *
 * Document bytes are files under backend/data/notes/{studentId}/{documentId}/.
 * Metadata goes through NoteRepository. The process default is SQLite, chosen
 * in src/app.ts. The startup sweep keeps a folder when that repository still
 * has a live row, and deletes the rest.
 *
 * Topics, reading progress, and share links are in this module. Viewer study
 * time and the weekly chart are planning data, reached through planning's
 * public entry. This module does not store focus sessions.
 */

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { IncomingMessage, ServerResponse } from 'node:http'

import { handleNotesRequest, handlePublicShare, type SendBytes, type SendJson } from './http.js'
import type { NoteRepository } from './repository.js'
import { openNotesService } from './service.js'
import { removeStudentDir } from './storage.js'

export const NOTES_ROOT = process.env.NOTES_ROOT ?? join(dirname(fileURLToPath(import.meta.url)), '../../data/notes')

export function createNotes(repository: NoteRepository, rootDir = NOTES_ROOT) {
  const service = openNotesService({ rootDir, repository })
  return {
    name: 'notes' as const,
    implemented: true as const,
    uploadDocuments: service.upload,
    getDocument: service.getDocument,
    deleteDocument: service.deleteDocument,
    listTopics: service.listTopics,
    listDocuments: service.listDocuments,
    removeStudentFiles(studentId: string) {
      return removeStudentDir(rootDir, studentId)
    },
    prepare: service.prepare,
    whenIdle: service.whenIdle,
    handleRequest(
      req: IncomingMessage,
      res: ServerResponse,
      studentId: string,
      sendJson: SendJson,
      sendBytes: SendBytes,
    ) {
      return handleNotesRequest(req, res, studentId, service, sendJson, sendBytes)
    },
    handlePublicShare(req: IncomingMessage, res: ServerResponse, sendJson: SendJson, sendBytes: SendBytes) {
      return handlePublicShare(req, res, service, sendJson, sendBytes)
    },
  }
}

export { openNotesService } from './service.js'
export { MemoryNoteRepository } from './repository.js'
export type { NoteRepository } from './repository.js'
export type { NoteDocument, DocumentView, UploadFileError } from './domain.js'
