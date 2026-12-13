import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  familyOf,
  originalStoredName,
  PREVIEW_PDF_NAME,
  THUMB_NAME,
  type NoteDocument,
  type PreviewSource,
} from './domain.js'
import { isLibreOfficeBlockReason } from './libreoffice.js'
import { renderTypographicPng } from './png.js'
import type { NoteRepository } from './repository.js'
import { isJpeg, isPdf } from './sniff.js'
import {
  commitGenerated,
  createIncomingDir,
  documentDirectory,
  fileSize,
  readInside,
  removeIncomingDir,
  usageBytes,
  writePrivateFile,
} from './storage.js'
import { PreviewToolError, type PreviewTools } from './tools.js'
import { readZipEntries } from './zip.js'

const IWORK_PREVIEWS = [
  'QuickLook/Thumbnail.jpg',
  'QuickLook/Preview.pdf',
  'preview.jpg',
  'preview-micro.jpg',
  'preview-web.jpg',
] as const

export type PreviewJob = {
  studentId: string
  documentId: string
}

export type PreviewDeps = {
  rootDir: string
  repository: NoteRepository
  tools: PreviewTools
  quotaBytes: number
  now: () => Date
  withLock: <T>(studentId: string, fn: () => Promise<T>) => Promise<T>
}

export class PreviewQueue {
  private tail: Promise<void> = Promise.resolve()

  enqueue(job: PreviewJob, run: (job: PreviewJob) => Promise<void>): void {
    this.tail = this.tail.then(() => run(job)).catch((error: unknown) => {
      const code = error instanceof PreviewToolError ? error.code : 'failed'
      console.error(`notes preview ${code} document ${job.documentId}`)
    })
  }

  drain(): Promise<void> {
    return this.tail
  }
}

export async function runPreview(job: PreviewJob, deps: PreviewDeps): Promise<void> {
  const existing = await deps.repository.get(job.studentId, job.documentId)
  if (!existing || existing.status !== 'processing') return

  const batchId = randomUUID()
  try {
    const work = await createIncomingDir(deps.rootDir, batchId)
    const generated = await generate(existing, deps.rootDir, work, deps.tools)
    await deps.withLock(existing.studentId, async () => {
      const current = await deps.repository.get(existing.studentId, existing.id)
      if (!current || current.status !== 'processing') return
      if (generated.failed || generated.thumb === null) {
        await markFailed(deps, current)
        return
      }
      const extra = await generatedBytes(generated)
      const used = await usageBytes(deps.rootDir, current.studentId)
      if (used + extra > deps.quotaBytes) {
        await markFailed(deps, current)
        return
      }
      const directory = documentDirectory(deps.rootDir, current.studentId, current.id)
      if (generated.previewPdf) await commitGenerated(directory, generated.previewPdf, PREVIEW_PDF_NAME)
      await commitGenerated(directory, generated.thumb, THUMB_NAME)
      await deps.repository.update(current.studentId, current.id, {
        status: 'ready',
        pageCount: generated.pageCount,
        thumbAvailable: true,
        previewPdfAvailable: generated.previewPdf !== null,
        previewSource: generated.source,
        updatedAt: deps.now().toISOString(),
      })
    })
  } catch (error) {
    const current = await deps.repository.get(existing.studentId, existing.id)
    if (current && current.status === 'processing') await markFailed(deps, current)
    if (!(error instanceof PreviewToolError)) {
      console.error(`notes preview failed document ${existing.id}`)
    }
  } finally {
    await removeIncomingDir(deps.rootDir, batchId)
  }
}

type Generated = {
  failed: boolean
  source: PreviewSource
  pageCount: number | null
  thumb: string | null
  previewPdf: string | null
}

async function generate(document: NoteDocument, rootDir: string, work: string, tools: PreviewTools): Promise<Generated> {
  try {
    const family = familyOf(document.ext)
    if (family === 'pdf') return await fromPdf(originalPath(rootDir, document), work, tools, 'pdf', null)
    if (family === 'text') return await fromText(document, rootDir, work)
    if (family === 'image') return await fromImage(document, rootDir, work, tools)
    // Office and OpenDocument only. PDFs stay on the Poppler path above.
    if (family === 'office') return await fromOffice(document, rootDir, work, tools)
    return await fromIwork(document, rootDir, work, tools)
  } catch (error) {
    if (error instanceof PreviewToolError) {
      if (isLibreOfficeBlockReason(error.code)) {
        console.error(`notes preview ${error.code} document ${document.id}`)
      }
      return { failed: true, source: 'none', pageCount: null, thumb: null, previewPdf: null }
    }
    throw error
  }
}

function originalPath(rootDir: string, document: NoteDocument): string {
  return join(documentDirectory(rootDir, document.studentId, document.id), originalStoredName(document.ext))
}

