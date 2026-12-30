import { useEffect, useState } from 'react'
import { useI18n } from '../i18n'
import { labelForLink } from '../study-link/options'
import { loadTimetableFacts, type TimetableFacts } from '../insights/data/timetableFacts'
import { emptyActivityDocument } from '../timetable/learning-activity/types'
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

const RANGES: { id: HistoryRange; labelKey: 'timer.pastWeek' | 'timer.pastMonth' }[] = [
  { id: 'week', labelKey: 'timer.pastWeek' },
  { id: 'month', labelKey: 'timer.pastMonth' },
]

export default function SessionTimelapse({ view, range, onRange }: SessionTimelapseProps) {
  const { t } = useI18n()
  const note = historyNote(view)
  const recent = [...view.sessions].reverse()
  const [facts, setFacts] = useState<TimetableFacts>(() => ({ modules: [], activity: emptyActivityDocument() }))
  useEffect(() => {
    let active = true
    void loadTimetableFacts().then((next) => {
      if (active) setFacts(next)
    })
    return () => {
      active = false
    }
  }, [])

  return (
    <section className="timer-lapse" aria-labelledby="timer-lapse-title">
      <div className="timer-lapse-head">
        <h2 id="timer-lapse-title">{t('timer.sessions')}</h2>
        <div className="timer-segment" role="group" aria-label={t('timer.historyRange')}>
          {RANGES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={range === item.id}
              onClick={() => onRange(item.id)}
            >
              {t(item.labelKey)}
            </button>
          ))}
        </div>
      </div>
      <p className="timer-lapse-summary">
        {view.pending && view.sessions.length === 0 ? t('timer.checkingSaved') : summarizeSessions(view.sessions)}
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
                title={t('timer.sessionTitle', {
                  mode: session.mode === 'work' ? t('timer.work') : t('timer.pause'),
                  span: formatSpan(sessionSpan(session)),
                })}
              />
            ))}
          </div>
          <ol className="timer-lapse-list">
            {recent.map((session) => (
              <li key={session.id}>
                <span className="timer-lapse-mode" data-mode={session.mode}>
                  {session.mode === 'work' ? t('timer.work') : t('timer.pause')}
                </span>
                <span className="timer-lapse-when">{formatWhen(session.startedAt, session.stoppedAt)}</span>
                <span className="timer-lapse-length">{formatSpan(sessionSpan(session))}</span>
                {session.moduleId || session.taskId ? (
                  <span className="timer-lapse-link">
                    {labelForLink({ moduleId: session.moduleId ?? null, taskId: session.taskId ?? null }, facts)}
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
