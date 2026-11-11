import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import DocumentViewer, { type ViewerDocument } from './DocumentViewer'
import { loadSharedNote, sharedFileUrl } from './notesClient'
import { streamKind, viewerKind, type SharedNote } from './notesModel'
import './notes.css'

export default function SharePage() {
  const { token = '' } = useParams()
  const [note, setNote] = useState<SharedNote | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading')

  useEffect(() => {
    let active = true
    void loadSharedNote(token).then((result) => {
      if (!active) return
      if (!result.ok) {
        setState('missing')
        return
      }
      setNote(result.data)
      setState('ready')
    })
    return () => {
      active = false
    }
  }, [token])

  const viewer = note ? toViewer(token, note) : null

  return (
    <>
      <SiteHeader />
      <main className="notes-page share-page">
        {state === 'loading' ? <p className="notes-status">Loading shared note…</p> : null}
        {state === 'missing' ? (
          <p className="notes-empty" role="alert">
            This link is missing, expired, or was revoked.
          </p>
        ) : null}
        {viewer && note ? (
          <DocumentViewer
            document={viewer}
            fileUrl={sharedFileUrl(token, streamKind(viewer))}
            downloadUrl={note.downloadAllowed ? sharedFileUrl(token, 'original') : null}
            variant="page"
            readOnly
            trackStudy={false}
          />
        ) : null}
      </main>
      <SiteFooter />
    </>
  )
}

function toViewer(token: string, note: SharedNote): ViewerDocument {
  const withoutPreview = viewerKind({ ext: note.ext, previewPdfAvailable: false })
  const previewPdfAvailable = note.previewAvailable && withoutPreview === 'unavailable'
  return {
    id: token,
    name: note.name,
    ext: note.ext,
    status: note.status,
    pageCount: note.pageCount,
    previewPdfAvailable,
    progress: null,
  }
}
