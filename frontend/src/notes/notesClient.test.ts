import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createShareLink,
  deleteDocument,
  loadSharedNote,
  deleteDocuments,
  deleteTopic,
  listTopics,
  loadStudyWeek,
  revokeShareLinks,
  saveProgress,
  sendHeartbeat,
  updateDocument,
  updateTopic,
  uploadDocuments,
} from './notesClient'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fetchMock = vi.fn((url: unknown, init?: RequestInit) => Promise.resolve(handler(String(url), init)))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const topic = { id: 'topic-1', name: 'Biology', sortOrder: 0, documentCount: 1 }

const document = {
  id: 'doc-1',
  topicId: 'topic-1',
  name: 'lecture-03.docx',
  ext: 'docx',
  mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  sizeBytes: 204800,
  status: 'ready',
  pageCount: 12,
  thumbAvailable: true,
  previewPdfAvailable: true,
  previewSource: 'libreoffice',
  progress: { percent: 72, maxPercent: 72, page: 9, pageCount: 12, scrollRatio: null },
  createdAt: '2026-11-11T07:00:00.000Z',
  updatedAt: '2026-11-11T08:10:00.000Z',
}

describe('notes client', () => {
  it('lists topics with the session cookie', async () => {
    const fetchMock = mockFetch(() => jsonResponse(200, { topics: [topic] }))
    const result = await listTopics()
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.data).toEqual([topic])
    expect(fetchMock).toHaveBeenCalledWith('/api/notes/topics', expect.objectContaining({
      method: 'GET',
      credentials: 'include',
    }))
  })

  it('treats 401 as signed out and 404 as missing', async () => {
    mockFetch(() => jsonResponse(401, { error: 'unauthenticated', message: 'Sign in to continue.' }))
    const denied = await listTopics()
    expect(denied).toMatchObject({
      ok: false,
      kind: 'unauthenticated',
      status: 401,
      error: 'unauthenticated',
      message: 'Sign in to continue.',
    })

    mockFetch(() => jsonResponse(404, { error: 'not_found' }))
    const missing = await deleteDocument('doc-other')
    expect(missing).toMatchObject({ ok: false, kind: 'not_found', status: 404, error: 'not_found' })
  })

  it('reports a missing service without throwing', async () => {
    mockFetch(() => Promise.reject(new Error('offline')))
    const result = await listTopics()
    expect(result).toMatchObject({ ok: false, kind: 'unavailable', status: 0 })
  })

  it('patches topics and documents, and deletes with the agreed verbs', async () => {
    const fetchMock = mockFetch((url, init) => {
      if (init?.method === 'PATCH' && url.endsWith('/topics/topic-1')) return jsonResponse(200, { ...topic, name: 'Life science' })
      if (init?.method === 'DELETE' && url.endsWith('/topics/topic-1')) return jsonResponse(200, { ok: true, movedDocumentCount: 3 })
      if (init?.method === 'PATCH' && url.endsWith('/documents/doc-1')) return jsonResponse(200, { ...document, topicId: null })
      if (init?.method === 'DELETE' && url.endsWith('/documents/doc-1')) return jsonResponse(200, { ok: true })
      if (init?.method === 'POST' && url.endsWith('/documents/delete')) return jsonResponse(200, { ok: true, deleted: ['doc-1', 'doc-2'] })
      if (init?.method === 'DELETE' && url.endsWith('/share')) return jsonResponse(200, { ok: true })
      return jsonResponse(500, { error: 'unexpected', url, method: init?.method })
    })

    const renamed = await updateTopic('topic-1', { name: 'Life science' })
    expect(renamed.ok && renamed.data.name).toBe('Life science')
    const removed = await deleteTopic('topic-1')
    expect(removed.ok && removed.data.movedDocumentCount).toBe(3)
    const moved = await updateDocument('doc-1', { topicId: null })
    expect(moved.ok && moved.data.topicId).toBeNull()
    const one = await deleteDocument('doc-1')
    expect(one.ok).toBe(true)
    const bulk = await deleteDocuments(['doc-1', 'doc-2'])
    expect(bulk.ok && bulk.data.deleted).toEqual(['doc-1', 'doc-2'])
    const revoked = await revokeShareLinks('doc-1')
    expect(revoked.ok).toBe(true)

    const bodies = fetchMock.mock.calls.map((call) => {
      const init = call[1] as RequestInit
      return { url: String(call[0]), method: init.method, body: init.body }
    })
    expect(bodies).toEqual([
      { url: '/api/notes/topics/topic-1', method: 'PATCH', body: JSON.stringify({ name: 'Life science' }) },
      { url: '/api/notes/topics/topic-1', method: 'DELETE', body: undefined },
      { url: '/api/notes/documents/doc-1', method: 'PATCH', body: JSON.stringify({ topicId: null }) },
      { url: '/api/notes/documents/doc-1', method: 'DELETE', body: undefined },
      { url: '/api/notes/documents/delete', method: 'POST', body: JSON.stringify({ ids: ['doc-1', 'doc-2'] }) },
      { url: '/api/notes/documents/doc-1/share', method: 'DELETE', body: undefined },
    ])
  })

  it('uploads multipart files and keeps per-file errors', async () => {
    const fetchMock = mockFetch(async (_url, init) => {
      const form = init?.body as FormData
      expect(form.get('topicId')).toBe('topic-1')
      expect(form.getAll('files')).toHaveLength(1)
      return jsonResponse(201, {
        documents: [{ ...document, status: 'processing' }],
        errors: [{ name: 'virus.exe', error: 'unsupported_type' }],
      })
    })

    const file = new File(['# notes'], 'lecture.md', { type: 'text/markdown' })
    const result = await uploadDocuments([file], 'topic-1')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.documents[0]?.status).toBe('processing')
      expect(result.data.errors).toEqual([{ name: 'virus.exe', error: 'unsupported_type' }])
    }
    expect(fetchMock).toHaveBeenCalledWith('/api/notes/documents', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
    }))
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(new Headers(init.headers).get('Content-Type')).toBeNull()
  })

  it('puts progress and posts a heartbeat for one slice', async () => {
    const fetchMock = mockFetch((url) => {
      if (url.endsWith('/progress')) {
        return jsonResponse(200, { percent: 75, maxPercent: 75, page: 9, pageCount: 12, scrollRatio: null })
      }
      return jsonResponse(200, { id: 'slice-1', seconds: 15 })
    })

    const progress = await saveProgress('doc-1', { page: 9, pageCount: 12, scrollRatio: null })
    expect(progress.ok && progress.data.maxPercent).toBe(75)
    const beat = await sendHeartbeat({
      documentId: 'doc-1',
      sliceId: 'slice-1',
      clientStartedAt: '2026-11-11T08:00:00.000Z',
      seconds: 15,
    })
    expect(beat.ok && beat.data).toEqual({ id: 'slice-1', seconds: 15 })

    const progressInit = fetchMock.mock.calls[0]?.[1] as RequestInit
    const beatInit = fetchMock.mock.calls[1]?.[1] as RequestInit
    expect(progressInit.method).toBe('PUT')
    expect(beatInit.method).toBe('POST')
    expect(beatInit.body).toBe(JSON.stringify({
      documentId: 'doc-1',
      sliceId: 'slice-1',
      clientStartedAt: '2026-11-11T08:00:00.000Z',
      seconds: 15,
    }))
  })

  it('retries the study week with Europe/Berlin when the timezone is rejected', async () => {
    const urls: string[] = []
    mockFetch((url) => {
      urls.push(url)
      if (url.includes('America')) return jsonResponse(400, { error: 'invalid_query', message: 'Bad timezone.' })
      return jsonResponse(200, {
        weekStart: '2026-11-09',
        timezone: 'Europe/Berlin',
        yMax: 10,
        yStep: 2,
        days: [{ date: '2026-11-09', weekday: 'Mon', viewerHours: 1.5, pomodoroWorkHours: 0 }],
      })
    })

    const result = await loadStudyWeek('America/New_York')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.data.days[0]?.viewerHours).toBe(1.5)
    expect(urls[0]).toContain('tz=America%2FNew_York')
    expect(urls[1]).toContain('tz=Europe%2FBerlin')
  })

  it('creates a share link without sending an expiry of its own', async () => {
    const fetchMock = mockFetch((_url, init) => {
      expect(init?.body).toBe('{}')
      return jsonResponse(201, { url: 'https://focus.example/share/n/token', expiresAt: '2026-11-18T08:00:00.000Z' })
    })
    const result = await createShareLink('doc-1')
    expect(result.ok && result.data.expiresAt).toBe('2026-11-18T08:00:00.000Z')
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/notes/documents/doc-1/share')
  })

  it('reads public share metadata only from the nested document', async () => {
    const shared = {
      document: {
        name: 'lecture-03.docx',
        ext: 'DOCX',
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        status: 'ready',
        previewPdfAvailable: true,
        thumbAvailable: false,
      },
      expiresAt: '2026-11-18T08:00:00.000Z',
    }
    mockFetch(() => jsonResponse(200, shared))
    const result = await loadSharedNote('token')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data).toEqual({
        document: { ...shared.document, ext: 'docx' },
        expiresAt: shared.expiresAt,
      })
    }

    mockFetch(() => jsonResponse(200, { name: 'lecture-03.docx', ext: 'docx', expiresAt: shared.expiresAt }))
    const flat = await loadSharedNote('token')
    expect(flat).toMatchObject({ ok: false, kind: 'unavailable' })
  })
})
