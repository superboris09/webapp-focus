import { constants } from 'node:fs'
import { lstat, mkdir, open, realpath, rename, rm } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import { assertUuid, PathSafetyError } from '../notes/domain.js'

export const FLASHCARDS_ROOT =
  process.env.FLASHCARDS_ROOT ?? join(dirname(fileURLToPath(import.meta.url)), '../../data/flashcards')

export const MAX_FLASHCARD_WORKSPACE_BYTES = 512 * 1024 * 1024

const WORKSPACE_NAME = 'workspace.json'

export async function ensureFlashcardRoot(root: string): Promise<string> {
  await mkdir(root, { recursive: true, mode: 0o700 })
  return realpath(root)
}

export function workspacePath(root: string, studentId: string): string {
  const student = assertUuid(studentId, 'student id')
  const rootPath = resolve(root)
  const file = resolve(rootPath, student, WORKSPACE_NAME)
  assertInside(rootPath, file)
  const parts = relative(rootPath, file).split(sep)
  if (parts.length !== 2 || parts[0] !== student || parts[1] !== WORKSPACE_NAME) {
    throw new PathSafetyError('flashcard workspace path is not a student file')
  }
  return file
}

export async function readWorkspace(root: string, studentId: string): Promise<Buffer | null> {
  const realRoot = await ensureFlashcardRoot(root)
  const file = workspacePath(realRoot, studentId)
  let stat: Awaited<ReturnType<typeof lstat>>
  try {
    stat = await lstat(file)
  } catch {
    return null
  }
  if (!stat.isFile()) return null
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    return await handle.readFile()
  } finally {
    await handle.close()
  }
}

export async function writeWorkspace(root: string, studentId: string, bytes: Buffer): Promise<void> {
  const realRoot = await ensureFlashcardRoot(root)
  const student = assertUuid(studentId, 'student id')
  const studentDir = join(realRoot, student)
  assertInside(realRoot, studentDir)
  await mkdir(studentDir, { recursive: true, mode: 0o700 })
  const dest = workspacePath(realRoot, studentId)
  const temp = `${dest}.${process.pid}.tmp`
  const handle = await open(temp, constants.O_CREAT | constants.O_TRUNC | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600)
  try {
    await handle.writeFile(bytes)
  } finally {
    await handle.close()
  }
  await rename(temp, dest)
}

export async function removeStudentFlashcards(root: string, studentId: string): Promise<void> {
  const realRoot = await ensureFlashcardRoot(root)
  const student = assertUuid(studentId, 'student id')
  const studentDir = join(realRoot, student)
  assertInside(realRoot, studentDir)
  let stat: Awaited<ReturnType<typeof lstat>>
  try {
    stat = await lstat(studentDir)
  } catch {
    return
  }
  if (!stat.isDirectory()) {
    throw new PathSafetyError('refusing to remove a path that is not a real directory')
  }
  const realDir = await realpath(studentDir)
  assertInside(realRoot, realDir)
  const parts = relative(realRoot, realDir).split(sep)
  if (parts.length !== 1 || parts[0] !== student) {
    throw new PathSafetyError('refusing to remove an unexpected student path')
  }
  await rm(realDir, { recursive: true, force: true })
}

function assertInside(root: string, target: string): void {
  const rel = relative(root, target)
  if (rel.startsWith('..') || rel.includes(`..${sep}`) || resolve(root, rel) !== resolve(target)) {
    throw new PathSafetyError('path escapes the flashcard root')
  }
}
