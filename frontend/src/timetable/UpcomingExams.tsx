import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useModules } from '../modules/useModules'
import { upcomingExams } from '../modules/module.selectors'
import { timetableModuleNavigation } from '../modules/moduleNavigation'
import { formatExamDate } from '../components/modules/ModuleList'
import CompactList from './ui/CompactList'

export default function UpcomingExams() {
  const { modules } = useModules()
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      clearTimeout(timeout)
      const current = new Date()
      setNow(current)
      const midnight = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1)
      timeout = setTimeout(refresh, midnight.getTime() - current.getTime() + 50)
    }
    refresh()
    window.addEventListener('focus', refresh)
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timeout)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const exams = upcomingExams(modules, now)
  return <section className="timetable-exams" aria-labelledby="upcoming-exams-title">
    <h2 id="upcoming-exams-title">Kommende Prüfungen</h2>
    {exams.length === 0 ? <p>Keine kommenden Prüfungen eingetragen. Module ohne Prüfungstermin findest du weiterhin in der Modulübersicht.</p>
      : <CompactList items={exams} label="kommenden Prüfungen" className="timetable-exam-list" renderItem={({ module, examDate, daysRemaining }) => <li key={module.id}>
          <Link to={timetableModuleNavigation.detail(module.id)}>{module.name}</Link>
          <time dateTime={examDate}>{formatExamDate(examDate)}</time>
          <span>{module.creditPoints.toLocaleString('de-DE')} CP</span>
          <strong>{daysRemaining === 0 ? 'Heute' : daysRemaining === 1 ? 'In 1 Tag' : `In ${daysRemaining} Tagen`}</strong>
        </li>} />}
  </section>
}
