import type { Worker as TesseractWorker } from 'tesseract.js'
import { validateImageFile, type OcrLine } from './imageImport'

export type OcrProgress = { label: string; fraction: number }
export type OcrResult = { text: string; lines: OcrLine[] }
type Options = { signal: AbortSignal; onProgress: (progress: OcrProgress) => void }
export type OcrEngine = Pick<TesseractWorker, 'recognize' | 'terminate' | 'setParameters'>
export type EngineFactory = (report: Options['onProgress']) => Promise<OcrEngine>
const aborted = () => new DOMException('Erkennung abgebrochen.', 'AbortError')

/** Bounded upsampling for tiny screenshot fonts; large images are never enlarged. */
export function ocrImageDimensions(width: number, height: number) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) throw new Error('Ungültige Bildabmessungen.')
  const scale = Math.max(1, Math.min(3, 2200 / Math.max(width, height), Math.sqrt(6_000_000 / (width * height))))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/** Injectable lifecycle for cancellation/error tests; neither factory nor worker receives a remote image URL. */
export async function recognizeWithEngine(image: Blob, options: Options, factory: EngineFactory): Promise<OcrResult> {
  let engine: OcrEngine | undefined
  let finished = false
  let rejectStop: (reason: Error) => void = () => undefined
  const stopPromise = new Promise<never>((_, reject) => { rejectStop = reject })
  const report = (progress: OcrProgress) => { if (!finished && !options.signal.aborted) options.onProgress(progress) }
  const stop = () => rejectStop(aborted())
  if (options.signal.aborted) throw aborted()
  options.signal.addEventListener('abort', stop, { once: true })
  const timer = setTimeout(() => rejectStop(new Error('Die Bilderkennung hat zu lange gedauert. Bitte einen kleineren Ausschnitt versuchen oder manuell ergänzen.')), 90_000)
  const work = (async () => {
    engine = await factory(report)
    if (finished || options.signal.aborted) { await engine.terminate(); engine = undefined; throw aborted() }
    // Sparse text is appropriate for distributed tiles; interpretation remains conservative.
    await engine.setParameters({ tessedit_pageseg_mode: '11' as import('tesseract.js').PSM, preserve_interword_spaces: '1' })
    const { data } = await engine.recognize(image, {}, { blocks: true, text: true })
    return { text: data.text, lines: (data.blocks ?? []).flatMap((block, index) => block.paragraphs.flatMap(paragraph => paragraph.lines.map(line => ({
      text: line.text, confidence: line.confidence, bbox: line.bbox,
      blockId: String(index),
      words: line.words.map(word => ({ text: word.text, confidence: word.confidence, bbox: word.bbox })),
    })))) }
  })()
  try { return await Promise.race([work, stopPromise]) }
  finally {
    finished = true; clearTimeout(timer); options.signal.removeEventListener('abort', stop)
    if (engine) { void engine.terminate().catch(() => undefined); engine = undefined }
    // A factory still initializing sees finished and terminates as soon as it resolves.
  }
}

export async function recognizeStudyImage(file: File, options: Options): Promise<OcrResult> {
  validateImageFile(file)
  if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') throw new Error('Dieser Browser unterstützt die lokale Bilderkennung nicht. Bitte Einträge manuell ergänzen.')
  let bitmap: ImageBitmap
  try { bitmap = await createImageBitmap(file) } catch { throw new Error('Das Bild konnte nicht gelesen werden. Bitte ein gültiges PNG-, JPEG- oder WebP-Bild verwenden oder manuell ergänzen.') }
  let input: Blob = file
  try {
    if (options.signal.aborted) throw aborted()
    const pixels = bitmap.width * bitmap.height
    if (pixels > 20_000_000) throw new Error('Das Bild ist zu groß (höchstens 20 Megapixel). Bitte einen kleineren Ausschnitt wählen.')
    const dimensions = ocrImageDimensions(bitmap.width, bitmap.height)
    if (dimensions.width !== bitmap.width || dimensions.height !== bitmap.height) {
      options.onProgress({ label: 'Kleine Schrift wird lokal vergrößert', fraction: .05 })
      const canvas = document.createElement('canvas')
      canvas.width = dimensions.width; canvas.height = dimensions.height
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Das Bild konnte nicht für die lokale Erkennung vorbereitet werden.')
      context.imageSmoothingEnabled = true; context.imageSmoothingQuality = 'high'
      context.drawImage(bitmap, 0, 0, dimensions.width, dimensions.height)
      input = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Bildaufbereitung fehlgeschlagen.')), 'image/png'))
      canvas.width = 0; canvas.height = 0
    }
  } finally { bitmap.close() }
  return recognizeWithEngine(input, options, async report => {
    report({ label: 'Lokale OCR wird geladen', fraction: 0 })
    const { createWorker } = await import('tesseract.js')
    const base = new URL(`${import.meta.env.BASE_URL}ocr/`, window.location.origin).href
    let rejectFailure: (error: Error) => void = () => undefined
    let failed = false
    const failure = new Promise<never>((_, reject) => { rejectFailure = reject })
    const creating = createWorker('deu', 1, {
      workerPath: `${base}worker.min.js`, corePath: base, langPath: base.replace(/\/$/, ''),
      workerBlobURL: false, cacheMethod: 'none',
      errorHandler: cause => { failed = true; rejectFailure(new Error(String(cause))) },
      logger: event => {
        const reading = event.status === 'recognizing text'
        report({ label: reading ? 'Text und Positionen werden erkannt' : 'Lokale OCR und Sprachdaten werden vorbereitet',
          fraction: reading ? .3 + event.progress * .7 : event.progress * .3 })
      },
    }).then(async worker => {
      if (failed) { await worker.terminate(); throw new Error('Lokale OCR konnte nicht initialisiert werden.') }
      return worker
    })
    return Promise.race([creating, failure])
  })
}
