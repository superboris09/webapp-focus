import { describe, expect, it } from 'vitest'
import { PDF_ANNOTATION_MODE_DISABLE, PDF_GET_DOCUMENT_OPTIONS, pdfGetDocumentParams } from './pdfSafety'

describe('pdf.js load options', () => {
  it('passes only the locked-down getDocument options', () => {
    expect(pdfGetDocumentParams('/api/notes/documents/doc-1/file?kind=preview')).toEqual({
      url: '/api/notes/documents/doc-1/file?kind=preview',
      withCredentials: true,
      isEvalSupported: false,
      enableXfa: false,
    })
    expect(PDF_GET_DOCUMENT_OPTIONS).toEqual({
      withCredentials: true,
      isEvalSupported: false,
      enableXfa: false,
    })
    expect(PDF_ANNOTATION_MODE_DISABLE).toBe(0)
  })
})
