import { labelForLink } from '../study-link/options'
import {
  formatSpan,
  formatWhen,
  historyNote,
  sessionSpan,
  summarizeSessions,
  type FocusHistoryView,
  type HistoryRange,
} from './focusHistory'

type SessionTimelapseProps = {
  view: FocusHistoryView
  range: HistoryRange
  onRange: (range: HistoryRange) => void
}

const RANGES: { id: HistoryRange; label: string }[] = [
  { id: 'week', label: 'Past week' },
  { id: 'month', label: 'Past month' },
]

export default function SessionTimelapse({ view, range, onRange }: SessionTimelapseProps) {
  const note = historyNote(view)
  const recent = [...view.sessions].reverse()

  return (
    <section className="timer-lapse" aria-labelledby="timer-lapse-title">
      <div className="timer-lapse-head">
        <h2 id="timer-lapse-title">Sessions</h2>
        <div className="timer-segment" role="group" aria-label="History range">
          {RANGES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={range === item.id}
              onClick={() => onRange(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <p className="timer-lapse-summary">
        {view.pending && view.sessions.length === 0 ? 'Checking saved sessions.' : summarizeSessions(view.sessions)}
      </p>
      {note ? <p className="timer-lapse-note">{note}</p> : null}
      {view.sessions.length === 0 ? null : (
        <>
          <div className="timer-lapse-strip" aria-hidden="true">
            {view.sessions.map((session) => (
              <span
                key={session.id}
                className="timer-lapse-block"
                data-mode={session.mode}
                style={{ flexGrow: Math.max(sessionSpan(session), 1), flexBasis: 0 }}
                title={`${session.mode === 'work' ? 'Work' : 'Pause'}, ${formatSpan(sessionSpan(session))}`}
              />
            ))}
          </div>
          <ol className="timer-lapse-list">
            {recent.map((session) => (
              <li key={session.id}>
                <span className="timer-lapse-mode" data-mode={session.mode}>
                  {session.mode === 'work' ? 'Work' : 'Pause'}
                </span>
                <span className="timer-lapse-when">{formatWhen(session.startedAt, session.stoppedAt)}</span>
                <span className="timer-lapse-length">{formatSpan(sessionSpan(session))}</span>
                {session.moduleId || session.taskId ? (
                  <span className="timer-lapse-link">
                    {labelForLink({ moduleId: session.moduleId ?? null, taskId: session.taskId ?? null })}
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}
