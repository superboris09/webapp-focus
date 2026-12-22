import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useI18n } from '../i18n'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import DocumentViewer, { type ViewerDocument } from './DocumentViewer'
import { loadSharedNote, sharedFileUrl } from './notesClient'
import { streamKind, type SharedNote } from './notesModel'
import './notes.css'

export default function SharePage() {
  const { t } = useI18n()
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
        {state === 'loading' ? <p className="notes-status">{t('notes.loadingShared')}</p> : null}
        {state === 'missing' ? (
          <p className="notes-empty" role="alert">
            {t('notes.shareMissing')}
          </p>
        ) : null}
        {viewer && note ? (
          <DocumentViewer
            document={viewer}
            fileUrl={sharedFileUrl(token, streamKind(viewer))}
            downloadUrl={sharedFileUrl(token, 'original')}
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
  return {
    id: token,
    name: note.document.name,
    ext: note.document.ext,
    status: note.document.status,
    pageCount: null,
    previewPdfAvailable: note.document.previewPdfAvailable,
    progress: null,
  }
}