async function fromPdf(
  pdfPath: string,
  work: string,
  tools: PreviewTools,
  source: PreviewSource,
  previewPdf: string | null,
): Promise<Generated> {
  const thumb = join(work, THUMB_NAME)
  const result = await tools.pdfToPng(pdfPath, thumb)
  return { failed: false, source, pageCount: result.pageCount, thumb, previewPdf }
}

async function fromText(document: NoteDocument, rootDir: string, work: string): Promise<Generated> {
  const bytes = await originalBytes(rootDir, document)
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 4000))
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/[^\t\x20-\x7e]/g, ' ').trimEnd())
    .slice(0, 16)
  const visible = lines.some((line) => line.trim().length > 0) ? lines : [document.originalName, document.ext.toUpperCase()]
  const thumb = join(work, THUMB_NAME)
  await writePrivateFile(thumb, renderTypographicPng(visible))
  return { failed: false, source: 'text', pageCount: null, thumb, previewPdf: null }
}

async function fromImage(document: NoteDocument, rootDir: string, work: string, tools: PreviewTools): Promise<Generated> {
  const thumb = join(work, THUMB_NAME)
  if (document.ext === 'svg') {
    await writePrivateFile(thumb, renderTypographicPng([document.originalName, 'SVG', 'Not shown as a scriptable image.']))
    return { failed: false, source: 'image', pageCount: null, thumb, previewPdf: null }
  }
  await tools.rasterToPng(originalPath(rootDir, document), thumb, document.ext)
  return { failed: false, source: 'image', pageCount: null, thumb, previewPdf: null }
}

async function fromOffice(document: NoteDocument, rootDir: string, work: string, tools: PreviewTools): Promise<Generated> {
  const previewPdf = join(work, PREVIEW_PDF_NAME)
  await tools.officeToPdf(originalPath(rootDir, document), previewPdf)
  return fromPdf(previewPdf, work, tools, 'libreoffice', previewPdf)
}

async function fromIwork(document: NoteDocument, rootDir: string, work: string, tools: PreviewTools): Promise<Generated> {
  const entries = readZipEntries(await originalBytes(rootDir, document), IWORK_PREVIEWS)
  for (const [index, name] of IWORK_PREVIEWS.entries()) {
    const data = entries.get(name)
    if (!data) continue
    if (name.endsWith('.pdf') && isPdf(data)) {
      const produced = await embedPdf(data, work, tools, index)
      if (produced) return produced
    } else if (name.endsWith('.jpg') && isJpeg(data)) {
      const produced = await embedJpeg(data, work, tools, index)
      if (produced) return produced
    }
  }
  return { failed: true, source: 'none', pageCount: null, thumb: null, previewPdf: null }
}

async function embedPdf(data: Buffer, work: string, tools: PreviewTools, index: number): Promise<Generated | null> {
  const scratch = await mkdtemp(join(tmpdir(), 'focus-notes-iwork-'))
  try {
    const source = join(scratch, 'embedded.pdf')
    await writePrivateFile(source, data)
    const thumb = join(work, `attempt-${index}.png`)
    const result = await tools.pdfToPng(source, thumb)
    const previewPdf = join(work, PREVIEW_PDF_NAME)
    await writePrivateFile(previewPdf, data)
    return { failed: false, source: 'iwork_embedded', pageCount: result.pageCount, thumb, previewPdf }
  } catch (error) {
    if (error instanceof PreviewToolError) return null
    throw error
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}

async function embedJpeg(data: Buffer, work: string, tools: PreviewTools, index: number): Promise<Generated | null> {
  const scratch = await mkdtemp(join(tmpdir(), 'focus-notes-iwork-'))
  try {
    const source = join(scratch, 'embedded.jpg')
    await writePrivateFile(source, data)
    const thumb = join(work, `attempt-${index}.png`)
    await tools.rasterToPng(source, thumb, 'jpg')
    return { failed: false, source: 'iwork_embedded', pageCount: null, thumb, previewPdf: null }
  } catch (error) {
    if (error instanceof PreviewToolError) return null
    throw error
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}

async function originalBytes(rootDir: string, document: NoteDocument): Promise<Buffer> {
  const directory = documentDirectory(rootDir, document.studentId, document.id)
  const bytes = await readInside(directory, originalStoredName(document.ext))
  if (!bytes) throw new PreviewToolError('failed')
  return bytes
}

async function generatedBytes(generated: Generated): Promise<number> {
  let total = 0
  if (generated.thumb) total += await fileSize(generated.thumb)
  if (generated.previewPdf) total += await fileSize(generated.previewPdf)
  return total
}

async function markFailed(deps: PreviewDeps, document: NoteDocument): Promise<void> {
  await deps.repository.update(document.studentId, document.id, {
    status: 'preview_failed',
    pageCount: null,
    thumbAvailable: false,
    previewPdfAvailable: false,
    previewSource: 'none',
    updatedAt: deps.now().toISOString(),
  })
}
