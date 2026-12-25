import { constants } from 'node:fs'
import { chmod, copyFile, lstat, mkdir, open, readdir, realpath, rename, rm } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'

import {
  assertUuid,
  isExtension,
  originalStoredName,
  PathSafetyError,
  PREVIEW_PDF_NAME,
  THUMB_NAME,
  type Extension,
} from './domain.js'

/**
 * Files live at `{root}/{studentId}/{documentId}/`.
 * Both ids are server-generated UUIDs. The stored file name is `original.{ext}`,
 * `thumb.png`, or `preview.pdf`. The user's filename is never a path segment.
 * Symlinks are not followed.
 */

export async function ensureRoot(root: string): Promise<string> {
  await mkdir(root, { recursive: true, mode: 0o700 })
  return realpath(root)
}

export function documentDirectory(root: string, studentId: string, documentId: string): string {
  const student = assertUuid(studentId, 'student id')
  const document = assertUuid(documentId, 'document id')
  const rootPath = resolve(root)
  const dir = resolve(rootPath, student, document)
  assertInside(rootPath, dir)
  const rel = relative(rootPath, dir)
  const parts = rel.split(sep)
  if (parts.length !== 2 || parts[0] !== student || parts[1] !== document) {
    throw new PathSafetyError('document directory is not two uuid segments')
  }
  return dir
}

export function fileInside(directory: string, name: string): string {
  if (name !== THUMB_NAME && name !== PREVIEW_PDF_NAME && !isOriginalName(name)) {
    throw new PathSafetyError('file name is not an allowlisted storage name')
  }
  const dir = resolve(directory)
  const file = resolve(dir, name)
  assertInside(dir, file)
  return file
}

export async function createDocumentDir(root: string, studentId: string, documentId: string): Promise<string> {
  const realRoot = await ensureRoot(root)
  const student = assertUuid(studentId, 'student id')
  const document = assertUuid(documentId, 'document id')
  const studentDir = join(realRoot, student)
  const docDir = join(studentDir, document)
  assertInside(realRoot, studentDir)
  assertInside(realRoot, docDir)

  await mkdir(studentDir, { recursive: true, mode: 0o700 })
  const studentStat = await lstat(studentDir)
  if (!studentStat.isDirectory()) {
    throw new PathSafetyError('student path is not a real directory')
  }
  await mkdir(docDir, { recursive: true, mode: 0o700 })
  const docStat = await lstat(docDir)
  if (!docStat.isDirectory()) {
    throw new PathSafetyError('document path is not a real directory')
  }
  const realDoc = await realpath(docDir)
  assertInside(realRoot, realDoc)
  return realDoc
}

export async function commitOriginal(
  root: string,
  studentId: string,
  documentId: string,
  ext: Extension,
  tempPath: string,
): Promise<string> {
  const dir = await createDocumentDir(root, studentId, documentId)
  const dest = fileInside(dir, originalStoredName(ext))
  await moveFile(tempPath, dest)
  await assertRegularFileInside(dir, dest)
  return dest
}

export async function commitGenerated(directory: string, tempPath: string, name: typeof THUMB_NAME | typeof PREVIEW_PDF_NAME): Promise<string> {
  const dest = fileInside(directory, name)
  await moveFile(tempPath, dest)
  await assertRegularFileInside(directory, dest)
  return dest
}

/** Read a regular file inside the document directory. Symlinks and escapes return null. */
export async function readInside(directory: string, name: string): Promise<Buffer | null> {
  let full: string
  try {
    full = fileInside(directory, name)
  } catch {
    return null
  }
  let stat: Awaited<ReturnType<typeof lstat>>
  try {
    stat = await lstat(full)
  } catch {
    return null
  }
  if (!stat.isFile()) return null
  const handle = await open(full, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    return await handle.readFile()
  } finally {
    await handle.close()
  }
}

