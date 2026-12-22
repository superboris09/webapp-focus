import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import { readPromptEnabled, shouldShowTimerPrompt, writePromptEnabled } from './model'

type StorageLike = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export default function TimerPrompt({
  timerBusy,
  suggestedMinutes,
  storage = window.localStorage,
}: {
  timerBusy: boolean
  suggestedMinutes: number | null
  storage?: StorageLike
}) {
  const { t } = useI18n()
  const [enabled, setEnabled] = useState(() => readPromptEnabled(storage))
  const [dismissed, setDismissed] = useState(false)
  const [problem, setProblem] = useState('')

  if (!shouldShowTimerPrompt({ enabled, dismissed, timerBusy, suggestedMinutes })) return null

  const onToggle = () => {
    const next = !enabled
    const written = writePromptEnabled(storage, next)
    if (!written.ok) {
      setProblem(t('checkIn.promptRememberStill'))
      return
    }
    setProblem('')
    setEnabled(next)
  }

  return (
    <aside className="check-in-prompt" aria-label={t('checkIn.promptAria')}>
      <p>{t('checkIn.promptLead')}</p>
      <div className="check-in-prompt-actions">
        <Link className="button button-solid" to="/check-in">
          {t('checkIn.checkInAction')}
        </Link>
        <button type="button" className="button" onClick={() => setDismissed(true)}>
          {t('checkIn.notNow')}
        </button>
      </div>
      <button type="button" className="theme-switch" role="switch" aria-checked={enabled} onClick={onToggle}>
        <span className="theme-switch-track" aria-hidden="true">
          <span className="theme-switch-thumb" />
        </span>
        {t('checkIn.showReminder')}
      </button>
      {problem ? (
        <p role="alert">{problem}</p>
      ) : (
        <p className="check-in-hint">{t('checkIn.promptTimerHint')}</p>
      )}
    </aside>
  )
}
