import assert from 'node:assert/strict'
import { symlink, writeFile } from 'node:fs/promises'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { PathSafetyError } from './domain.js'
import {
  commitOriginal,
  createDocumentDir,
  documentDirectory,
  fileInside,
  readInside,
  removeDocumentDir,
  usageBytes,
} from './storage.js'

const STUDENT = '00000000-0000-4000-8000-0000000000aa'
const DOCUMENT = '00000000-0000-4000-8000-0000000000bb'

describe('notes storage paths', () => {
  it('rejects ids and names that are not server-generated', () => {
    const root = '/tmp/focus-notes-root'
    assert.throws(() => documentDirectory(root, '../etc', DOCUMENT), PathSafetyError)
    assert.throws(() => documentDirectory(root, STUDENT, '../../etc'), PathSafetyError)
    assert.throws(() => documentDirectory(root, 'not a uuid', DOCUMENT), PathSafetyError)
    const dir = documentDirectory(root, STUDENT, DOCUMENT)
    assert.throws(() => fileInside(dir, '../secret.txt'), PathSafetyError)
    assert.throws(() => fileInside(dir, 'lecture.pdf'), PathSafetyError)
    assert.equal(fileInside(dir, 'original.pdf'), join(dir, 'original.pdf'))
  })

  it('stores only uuid segments and preserves files outside the document', async () => {
    const root = await mkdtemp(join(tmpdir(), 'focus-notes-path-'))
    const outside = join(root, 'secret.txt')
    await writeFile(outside, 'secret')
    const dir = await createDocumentDir(root, STUDENT, DOCUMENT)

    const temp = join(root, 'incoming.bin')
    await writeFile(temp, Buffer.from('%PDF-1.4\n'))
    const stored = await commitOriginal(root, STUDENT, DOCUMENT, 'pdf', temp)
    assert.equal(stored, join(dir, 'original.pdf'))
    assert.equal(stored.includes('lecture'), false)
    const mode = (await import('node:fs/promises')).stat(stored)
    if (process.platform !== 'win32') assert.equal(((await mode).mode & 0o111) === 0, true)

    assert.equal(await usageBytes(root, STUDENT), Buffer.from('%PDF-1.4\n').length)
    await removeDocumentDir(root, STUDENT, DOCUMENT)
    const { existsSync } = await import('node:fs')
    assert.equal(existsSync(dir), false)
    assert.equal(existsSync(outside), true)
  })
  it('does not read a file symlink out of the document', async t => {
    const root = await mkdtemp(join(tmpdir(), 'focus-notes-link-'))
    const outside = join(root, 'secret.txt')
    await writeFile(outside, 'secret')
    const dir = await createDocumentDir(root, STUDENT, DOCUMENT)
    try { await symlink(outside, join(dir, 'thumb.png')) }
    catch (error) {
      if (process.platform === 'win32' && (error as NodeJS.ErrnoException).code === 'EPERM') {
        t.skip('Windows requires Developer Mode or symlink privileges; Linux CI runs this assertion.'); return
      }
      throw error
    }
    assert.equal(await readInside(dir, 'thumb.png'), null)
  })
})