/** Removes every stored file for one student. Missing folders are ignored. */
export async function removeStudentDir(root: string, studentId: string): Promise<void> {
  const realRoot = await ensureRoot(root)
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

export async function removeDocumentDir(root: string, studentId: string, documentId: string): Promise<void> {
  const realRoot = await ensureRoot(root)
  const dir = documentDirectory(realRoot, studentId, documentId)
  let stat: Awaited<ReturnType<typeof lstat>>
  try {
    stat = await lstat(dir)
  } catch {
    return
  }
  if (!stat.isDirectory()) {
    throw new PathSafetyError('refusing to remove a path that is not a real directory')
  }
  const realDir = await realpath(dir)
  assertInside(realRoot, realDir)
  const parts = relative(realRoot, realDir).split(sep)
  if (parts.length !== 2) {
    throw new PathSafetyError('refusing to remove an unexpected path')
  }
  await rm(realDir, { recursive: true, force: true })
}

/** Bytes of regular files under one student. Symlinks are skipped, not followed. */
export async function usageBytes(root: string, studentId: string): Promise<number> {
  const realRoot = await ensureRoot(root)
  const student = assertUuid(studentId, 'student id')
  const studentDir = join(realRoot, student)
  assertInside(realRoot, studentDir)
  let stat: Awaited<ReturnType<typeof lstat>>
  try {
    stat = await lstat(studentDir)
  } catch {
    return 0
  }
  if (!stat.isDirectory()) return 0
  return walk(studentDir)
}

export async function createIncomingDir(root: string, batchId: string): Promise<string> {
  const realRoot = await ensureRoot(root)
  const id = assertUuid(batchId, 'batch id')
  const parent = join(realRoot, '.incoming')
  const dir = join(parent, id)
  assertInside(realRoot, dir)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const realDir = await realpath(dir)
  const rel = relative(realRoot, realDir)
  if (rel !== join('.incoming', id)) {
    throw new PathSafetyError('incoming directory escaped the notes root')
  }
  return realDir
}

export async function removeIncomingDir(root: string, batchId: string): Promise<void> {
  const realRoot = await ensureRoot(root)
  const id = assertUuid(batchId, 'batch id')
  const dir = join(realRoot, '.incoming', id)
  let stat: Awaited<ReturnType<typeof lstat>>
  try {
    stat = await lstat(dir)
  } catch {
    return
  }
  if (!stat.isDirectory()) {
    throw new PathSafetyError('refusing to remove an incoming path that is not a directory')
  }
  const realDir = await realpath(dir)
  if (relative(realRoot, realDir) !== join('.incoming', id)) {
    throw new PathSafetyError('refusing to remove an incoming path outside .incoming')
  }
  await rm(realDir, { recursive: true, force: true })
}

export async function readHeader(filePath: string, bytes = 8192): Promise<Buffer> {
  const handle = await open(filePath, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const header = Buffer.alloc(bytes)
    const { bytesRead } = await handle.read(header, 0, bytes, 0)
    return header.subarray(0, bytesRead)
  } finally {
    await handle.close()
  }
}

export async function writePrivateFile(filePath: string, bytes: Buffer): Promise<void> {
  const handle = await open(filePath, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600)
  try {
    await handle.writeFile(bytes)
  } finally {
    await handle.close()
  }
}

export function assertInside(parent: string, child: string): void {
  const rel = relative(resolve(parent), resolve(child))
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) {
    throw new PathSafetyError('path escapes its parent directory')
  }
}

async function moveFile(from: string, to: string): Promise<void> {
  const existing = await lstat(to).catch(() => null)
  if (existing) throw new PathSafetyError('destination already exists')
  try {
    await rename(from, to)
  } catch (error) {
    if (!isExdev(error)) throw error
    await copyFile(from, to)
    await rm(from, { force: true })
  }
  await chmod(to, 0o600)
}

function isExdev(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'EXDEV'
}

async function assertRegularFileInside(directory: string, filePath: string): Promise<void> {
  const stat = await lstat(filePath)
  if (!stat.isFile()) {
    throw new PathSafetyError('stored path is not a regular file')
  }
  const realDir = await realpath(directory)
  const realFile = await realpath(filePath)
  assertInside(realDir, realFile)
}

async function walk(directory: string): Promise<number> {
  let total = 0
  const entries = await readdir(directory, { withFileTypes: true })
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue
    const full = join(directory, entry.name)
    assertInside(directory, full)
    if (entry.isDirectory()) {
      total += await walk(full)
    } else if (entry.isFile()) {
      const stat = await lstat(full)
      if (stat.isFile()) total += stat.size
    }
  }
  return total
}

function isOriginalName(name: string): boolean {
  if (!name.startsWith('original.')) return false
  const ext = name.slice('original.'.length)
  return isExtension(ext) && originalStoredName(ext) === name
}

export async function fileSize(filePath: string): Promise<number> {
  const stat = await lstat(filePath)
  if (!stat.isFile()) throw new PathSafetyError('expected a regular file')
  return stat.size
}
