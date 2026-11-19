import { useState } from 'react'
import { Link } from 'react-router-dom'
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
  const [enabled, setEnabled] = useState(() => readPromptEnabled(storage))
  const [dismissed, setDismissed] = useState(false)
  const [problem, setProblem] = useState('')

  if (!shouldShowTimerPrompt({ enabled, dismissed, timerBusy, suggestedMinutes })) return null

  const onToggle = () => {
    const next = !enabled
    const written = writePromptEnabled(storage, next)
    if (!written.ok) {
      setProblem('This browser could not remember that choice. The reminder is still here.')
      return
    }
    setProblem('')
    setEnabled(next)
  }

  return (
    <aside className="check-in-prompt" aria-label="Check-in reminder">
      <p>A few-second check-in can match this session to your energy. You can start without it.</p>
      <div className="check-in-prompt-actions">
        <Link className="button button-solid" to="/check-in">
          Check in
        </Link>
        <button type="button" className="button" onClick={() => setDismissed(true)}>
          Not now
        </button>
      </div>
      <button type="button" className="theme-switch" role="switch" aria-checked={enabled} onClick={onToggle}>
        <span className="theme-switch-track" aria-hidden="true">
          <span className="theme-switch-thumb" />
        </span>
        Show this reminder
      </button>
      {problem ? (
        <p role="alert">{problem}</p>
      ) : (
        <p className="check-in-hint">The timer starts either way. This choice stays on this device.</p>
      )}
    </aside>
  )
}
