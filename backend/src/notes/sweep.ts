import { lstat, readdir, realpath, rmdir } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

import { assertUuid, isUuid, PathSafetyError } from './domain.js'
import type { NoteRepository } from './repository.js'
import { assertInside, ensureRoot, removeDocumentDir } from './storage.js'

/**
 * Startup sweep for `data/notes/{studentId}/{documentId}/`.
 *
 * A folder is kept only when `repository.get` returns a live row. The shipped
 * repository is in memory, so a normal restart has no rows and every folder is
 * an orphan. This sweep then deletes the uploaded files. That is intentional
 * until metadata is persisted. A future repository returns the rows that
 * survived the restart, and this same function removes only the folders those
 * rows do not cover.
 *
 * `get` hides soft-deleted rows, so a folder left behind when unlinking failed
 * is removed on the next sweep. Reads already 404 because the row was marked
 * deleted before the unlink was attempted.
 *
 * Symlinks are not followed. Every removed path is a real directory whose
 * resolved location is `{root}/{uuid}/{uuid}`.
 */
export async function sweepOrphanFolders(
  rootDir: string,
  repository: NoteRepository,
  unlink: (root: string, studentId: string, documentId: string) => Promise<void> = removeDocumentDir,
): Promise<void> {
  let realRoot: string
  try {
    realRoot = await ensureRoot(rootDir)
  } catch {
    console.error('notes orphan sweep failed')
    return
  }
  let students
  try {
    students = await readdir(realRoot, { withFileTypes: true, encoding: 'utf8' })
  } catch {
    console.error('notes orphan sweep failed')
    return
  }
  for (const student of students) {
    if (student.isSymbolicLink() || !student.isDirectory() || !isUuid(student.name)) continue
    const studentDir = join(realRoot, student.name)
    let studentStat: Awaited<ReturnType<typeof lstat>>
    try {
      studentStat = await lstat(studentDir)
      if (!studentStat.isDirectory()) continue
      const realStudent = await realpath(studentDir)
      assertInside(realRoot, realStudent)
      if (relative(realRoot, realStudent) !== student.name) continue
    } catch {
      continue
    }
    let documents
    try {
      documents = await readdir(studentDir, { withFileTypes: true, encoding: 'utf8' })
    } catch {
      continue
    }
    for (const document of documents) {
      if (document.isSymbolicLink() || !document.isDirectory() || !isUuid(document.name)) continue
      const documentDir = join(studentDir, document.name)
      try {
        const stat = await lstat(documentDir)
        if (!stat.isDirectory()) continue
        const realDocument = await realpath(documentDir)
        assertInside(realRoot, realDocument)
        const parts = relative(realRoot, realDocument).split(sep)
        if (parts.length !== 2 || parts[0] !== student.name || parts[1] !== document.name) {
          throw new PathSafetyError('document directory escaped the notes root')
        }
      } catch {
        console.error(`notes orphan sweep skipped document ${document.name}`)
        continue
      }
      const row = await repository.get(student.name, document.name)
      if (row) continue
      try {
        await unlink(realRoot, student.name, document.name)
      } catch {
        console.error(`notes unlink failed document ${document.name}`)
      }
    }
    await removeStudentDirIfEmpty(realRoot, student.name)
  }
}

/**
 * Mark the row deleted before unlinking so a read 404s immediately.
 * A failed unlink is logged and left for the next startup sweep.
 */
export async function deleteNoteDocument(options: {
  rootDir: string
  repository: NoteRepository
  studentId: string
  documentId: string
  now: () => Date
  unlink?: (root: string, studentId: string, documentId: string) => Promise<void>
}): Promise<boolean> {
  const studentId = assertUuid(options.studentId, 'student id')
  const documentId = assertUuid(options.documentId, 'document id')
  const deletedAt = options.now().toISOString()
  const removed = await options.repository.softDelete(studentId, documentId, deletedAt)
  if (!removed) return false
  await options.repository.revokeShares(studentId, documentId, deletedAt)
  try {
    await (options.unlink ?? removeDocumentDir)(options.rootDir, studentId, documentId)
  } catch {
    console.error(`notes unlink failed document ${documentId}`)
  }
  return true
}

/** Unset, or any value other than 0/false/off/no, leaves the startup sweep on. */
export function orphanSweepEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = env.NOTES_ORPHAN_SWEEP
  if (value === undefined || value.trim() === '') return true
  return !['0', 'false', 'off', 'no'].includes(value.trim().toLowerCase())
}

async function removeStudentDirIfEmpty(root: string, studentId: string): Promise<void> {
  const studentDir = join(root, studentId)
  try {
    const stat = await lstat(studentDir)
    if (!stat.isDirectory()) return
    const realStudent = await realpath(studentDir)
    assertInside(root, realStudent)
    if (relative(root, realStudent) !== studentId) return
    const entries = await readdir(studentDir)
    if (entries.length > 0) return
    await rmdir(studentDir)
  } catch {
    // A leftover file or a failed unlink keeps the student directory for the next sweep.
  }
}
