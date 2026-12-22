import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import { useI18n } from '../i18n'
import { notesViewerTitle } from '../shell/documentTitle'
import { renderMarkdown } from './renderMarkdown'
import { useReadingProgress, useStudyHeartbeat } from './viewerSession'
import { PDF_ANNOTATION_MODE_DISABLE, pdfGetDocumentParams } from './pdfSafety'
import {
  highWaterPercent,
  imagePercent,
  imageProgressWrite,
  pagedPercent,
  pagedProgressWrite,
  scrollPercent,
  streamKind,
  textProgressWrite,
  viewerKind,
  type DocumentStatus,
  type ReadingProgress,
} from './notesModel'

export type ViewerDocument = {
  id: string
  name: string
  ext: string
  status: DocumentStatus
  pageCount: number | null
  previewPdfAvailable: boolean
  progress: ReadingProgress | null
}

type Props = {
  document: ViewerDocument
  fileUrl: string
  downloadUrl: string | null
  variant: 'modal' | 'page'
  readOnly: boolean
  trackStudy: boolean
  onClose?: () => void
  onProgress?: (progress: ReadingProgress) => void
  link?: ReactNode
}

export default function DocumentViewer({
  document: note,
  fileUrl,
  downloadUrl,
  variant,
  readOnly,
  trackStudy,
  onClose,
  onProgress,
  link,
}: Props) {
  const { t } = useI18n()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const progressRef = useRef(note.progress)
  progressRef.current = note.progress
  const schedule = useReadingProgress(note.id, !readOnly, (progress) => onProgress?.(progress))
  useStudyHeartbeat(trackStudy ? note.id : null, trackStudy && !readOnly)

  useEffect(() => {
    if (variant !== 'modal') return
    document.title = notesViewerTitle(note.name)
  }, [variant, note.name])

  useEffect(() => {
    if (variant !== 'modal') return
    const dialog = dialogRef.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [variant])

  const report = (write: ReturnType<typeof pagedProgressWrite>, computed: number) => {
    const previous = progressRef.current?.maxPercent ?? 0
    onProgress?.({
      percent: computed,
      maxPercent: highWaterPercent(previous, computed),
      page: write.page,
      pageCount: write.pageCount,
      scrollRatio: write.scrollRatio,
    })
    schedule(write)
  }

  const kind = viewerKind(note)
  const preparing = note.status === 'processing' && kind === 'unavailable'
  const body = preparing ? (
    <p className="viewer-message">{t('notes.preparing')}</p>
  ) : kind === 'pdf' ? (
    <PdfStage
      url={fileUrl}
      initialPage={note.progress?.page ?? 1}
      onPage={(page, furthest, pageCount) =>
        report(pagedProgressWrite(page, pageCount), pagedPercent(furthest, pageCount))
      }
    />
  ) : kind === 'image' ? (
    <ImageStage
      url={fileUrl}
      name={note.name}
      onLoad={() => report(imageProgressWrite(), imagePercent(true))}
    />
  ) : kind === 'markdown' || kind === 'text' ? (
    <TextStage
      url={fileUrl}
      markdown={kind === 'markdown'}
      initialRatio={note.progress?.scrollRatio ?? 0}
      onScroll={(ratio) => report(textProgressWrite(ratio), scrollPercent(ratio))}
    />
  ) : (
    <div className="viewer-message">
      <p>{t('notes.previewUnavailableFor', { ext: note.ext || t('notes.file') })}</p>
      {downloadUrl ? <a className="button button-solid" href={downloadUrl}>{t('notes.downloadOriginal')}</a> : null}
    </div>
  )

  const toolbar = (
    <header className="viewer-bar">
      <h2 id="viewer-title" title={note.name}>{note.name}</h2>
      <div className="viewer-bar-actions">
        {downloadUrl ? (
          <a className="button" href={downloadUrl}>
            {t('notes.download')}
          </a>
        ) : null}
        {variant === 'modal' && onClose ? (
          <button type="button" className="button button-solid" onClick={onClose}>
            {t('notes.close')}
          </button>
        ) : null}
      </div>
    </header>
  )

  if (variant === 'page') {
    return (
      <article className="viewer-page">
        {toolbar}
        {link}
        <div className="viewer-stage">{body}</div>
      </article>
    )
  }

  return (
    <dialog
      ref={dialogRef}
      className="viewer-dialog"
      aria-labelledby="viewer-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose?.()
      }}
    >
      <div className="viewer-dialog-inner">
        {toolbar}
        {link}
        <div className="viewer-stage">{body}</div>
      </div>
    </dialog>
  )
}

export function viewerFileUrl(note: { ext: string; previewPdfAvailable: boolean }, ownerUrl: (kind: 'original' | 'preview') => string) {
  return ownerUrl(streamKind(note))
}

