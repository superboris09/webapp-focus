import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, describe, it } from 'node:test'

import { decodePng, scalePngBytes } from './png.js'
import { MemoryNoteRepository } from './repository.js'
import { readInside, usageBytes } from './storage.js'
import { openNotesService } from './service.js'
import { isSafeZipName, readZipEntries } from './zip.js'
import {
  applyNetworkIsolation,
  createDefaultTools,
  pdftoppmArguments,
  PreviewToolError,
  SOFFICE_TIMEOUT_MS,
  sofficeArguments,
  spawnCommand,
  type PreviewTools,
} from './tools.js'
import {
  pdfBytes,
  pngBytes,
  STUDENT_A,
  uploadParts,
  zipDeflated,
  zipStored,
} from './test-support.js'
import { THUMB_NAME } from './domain.js'

describe('preview pipeline', () => {
  const roots: string[] = []

  afterEach(async () => {
    await Promise.all(roots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
  })

  it('moves a pdf from processing to ready and keeps the original when the tool is missing', async () => {
    let release = (): void => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const calls: string[] = []
    const held = tools({
      pdfToPng: async (_pdf, png) => {
        calls.push('pdf')
        await gate
        await writePng(png)
        return { pageCount: 4 }
      },
    })
    const { service, repository, root } = await open(held)
    const created = await uploadParts(service, STUDENT_A, [{ kind: 'file', filename: 'slides.pdf', content: pdfBytes() }])
    assert.equal(created.status, 201)
    const id = created.status === 201 ? created.body.documents[0]?.id : undefined
    assert.equal(created.status === 201 ? created.body.documents[0]?.status : '', 'processing')
    assert.equal((await repository.get(STUDENT_A, id ?? ''))?.status, 'processing')
    release()
    await service.whenIdle()
    const ready = await repository.get(STUDENT_A, id ?? '')
    assert.equal(ready?.status, 'ready')
    assert.equal(ready?.previewSource, 'pdf')
    assert.equal(ready?.pageCount, 4)
    assert.equal(ready?.thumbAvailable, true)
    assert.equal(ready?.previewPdfAvailable, false)
    const thumb = await readInside(join(root, STUDENT_A, id ?? ''), THUMB_NAME)
    assert.equal(thumb?.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), true)
    const original = await readInside(join(root, STUDENT_A, id ?? ''), 'original.pdf')
    assert.equal(await usageBytes(root, STUDENT_A), (original?.length ?? 0) + (thumb?.length ?? 0))

    const missing = tools({
      pdfToPng: async () => {
        throw new PreviewToolError('missing')
      },
    })
    const failed = await open(missing)
    const uploaded = await uploadParts(failed.service, STUDENT_A, [
      { kind: 'file', filename: 'slides.pdf', content: pdfBytes('keep') },
    ])
    await failed.service.whenIdle()
    const id2 = uploaded.status === 201 ? uploaded.body.documents[0]?.id ?? '' : ''
    const doc = await failed.repository.get(STUDENT_A, id2)
    assert.equal(doc?.status, 'preview_failed')
    assert.equal(doc?.previewSource, 'none')
    assert.equal(await readInside(join(failed.root, STUDENT_A, id2), 'original.pdf') !== null, true)
    assert.equal(await readInside(join(failed.root, STUDENT_A, id2), THUMB_NAME), null)
  })

  it('converts office files with libreoffice and never sends iWork there', async () => {
    const calls: string[] = []
    const office = tools({
      officeToPdf: async (input, pdf) => {
        calls.push(input)
        const { writeFile } = await import('node:fs/promises')
        await writeFile(pdf, pdfBytes('office'))
      },
      pdfToPng: async (_pdf, png) => {
        calls.push('thumb')
        await writePng(png)
        return { pageCount: 2 }
      },
    })
    const { service, repository, root } = await open(office)
    const created = await uploadParts(service, STUDENT_A, [
      { kind: 'file', filename: 'lecture.docx', content: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]) },
    ])
    await service.whenIdle()
    const id = created.status === 201 ? created.body.documents[0]?.id ?? '' : ''
    const doc = await repository.get(STUDENT_A, id)
    assert.equal(doc?.status, 'ready')
    assert.equal(doc?.previewSource, 'libreoffice')
    assert.equal(doc?.previewPdfAvailable, true)
    assert.equal(doc?.pageCount, 2)
    assert.equal(calls.some((call) => call.endsWith(join('', 'original.docx'))), true)
    assert.equal(calls.some((call) => call.includes('lecture')), false)
    assert.equal((await readInside(join(root, STUDENT_A, id), 'preview.pdf'))?.subarray(0, 5).toString(), '%PDF-')

    const iworkCalls: string[] = []
    const embedded = Buffer.from([0xff, 0xd8, 0xff, 0xd9])
    const archive = zipStored([
      { name: 'QuickLook/Thumbnail.jpg', data: embedded },
      { name: 'QuickLook/Preview.pdf', data: pdfBytes('embedded') },
      { name: '../outside.txt', data: Buffer.from('pwned') },
    ])
    const iwork = tools({
      officeToPdf: async () => {
        iworkCalls.push('office')
      },
      pdfToPng: async () => {
        iworkCalls.push('pdf')
        return { pageCount: 1 }
      },
      rasterToPng: async (_input, png) => {
        iworkCalls.push('raster')
        await writePng(png)
      },
    })
    const pages = await open(iwork)
    const uploaded = await uploadParts(pages.service, STUDENT_A, [{ kind: 'file', filename: 'deck.pages', content: archive }])
    await pages.service.whenIdle()
    const pageId = uploaded.status === 201 ? uploaded.body.documents[0]?.id ?? '' : ''
    const page = await pages.repository.get(STUDENT_A, pageId)
    assert.equal(page?.status, 'ready')
    assert.equal(page?.previewSource, 'iwork_embedded')
    assert.equal(page?.previewPdfAvailable, false)
    assert.deepEqual(iworkCalls, ['raster'])
    const thumb = await readInside(join(pages.root, STUDENT_A, pageId), THUMB_NAME)
    assert.equal(thumb?.includes(Buffer.from('<svg')), false)
    assert.equal((await readInside(join(pages.root, STUDENT_A, pageId), 'original.pages'))?.equals(archive), true)

    const onlyPdf = zipDeflated([{ name: 'QuickLook/Preview.pdf', data: pdfBytes('only') }])
    const pdfCalls: string[] = []
    const pdfTools = tools({
      officeToPdf: async () => {
        pdfCalls.push('office')
      },
      pdfToPng: async (_pdf, png) => {
        pdfCalls.push('pdf')
        await writePng(png)
        return { pageCount: 1 }
      },
    })
    const pdfRun = await open(pdfTools)
    const pdfUpload = await uploadParts(pdfRun.service, STUDENT_A, [{ kind: 'file', filename: 'sheet.numbers', content: onlyPdf }])
    await pdfRun.service.whenIdle()
    const pdfId = pdfUpload.status === 201 ? pdfUpload.body.documents[0]?.id ?? '' : ''
    const pdfDoc = await pdfRun.repository.get(STUDENT_A, pdfId)
    assert.equal(pdfDoc?.previewSource, 'iwork_embedded')
    assert.equal(pdfDoc?.previewPdfAvailable, true)
    assert.deepEqual(pdfCalls, ['pdf'])

    const empty = await open(tools({ officeToPdf: async () => { throw new Error('should not run') } }))
    const emptyUpload = await uploadParts(empty.service, STUDENT_A, [
      { kind: 'file', filename: 'blank.key', content: zipStored([{ name: 'Index/Document.iwa', data: Buffer.from('nope') }]) },
    ])
    await empty.service.whenIdle()
    const emptyId = emptyUpload.status === 201 ? emptyUpload.body.documents[0]?.id ?? '' : ''
    assert.equal((await empty.repository.get(STUDENT_A, emptyId))?.status, 'preview_failed')
    assert.equal(await readInside(join(empty.root, STUDENT_A, emptyId), 'original.key') !== null, true)
  })

  it('renders text and a non-scriptable svg thumbnail without external tools', async () => {
    const calls: string[] = []
    const { service, repository, root } = await open(tools({
      rasterToPng: async () => {
        calls.push('raster')
      },
      officeToPdf: async () => {
        calls.push('office')
      },
    }))
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>ALERTTOKEN</script></svg>')
    const created = await uploadParts(service, STUDENT_A, [
      { kind: 'file', filename: 'notes.md', content: Buffer.from('# Biology\n\nMitochondria.\n') },
      { kind: 'file', filename: 'mark.svg', content: svg },
    ])
    await service.whenIdle()
    assert.equal(created.status, 201)
    const documents = created.status === 201 ? created.body.documents : []
    const markdown = documents.find((document) => document.ext === 'md')
    const image = documents.find((document) => document.ext === 'svg')
    assert.equal((await repository.get(STUDENT_A, markdown?.id ?? ''))?.previewSource, 'text')
    assert.equal((await repository.get(STUDENT_A, image?.id ?? ''))?.previewSource, 'image')
    const svgThumb = await readInside(join(root, STUDENT_A, image?.id ?? ''), THUMB_NAME)
    assert.equal(svgThumb?.subarray(0, 4).toString('hex'), '89504e47')
    assert.equal(svgThumb?.includes(Buffer.from('ALERTTOKEN')), false)
    assert.equal(calls.length, 0)
    const names = await (await import('node:fs/promises')).readdir(join(root, STUDENT_A, image?.id ?? ''))
    assert.equal(names.includes('thumb.svg'), false)
  })

  it('scales a png in-process and ignores zip-slip names', () => {
    const wide = pngBytes(600, 10)
    const scaled = decodePng(scalePngBytes(wide))
    assert.equal(scaled.width, 480)
    assert.equal(isSafeZipName('../etc/passwd'), false)
    assert.equal(isSafeZipName('QuickLook/Thumbnail.jpg'), true)
    const entries = readZipEntries(
      zipStored([
        { name: '../etc/passwd', data: Buffer.from('nope') },
        { name: 'quicklook/thumbnail.jpg', data: Buffer.from([0xff, 0xd8, 0xff]) },
      ]),
      ['QuickLook/Thumbnail.jpg'],
    )
    assert.equal(entries.has('QuickLook/Thumbnail.jpg'), true)
    assert.equal([...entries.keys()].some((name) => name.includes('..')), false)
  })

  it('plans libreoffice and poppler commands without a shell', async () => {
    const args = sofficeArguments('/tmp/profile', '/tmp/out', 'source; rm -rf .docx')
    assert.equal(args.includes('--headless'), true)
    assert.equal(args[args.indexOf('--convert-to') + 1], 'pdf')
    assert.equal(args.some((arg) => arg.startsWith('-env:UserInstallation=file://')), true)
    assert.equal(args.at(-1), 'source; rm -rf .docx')
    const thumbArgs = pdftoppmArguments('/tmp/a.pdf', '/tmp/thumb')
    assert.deepEqual(thumbArgs.slice(0, 3), ['-png', '-scale-to', '480'])
    assert.equal(thumbArgs.includes('webp'), false)
    assert.equal(SOFFICE_TIMEOUT_MS, 60_000)
    assert.deepEqual(applyNetworkIsolation('soffice', ['--headless'], true, true), {
      command: 'unshare',
      args: ['--net', '--', 'soffice', '--headless'],
    })
    assert.deepEqual(applyNetworkIsolation('soffice', ['--headless'], true, false).command, 'soffice')

    const seen: Array<{ command: string; shell: boolean; args: readonly string[] }> = []
    const child = new EventEmitter() as EventEmitter & {
      stdout: PassThrough
      stderr: PassThrough
      pid: number
      killed: boolean
      kill: (signal?: NodeJS.Signals) => boolean
    }
    child.stdout = new PassThrough()
    child.stderr = new PassThrough()
    child.pid = 4321
    child.killed = false
    child.kill = () => {
      child.killed = true
      return true
    }
    await assert.rejects(
      spawnCommand(
        {
          command: 'soffice',
          args: ['--headless', 'a name.pdf'],
          cwd: tmpdir(),
          env: { PATH: '/usr/bin' },
          timeoutMs: 20,
          isolateNetwork: false,
        },
        ((command: string, commandArgs: readonly string[], options: { shell: false }) => {
          seen.push({ command, shell: options.shell, args: commandArgs })
          return child
        }) as unknown as typeof import('node:child_process').spawn,
      ),
      (error: unknown) => error instanceof PreviewToolError && error.code === 'timeout',
    )
    assert.equal(seen[0]?.command, 'soffice')
    assert.equal(seen[0]?.shell, false)
    assert.deepEqual(seen[0]?.args, ['--headless', 'a name.pdf'])
    assert.equal(child.killed, true)

    const work = await mkdtemp(join(tmpdir(), 'focus-notes-tool-'))
    roots.push(work)
    const input = join(work, 'original.docx')
    await (await import('node:fs/promises')).writeFile(input, Buffer.from('docx'))
    const output = join(work, 'out.pdf')
    const requests: string[] = []
    const defaults = createDefaultTools(async (request) => {
      requests.push(request.command)
      assert.equal(request.isolateNetwork, true)
      assert.equal(request.timeoutMs, SOFFICE_TIMEOUT_MS)
      assert.equal(request.cwd.includes('lecture'), false)
      assert.equal(typeof request.env.HOME, 'string')
      assert.equal('npm_config_cache' in request.env, false)
      const outDir = request.args[request.args.indexOf('--outdir') + 1]
      assert.equal(typeof outDir, 'string')
      await (await import('node:fs/promises')).writeFile(join(outDir ?? '', 'source.pdf'), pdfBytes('lo'))
      return { code: 0, stdout: '', stderr: '' }
    })
    await defaults.officeToPdf(input, output)
    assert.equal(requests[0] === 'soffice' || requests[0] === 'libreoffice', true)
    assert.equal((await readFile(output)).subarray(0, 5).toString(), '%PDF-')

    await assert.rejects(
      createDefaultTools(async () => {
        const error = new Error('missing') as NodeJS.ErrnoException
        error.code = 'ENOENT'
        throw error
      }).pdfToPng(join(work, 'missing.pdf'), join(work, 'missing.png')),
      (error: unknown) => error instanceof PreviewToolError && error.code === 'missing',
    )
  })

  async function open(preview: PreviewTools) {
    const root = await mkdtemp(join(tmpdir(), 'focus-notes-preview-'))
    roots.push(root)
    const repository = new MemoryNoteRepository()
    const service = openNotesService({ rootDir: root, repository, tools: preview })
    return { service, repository, root }
  }
})

function tools(overrides: Partial<PreviewTools>): PreviewTools {
  return {
    async pdfToPng() {
      throw new PreviewToolError('failed')
    },
    async officeToPdf() {
      throw new PreviewToolError('failed')
    },
    async rasterToPng() {
      throw new PreviewToolError('failed')
    },
    ...overrides,
  }
}

async function writePng(path: string): Promise<void> {
  const { writeFile } = await import('node:fs/promises')
  await writeFile(path, pngBytes(1, 1))
}
