import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import { readAccountSession, type Student } from './accountClient'
import {
  accountNoteFileUrl,
  downloadAccountData,
  listAccountNoteFiles,
  type AccountNoteFile,
} from './accountExport'
import { SESSION_CHANGED_EVENT, ensureGuestSessionReady } from './guestSession'
import LanguageChoice from './LanguageChoice'
import './accountPage.css'

type SessionState =
  | { status: 'loading' }
  | { status: 'out' }
  | { status: 'down' }
  | { status: 'in'; student: Student }

export default function AccountPage() {
  const { t } = useI18n()
  const [session, setSession] = useState<SessionState>({ status: 'loading' })
  const [notes, setNotes] = useState<AccountNoteFile[] | null>(null)
  const [notesFailed, setNotesFailed] = useState(false)
  const [downloadState, setDownloadState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')

  useEffect(() => {
    let active = true
    const refresh = () => {
      void ensureGuestSessionReady()
        .then(() => readAccountSession())
        .then((result) => {
          if (!active) return
          if (result.state === 'in') setSession({ status: 'in', student: result.student })
          else if (result.state === 'out') setSession({ status: 'out' })
          else setSession({ status: 'down' })
        })
    }
    refresh()
    window.addEventListener(SESSION_CHANGED_EVENT, refresh)
    return () => {
      active = false
      window.removeEventListener(SESSION_CHANGED_EVENT, refresh)
    }
  }, [])

  useEffect(() => {
    if (session.status !== 'in') {
      setNotes(null)
      setNotesFailed(false)
      return
    }
    let active = true
    void listAccountNoteFiles().then((files) => {
      if (!active) return
      if (files === null) {
        setNotes(null)
        setNotesFailed(true)
        return
      }
      setNotes(files)
      setNotesFailed(false)
    })
    return () => {
      active = false
    }
  }, [session])

  const onDownload = async () => {
    if (downloadState === 'busy') return
    setDownloadState('busy')
    const result = await downloadAccountData()
    if (result === 'ok') setDownloadState('done')
    else setDownloadState('failed')
  }

  const student = session.status === 'in' ? session.student : null

  return (
    <>
      <SiteHeader />
      <main className="prose-page account-settings-page">
        <p className="kicker">{t('account.kicker')}</p>
        <h1>{t('account.title')}</h1>
        <p>{t('account.lead')}</p>

        <section aria-labelledby="account-details-title">
          <h2 id="account-details-title">{t('account.accountTitle')}</h2>
          {session.status === 'loading' ? <p>{t('common.loading')}</p> : null}
          {session.status === 'down' ? <p>{t('account.downloadFailed')}</p> : null}
          {session.status === 'out' ? (
            <>
              <p>{t('account.signedOut')}</p>
              <p>{t('account.signedOutLead')}</p>
              <p className="account-settings-actions">
                <Link className="button button-solid" to="/login">
                  {t('nav.logIn')}
                </Link>
                <Link className="button" to="/signup">
                  {t('nav.signUp')}
                </Link>
              </p>
            </>
          ) : null}
          {student ? (
            <dl className="account-details">
              <div>
                <dt>{t('account.username')}</dt>
                <dd>{student.username}</dd>
              </div>
              <div>
                <dt>{t('account.email')}</dt>
                <dd>{student.email}</dd>
              </div>
              <div>
                <dt>{t('account.status')}</dt>
                <dd>{student.isGuest === true ? t('account.guest') : t('account.signedIn')}</dd>
              </div>
            </dl>
          ) : null}
          {student?.isGuest === true ? <p>{t('account.guestLead')}</p> : null}
        </section>

        <section aria-labelledby="account-download-title">
          <h2 id="account-download-title">{t('account.downloadTitle')}</h2>
          {student ? (
            <>
              <p>{t('account.downloadLead')}</p>
              <p>
                <button type="button" className="button button-solid" onClick={() => void onDownload()} disabled={downloadState === 'busy'}>
                  {downloadState === 'busy' ? t('account.downloadBusy') : t('account.downloadButton')}
                </button>
              </p>
              {downloadState === 'done' ? <p role="status">{t('account.downloadDone')}</p> : null}
              {downloadState === 'failed' ? (
                <p role="alert">{t('account.downloadFailed')}</p>
              ) : null}

              <h3>{t('account.notesTitle')}</h3>
              <p>{t('account.notesLead')}</p>
              {notesFailed ? <p role="alert">{t('account.notesFailed')}</p> : null}
              {notes && notes.length === 0 ? <p>{t('account.notesEmpty')}</p> : null}
              {notes && notes.length > 0 ? (
                <ul className="account-note-files">
                  {notes.map((file) => (
                    <li key={file.id}>
                      <span>{file.name}</span>
                      <a className="button" href={accountNoteFileUrl(file.id)} download={file.name}>
                        {t('account.notesDownload')}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : session.status === 'out' || session.status === 'down' ? (
            <p>{t('account.downloadSignedOut')}</p>
          ) : null}
        </section>

        <section id="settings" aria-labelledby="account-settings-title">
          <h2 id="account-settings-title">{t('account.settingsTitle')}</h2>
          <LanguageChoice />
        </section>
      </main>
      <SiteFooter />
    </>
  )
}
