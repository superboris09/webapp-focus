import {
  ENERGIES,
  energyLabel,
  insightsEmptyCopy,
  moodLabel,
  sessionsCaption,
  summarizeCheckIns,
  type CheckIn,
  type Energy,
  type FocusPoint,
} from './model'

const ENERGY_ORDER: Energy[] = ['low', 'okay', 'great']

export default function InsightsPanel({
  items,
  sessions,
  sessionSource,
  timeZone,
}: {
  items: readonly CheckIn[]
  sessions: readonly FocusPoint[]
  sessionSource: 'server' | 'visit' | 'unavailable'
  timeZone: string
}) {
  const summary = summarizeCheckIns(items, sessionSource === 'unavailable' ? [] : sessions, timeZone)
  const copy = insightsEmptyCopy(summary.total)

  return (
    <div className="check-in-insights">
      {summary.ready ? (
        <>
          <p className="check-in-caption">
            {summary.total} check-ins. The bars repeat the numbers in the tables.
          </p>
          <ul className="check-in-legend" aria-hidden="true">
            {ENERGIES.map((item) => (
              <li key={item.id}>
                <span className={`check-in-swatch is-${item.id}`} />
                {item.label}
              </li>
            ))}
          </ul>
          <CountTable caption="Energy by time of day" rows={summary.byTime} />
          <CountTable caption="Energy by weekday" rows={summary.byWeekday} />
          <section className="check-in-section" aria-labelledby="check-in-sessions-heading">
            <h2 id="check-in-sessions-heading">Focus sessions after a check-in</h2>
            <p className="check-in-caption">{sessionsCaption(sessionSource)}</p>
            {sessionSource === 'unavailable' ? null : (
              <ul className="check-in-sessions">
                {summary.sessionsByEnergy.map((row) => (
                  <li key={row.energy}>
                    {row.label}: {row.sessions} {row.sessions === 1 ? 'focus session' : 'focus sessions'}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : (
        <div className="check-in-empty">
          <h2>{copy.title}</h2>
          <p>{copy.detail}</p>
        </div>
      )}
      {summary.recent.length > 0 ? (
        <section className="check-in-section" aria-labelledby="check-in-recent-heading">
          <h2 id="check-in-recent-heading">Recent check-ins</h2>
          <ol className="check-in-recent">
            {summary.recent.map((item) => (
              <li key={item.id}>
                <p>
                  <strong>{energyLabel(item.energy)}</strong>
                  {item.mood ? ` · ${moodLabel(item.mood)}` : ''}
                </p>
                {item.note ? <p className="check-in-note-line">{item.note}</p> : null}
                <time dateTime={item.createdAt}>{formatWhen(item.createdAt)}</time>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  )
}

function CountTable({
  caption,
  rows,
}: {
  caption: string
  rows: ReadonlyArray<{ id: string; label: string; counts: Record<Energy, number> }>
}) {
  const max = Math.max(1, ...rows.flatMap((row) => ENERGY_ORDER.map((energy) => row.counts[energy])))
  return (
    <table className="check-in-table">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">When</th>
          {ENERGIES.map((item) => (
            <th key={item.id} scope="col">
              {item.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <th scope="row">{row.label}</th>
            {ENERGY_ORDER.map((energy) => {
              const count = row.counts[energy]
              return (
                <td key={energy}>
                  <span className="check-in-count">{count}</span>
                  <span className="check-in-meter" aria-hidden="true">
                    <span className={`is-${energy}`} style={{ width: meterWidth(count, max) }} />
                  </span>
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function meterWidth(count: number, max: number): string {
  if (count <= 0 || max <= 0) return '0%'
  return `${Math.max(8, Math.round((count / max) * 100))}%`
}

function formatWhen(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Time unavailable'
  return new Intl.DateTimeFormat('en', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}
