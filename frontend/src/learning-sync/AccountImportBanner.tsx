import { useEffect, useState } from 'react'
import { useI18n } from '../i18n'
import { canImportLocalLearningCopies, importLocalLearningCopies } from './localCopies'
import { resolveLearningSource } from './source'
import { notifySessionChanged, SESSION_CHANGED_EVENT } from '../identity/guestSession'

export default function AccountImportBanner({ onImported }: { onImported?: () => void }) {
  const { t } = useI18n()
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const refresh = () => {
      void (async () => {
        const source = await resolveLearningSource()
        if (!active || source.kind !== 'account') {
          if (active) setVisible(false)
          return
        }
        const allowed = await canImportLocalLearningCopies()
        if (active) setVisible(allowed)
      })().catch(() => {
        if (active) setVisible(false)
      })
    }
    refresh()
    window.addEventListener(SESSION_CHANGED_EVENT, refresh)
    return () => {
      active = false
      window.removeEventListener(SESSION_CHANGED_EVENT, refresh)
    }
  }, [])

  if (!visible) return null

  return (
    <aside className="account-import" role="status">
      <p>{t('timetable.importLocal')}</p>
      {error && <p role="alert">{error}</p>}
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true)
          setError('')
          void importLocalLearningCopies()
            .then(() => {
              setVisible(false)
              notifySessionChanged()
              onImported?.()
            })
            .catch((cause: unknown) => {
              setError(cause instanceof Error ? cause.message : t('timetable.importFailed'))
            })
            .finally(() => setBusy(false))
        }}
      >
        {t('timetable.importAction')}
      </button>
    </aside>
  )
}
