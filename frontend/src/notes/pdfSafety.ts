/**
 * PDF.js load options for the in-app viewer.
 *
 * The viewer paints pages onto a canvas only. It does not load
 * `pdf_viewer`, `PDFScriptingManager`, `AnnotationLayer`, or `XfaLayer`,
 * so PDF JavaScript and XFA forms never run. `isEvalSupported: false` is
 * passed even though 6.x removed the eval font path, so a future build
 * cannot turn that path back on by default.
 */
export const PDF_GET_DOCUMENT_OPTIONS = {
  withCredentials: true,
  isEvalSupported: false,
  enableXfa: false,
} as const

/** pdfjs `AnnotationMode.DISABLE` — no annotation layer on the canvas. */
export const PDF_ANNOTATION_MODE_DISABLE = 0

export function pdfGetDocumentParams(url: string) {
  return {
    url,
    ...PDF_GET_DOCUMENT_OPTIONS,
  }
}
