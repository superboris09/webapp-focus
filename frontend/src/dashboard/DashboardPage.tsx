import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import {
  POMODORO_ACTION,
  POMODORO_HREF,
  POMODORO_TITLE,
  dashboardHeading,
  dashboardLede,
  loadDashboard,
  pendingDashboard,
  weekSummary,
  type DashboardSnapshot,
} from './dashboardHub'

export default function DashboardPage() {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot>(pendingDashboard)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    loadDashboard(controller.signal)
      .then((next) => {
        if (active) setSnapshot(next)
      })
      .catch(() => {
        /* An aborted load is dropped with the page. */
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [])

  const week = weekSummary(snapshot.week)

  return (
    <>
      <SiteHeader />
      <main className="dashboard">
        <p className="kicker">Dashboard</p>
        <h1>{dashboardHeading(snapshot.student)}</h1>
        <p className="dashboard-lede">{dashboardLede(snapshot.student)}</p>
        <ul className="hub-tiles">
          <li>
            <article className="hub-tile" aria-labelledby="pomodoro-title">
              <p className="kicker">Now</p>
              <h2 id="pomodoro-title">{POMODORO_TITLE}</h2>
              <p>A countdown for work or pause.</p>
              <Link className="button button-solid" to={POMODORO_HREF}>
                {POMODORO_ACTION}
              </Link>
            </article>
          </li>
        </ul>
        <section className="hub-week" aria-labelledby="week-title" aria-busy={snapshot.week.kind === 'pending'}>
          <h2 id="week-title">This week</h2>
          <p>{week.line}</p>
          {week.note ? <p className="hub-week-note">{week.note}</p> : null}
        </section>
      </main>
      <SiteFooter />
    </>
  )
}
