import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'

import {
  DEFAULT_LIBREOFFICE_MIN_VERSION,
  evaluateLibreOfficeProbe,
  parseLibreOfficeVersion,
  resetLibreOfficeGate,
  setLibreOfficeGate,
  versionAtLeast,
} from './libreoffice.js'
import { MemoryNoteRepository } from './repository.js'
import { openNotesService } from './service.js'
import { createDefaultTools, versionProbeFromExec, type CommandExecutor } from './tools.js'
import { pdfBytes, pngBytes, STUDENT_A, uploadParts, zipStored } from './test-support.js'

describe('LibreOffice version gate', () => {
  const roots: string[] = []

  afterEach(async () => {
    resetLibreOfficeGate()
    await Promise.all(roots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
  })

  it('parses LibreOffice version lines and compares them to 26.2.5', () => {
    assert.equal(parseLibreOfficeVersion('LibreOffice 26.2.5.2 40(Build:2)'), '26.2.5.2')
    assert.equal(parseLibreOfficeVersion('LibreOffice 7.3.7.2 30(Build:1)'), '7.3.7.2')
    assert.equal(parseLibreOfficeVersion('not a version'), null)
    assert.equal(versionAtLeast('26.2.5.2', DEFAULT_LIBREOFFICE_MIN_VERSION), true)
    assert.equal(versionAtLeast('26.2.5', '26.2.5'), true)
    assert.equal(versionAtLeast('26.2.4', '26.2.5'), false)
    assert.equal(versionAtLeast('7.3.7.2', '26.2.5'), false)
    assert.equal(versionAtLeast('26.2', '26.2.5'), false)

    const current = evaluateLibreOfficeProbe({ status: 'ok', stdout: 'LibreOffice 26.2.5.2 40(Build:2)' })
    assert.equal(current.allowed, true)
    assert.equal(current.reason, 'ok')
    assert.equal(current.version, '26.2.5.2')

    const old = evaluateLibreOfficeProbe({ status: 'ok', stdout: 'LibreOffice 7.3.7.2 30(Build:1)' })
    assert.equal(old.allowed, false)
    assert.equal(old.reason, 'libreoffice_version_too_old')
    assert.equal(evaluateLibreOfficeProbe({ status: 'missing' }).reason, 'libreoffice_missing')
    assert.equal(evaluateLibreOfficeProbe({ status: 'unparsed' }).reason, 'libreoffice_version_unparsed')
    assert.equal(evaluateLibreOfficeProbe({ status: 'ok', stdout: 'LibreOffice' }).reason, 'libreoffice_version_unparsed')

    const patched = evaluateLibreOfficeProbe(
      { status: 'ok', stdout: 'LibreOffice 7.3.7.2 30(Build:1)' },
      { NOTES_LIBREOFFICE_ALLOW_PATCHED: '1' },
    )
    assert.equal(patched.allowed, true)
    assert.equal(patched.reason, 'libreoffice_patched_override')
    const raised = evaluateLibreOfficeProbe(
      { status: 'ok', stdout: 'LibreOffice 26.2.4.1' },
      { NOTES_LIBREOFFICE_MIN_VERSION: '26.2.4' },
    )
    assert.equal(raised.allowed, true)
    assert.equal(raised.minimum, '26.2.4')
  })

  it('blocks Office previews below the minimum and still previews PDFs', async () => {
    const calls: string[] = []
    const tools = createDefaultTools(recordingExec(calls))
    const work = await mkdtemp(join(tmpdir(), 'focus-notes-lo-gate-'))
    roots.push(work)
    const pdf = join(work, 'original.pdf')
    await writeFile(pdf, pdfBytes())
    await assert.rejects(
      () => tools.officeToPdf(pdf, join(work, 'out.pdf')),
      (error: unknown) => error instanceof Error && 'code' in error && error.code === 'failed',
    )
    assert.equal(calls.length, 0)

    setLibreOfficeGate(evaluateLibreOfficeProbe({ status: 'ok', stdout: 'LibreOffice 7.3.7.2 30(Build:1)' }))
    const docx = join(work, 'original.docx')
    await writeFile(docx, Buffer.from([0x50, 0x4b, 0x03, 0x04]))
    await assert.rejects(
      () => tools.officeToPdf(docx, join(work, 'out.pdf')),
      (error: unknown) => error instanceof Error && 'code' in error && error.code === 'libreoffice_version_too_old',
    )
    assert.equal(calls.length, 0)

    const root = await mkdtemp(join(tmpdir(), 'focus-notes-lo-pipe-'))
    roots.push(root)
    const repository = new MemoryNoteRepository()
    const service = openNotesService({ rootDir: root, repository, tools })
    const office = await uploadParts(service, STUDENT_A, [
      { kind: 'file', filename: 'lecture.docx', content: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]) },
    ])
    await service.whenIdle()
    const officeId = office.status === 201 ? office.body.documents[0]?.id ?? '' : ''
    assert.equal((await repository.get(STUDENT_A, officeId))?.status, 'preview_failed')
    assert.equal((await repository.get(STUDENT_A, officeId))?.previewSource, 'none')

    const pdfUpload = await uploadParts(service, STUDENT_A, [{ kind: 'file', filename: 'slides.pdf', content: pdfBytes('page') }])
    await service.whenIdle()
    const pdfId = pdfUpload.status === 201 ? pdfUpload.body.documents[0]?.id ?? '' : ''
    assert.equal((await repository.get(STUDENT_A, pdfId))?.status, 'ready')
    assert.equal((await repository.get(STUDENT_A, pdfId))?.previewSource, 'pdf')
    assert.equal(calls.includes('soffice') || calls.includes('libreoffice'), false)
    assert.equal(calls.includes('pdftoppm'), true)

    const embedded = zipStored([{ name: 'QuickLook/Thumbnail.jpg', data: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) }])
    const iworkCalls: string[] = []
    const iwork = openNotesService({
      rootDir: root,
      repository,
      tools: {
        async pdfToPng() {
          iworkCalls.push('pdf')
          return { pageCount: 1 }
        },
        async officeToPdf() {
          iworkCalls.push('office')
        },
        async rasterToPng(_input, png) {
          iworkCalls.push('raster')
          const { writeFile: write } = await import('node:fs/promises')
          await write(png, pngBytes(1, 1))
        },
      },
    })
    const pages = await uploadParts(iwork, STUDENT_A, [{ kind: 'file', filename: 'deck.pages', content: embedded }])
    await iwork.whenIdle()
    const pageId = pages.status === 201 ? pages.body.documents[0]?.id ?? '' : ''
    assert.equal((await repository.get(STUDENT_A, pageId))?.previewSource, 'iwork_embedded')
    assert.deepEqual(iworkCalls, ['raster'])
  })

  it('allows a lower version when NOTES_LIBREOFFICE_ALLOW_PATCHED=1 and treats a missing binary as unusable', async () => {
    setLibreOfficeGate(
      evaluateLibreOfficeProbe(
        { status: 'ok', stdout: 'LibreOffice 7.3.7.2 30(Build:1)' },
        { NOTES_LIBREOFFICE_ALLOW_PATCHED: '1' },
      ),
    )
    const calls: string[] = []
    const tools = createDefaultTools(async (request) => {
      calls.push(request.command)
      assert.equal(request.timeoutMs, 60_000)
      assert.equal(request.args.some((arg) => arg.startsWith('-env:UserInstallation=file://')), true)
      const outDir = request.args[request.args.indexOf('--outdir') + 1]
      await writeFile(join(outDir ?? '', 'source.pdf'), pdfBytes('patched'))
      return { code: 0, stdout: '', stderr: '' }
    })
    const work = await mkdtemp(join(tmpdir(), 'focus-notes-lo-patch-'))
    roots.push(work)
    const docx = join(work, 'original.docx')
    await writeFile(docx, Buffer.from('docx'))
    await tools.officeToPdf(docx, join(work, 'out.pdf'))
    assert.equal(calls.length, 1)

    const missing = await versionProbeFromExec(async () => {
      const error = new Error('spawn') as NodeJS.ErrnoException
      error.code = 'ENOENT'
      throw error
    })
    assert.equal(missing.status, 'missing')
    const blocked = evaluateLibreOfficeProbe(missing, { NOTES_LIBREOFFICE_ALLOW_PATCHED: '1' })
    assert.equal(blocked.allowed, false)
    assert.equal(blocked.reason, 'libreoffice_missing')

    const parsed = await versionProbeFromExec(async (request) => {
      assert.deepEqual(request.args, ['--version'])
      assert.equal(request.timeoutMs, 15_000)
      return { code: 0, stdout: 'LibreOffice 26.2.5.2 40(Build:2)\n', stderr: '' }
    })
    assert.equal(parsed.status, 'ok')
    if (parsed.status === 'ok') assert.match(parsed.stdout, /26\.2\.5\.2/)
  })
})

function recordingExec(calls: string[]): CommandExecutor {
  return async (request) => {
    calls.push(request.command)
    if (request.command === 'pdfinfo') return { code: 0, stdout: 'Pages: 2\n', stderr: '' }
    if (request.args.includes('-png')) {
      const prefix = request.args[request.args.length - 1] ?? ''
      await writeFile(`${prefix}.png`, pngBytes(1, 1))
      return { code: 0, stdout: '', stderr: '' }
    }
    return { code: 1, stdout: '', stderr: 'unexpected' }
  }
}