function PdfStage({
  url,
  initialPage,
  onPage,
}: {
  url: string
  initialPage: number
  onPage: (page: number, furthest: number, pageCount: number) => void
}) {
  const { t } = useI18n()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const onPageRef = useRef(onPage)
  onPageRef.current = onPage
  const initialRef = useRef(initialPage)
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [page, setPage] = useState(Math.max(1, initialPage))
  const [count, setCount] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const maxPage = useRef(Math.max(1, initialPage))
  const docRef = useRef<PDFDocumentProxy | null>(null)

  useEffect(() => {
    let cancelled = false
    let loading: PDFDocumentLoadingTask | null = null
    const release = () => {
      const task = loading
      loading = null
      docRef.current = null
      if (task && !task.destroyed) void task.destroy()
    }
    setError(null)
    void (async () => {
      try {
        const pdfjs = await import('pdfjs-dist')
        if (!pdfjs.GlobalWorkerOptions.workerSrc) {
          const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
          pdfjs.GlobalWorkerOptions.workerSrc = worker.default
        }
        if (!pdfjs.GlobalWorkerOptions.rendererSrc) {
          const renderer = await import('pdfjs-dist/build/pdf.renderer.min.mjs?url')
          pdfjs.GlobalWorkerOptions.rendererSrc = renderer.default
        }
        loading = pdfjs.getDocument(pdfGetDocumentParams(url))
        const doc = await loading.promise
        if (cancelled) {
          release()
          return
        }
        const start = Math.min(Math.max(1, initialRef.current), doc.numPages)
        maxPage.current = Math.max(maxPage.current, start)
        docRef.current = doc
        setCount(doc.numPages)
        setPage(start)
        setPdf(doc)
        onPageRef.current(start, maxPage.current, doc.numPages)
      } catch {
        if (!cancelled) setError(t('notes.pdfFailed'))
      }
    })()
    return () => {
      cancelled = true
      release()
      setPdf(null)
    }
  }, [url])

  useEffect(() => {
    if (!pdf) return
    let cancelled = false
    let task: { cancel: () => void } | null = null
    void (async () => {
      const pdfPage = await pdf.getPage(page)
      if (cancelled) return
      const canvas = canvasRef.current
      const frame = frameRef.current
      if (!canvas) return
      const unscaled = pdfPage.getViewport({ scale: 1 })
      const width = frame?.clientWidth ?? unscaled.width
      const scale = Math.min(1.7, Math.max(0.4, (width - 8) / unscaled.width))
      const viewport = pdfPage.getViewport({ scale })
      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)
      const renderTask = pdfPage.render({
        canvas,
        viewport,
        annotationMode: PDF_ANNOTATION_MODE_DISABLE,
      })
      task = renderTask
      try {
        await renderTask.promise
      } catch {
        /* A newer page replaced this render. */
      }
    })()
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [pdf, page])

  const go = (next: number) => {
    if (!count) return
    const clamped = Math.min(count, Math.max(1, next))
    maxPage.current = Math.max(maxPage.current, clamped)
    setPage(clamped)
    onPageRef.current(clamped, maxPage.current, count)
  }

  if (error) return <p className="viewer-message" role="alert">{error}</p>

  return (
    <div className="pdf-stage" ref={frameRef}>
      <div className="pdf-controls">
        <button type="button" className="button" onClick={() => go(page - 1)} disabled={page <= 1}>
          {t('notes.previous')}
        </button>
        <span>
          {t('notes.pageOf', { page: count ? page : '…', count: count || '…' })}
        </span>
        <button type="button" className="button" onClick={() => go(page + 1)} disabled={!count || page >= count}>
          {t('notes.next')}
        </button>
      </div>
      <canvas ref={canvasRef} aria-label={t('notes.page', { page })} />
    </div>
  )
}

function ImageStage({ url, name, onLoad }: { url: string; name: string; onLoad: () => void }) {
  const { t } = useI18n()
  const [failed, setFailed] = useState(false)
  if (failed) return <p className="viewer-message" role="alert">{t('notes.imageFailed')}</p>
  return <img className="viewer-image" src={url} alt={name} onLoad={onLoad} onError={() => setFailed(true)} />
}

function TextStage({
  url,
  markdown,
  initialRatio,
  onScroll,
}: {
  url: string
  markdown: boolean
  initialRatio: number
  onScroll: (ratio: number) => void
}) {
  const { t } = useI18n()
  const ref = useRef<HTMLPreElement | HTMLDivElement>(null)
  const restored = useRef(false)
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    restored.current = false
    setText(null)
    setError(null)
    void fetch(url, { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error('missing')
        return response.text()
      })
      .then((body) => {
        if (active) setText(body)
      })
      .catch(() => {
        if (active) setError(t('notes.noteFailed'))
      })
    return () => {
      active = false
    }
  }, [url])

  useEffect(() => {
    const node = ref.current
    if (!node || text === null || restored.current) return
    restored.current = true
    const max = node.scrollHeight - node.clientHeight
    if (max > 0 && initialRatio > 0) node.scrollTop = initialRatio * max
  }, [text, initialRatio])

  if (error) return <p className="viewer-message" role="alert">{error}</p>
  if (text === null) return <p className="viewer-message">{t('notes.opening')}</p>

  const handleScroll = () => {
    const node = ref.current
    if (!node || !restored.current) return
    const max = node.scrollHeight - node.clientHeight
    const ratio = max <= 0 ? 1 : node.scrollTop / max
    onScroll(ratio)
  }

  if (!markdown) {
    return (
      <pre ref={ref as React.RefObject<HTMLPreElement | null>} className="viewer-text" onScroll={handleScroll}>
        {text}
      </pre>
    )
  }

  return (
    <div
      ref={ref as React.RefObject<HTMLDivElement | null>}
      className="viewer-markdown"
      onScroll={handleScroll}
      dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }}
    />
  )
}
