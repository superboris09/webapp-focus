import { Link } from 'react-router-dom'

import { useI18n } from '../i18n'
import {
  dayLabel,
  displaySentence,
  energyDisplay,
  moodDisplay,
  type WeekSummary,
} from './domain'
import {
  bestDayLabel,
  brainLine,
  dayLine,
  emptyBrain,
  emptyCheckIn,
  emptyFocus,
  energyLine,
  focusTimeLabel,
  followLine,
  notesCopy,
  sessionCountLabel,
} from './present'

export function WeekSections({ summary }: { summary: WeekSummary }) {
  const { t, formatDateTime } = useI18n()
  const brain = brainLine(summary.brainDump)
  const notes = notesCopy(summary.notes)
  const focusEmpty = emptyFocus()
  const brainEmpty = emptyBrain()
  const checkInEmpty = emptyCheckIn()
  const maxFocus = Math.max(1, ...summary.focus.days.map((day) => day.seconds))
  const maxEnergy = Math.max(
    1,
    summary.checkIn.distribution.low,
    summary.checkIn.distribution.okay,
    summary.checkIn.distribution.great,
  )

  return (
    <div className="reflection-sections">
      <p className="reflection-summary">{displaySentence(summary)}</p>

      <section aria-labelledby="reflection-focus">
        <h2 id="reflection-focus">{t('reflection.focus')}</h2>
        {summary.focus.sessionsCompleted === 0 ? (
          <Empty title={focusEmpty.title} detail={focusEmpty.detail} />
        ) : (
          <>
            <p>
              {sessionCountLabel(summary.focus.sessionsCompleted)}. {focusTimeLabel(summary.focus.totalSeconds)}.
            </p>
            {summary.focus.bestDay ? <p>{bestDayLabel(summary.focus.bestDay.label)}.</p> : null}
            <table className="reflection-table">
              <caption>{t('reflection.focusEachDay')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('reflection.day')}</th>
                  <th scope="col">{t('reflection.time')}</th>
                </tr>
              </thead>
              <tbody>
                {summary.focus.days.map((day) => (
                  <tr key={day.date}>
                    <th scope="row">{dayLabel(day.label)}</th>
                    <td>
                      <span className="reflection-count">
                        {dayLine(day.label, day.seconds, day.sessions).replace(`${dayLabel(day.label)}: `, '')}
                      </span>
                      <span className="reflection-meter" aria-hidden="true">
                        <span style={{ width: meterWidth(day.seconds, maxFocus) }} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      <section aria-labelledby="reflection-brain">
        <h2 id="reflection-brain">{t('reflection.brainDump')}</h2>
        {brain ? <p>{brain}.</p> : <Empty title={brainEmpty.title} detail={brainEmpty.detail} />}
        {summary.brainDump.openTasks.length > 0 ? (
          <ul className="reflection-open">
            {summary.brainDump.openTasks.map((task) => (
              <li key={task.id}>{task.text}</li>
            ))}
          </ul>
        ) : null}
        {summary.brainDump.openTaskCount > summary.brainDump.openTasks.length ? (
          <p>{t('reflection.moreOpenTasks')}</p>
        ) : null}
      </section>

      <section aria-labelledby="reflection-energy">
        <h2 id="reflection-energy">{t('reflection.energyMood')}</h2>
        {summary.checkIn.total === 0 ? (
          <Empty title={checkInEmpty.title} detail={checkInEmpty.detail} />
        ) : (
          <>
            <p>{t('reflection.checkInCount', { count: summary.checkIn.total })}.</p>
            {summary.checkIn.highest?.when ? (
              <p>{t('reflection.highestEnergy', { when: summary.checkIn.highest.when })}</p>
            ) : null}
            <table className="reflection-table">
              <caption>{t('reflection.energyThisWeek')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('reflection.energy')}</th>
                  <th scope="col">{t('reflection.checkIns')}</th>
                </tr>
              </thead>
              <tbody>
                {(['low', 'okay', 'great'] as const).map((energy) => (
                  <tr key={energy}>
                    <th scope="row">{energyDisplay(energy)}</th>
                    <td>
                      <span className="reflection-count">{energyLine(summary.checkIn.distribution[energy], energy)}</span>
                      <span className="reflection-meter" aria-hidden="true">
                        <span
                          className={`is-${energy}`}
                          style={{ width: meterWidth(summary.checkIn.distribution[energy], maxEnergy) }}
                        />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h3>{t('reflection.moodOverWeek')}</h3>
            <ol className="reflection-moods">
              {summary.checkIn.items.map((item) => (
                <li key={item.id}>
                  <p>
                    <strong>{dayLabel(item.dayLabel)}</strong>
                    {` · ${energyDisplay(item.energy)}`}
                    {item.mood ? ` · ${moodDisplay(item.mood)}` : ''}
                  </p>
                  {item.note ? <p>{item.note}</p> : null}
                  <time dateTime={item.createdAt}>
                    {formatWhen(item.createdAt, formatDateTime, t('reflection.timeUnavailable'))}
                  </time>
                </li>
              ))}
            </ol>
            <h3>{t('reflection.sessionsAfter')}</h3>
            <ul className="reflection-follow">
              {summary.checkIn.sessionsByEnergy.map((row) => (
                <li key={row.energy}>{followLine(row.label, row.sessions, row.energy)}</li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby="reflection-notes">
        <h2 id="reflection-notes">{t('reflection.notes')}</h2>
        {notes ? (
          <Empty title={notes.title} detail={notes.detail} />
        ) : summary.notes.available ? (
          <ul className="reflection-notes">
            {summary.notes.created.map((note) => (
              <li key={note.id}>
                <Link to={`/notes/d/${encodeURIComponent(note.id)}`}>{note.name}</Link>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  )
}

export function PerformanceBlock() {
  const { t } = useI18n()
  return (
    <section className="reflection-sample" aria-labelledby="reflection-performance">
      <h2 id="reflection-performance">{t('reflection.performance')}</h2>
      <p>{t('reflection.performanceLead')}</p>
      <p>
        <Link className="button" to="/performance">
          {t('reflection.openPerformance')}
        </Link>
      </p>
    </section>
  )
}

function Empty({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="reflection-empty">
      <h3>{title}</h3>
      <p>{detail}</p>
    </div>
  )
}

function meterWidth(value: number, max: number): string {
  if (value <= 0 || max <= 0) return '0%'
  return `${Math.max(8, Math.round((value / max) * 100))}%`
}

function formatWhen(
  iso: string,
  formatDateTime: (value: Date | number | string, options?: Intl.DateTimeFormatOptions) => string,
  unavailable: string,
): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return unavailable
  return formatDateTime(date, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}
