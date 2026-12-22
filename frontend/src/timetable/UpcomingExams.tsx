import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import { useModules } from '../modules/useModules'
import { upcomingExams } from '../modules/module.selectors'
import { timetableModuleNavigation } from '../modules/moduleNavigation'
import { formatExamDate } from '../components/modules/ModuleList'
import CompactList from './ui/CompactList'

export default function UpcomingExams() {
  const { t, formatNumber } = useI18n()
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
    <h2 id="upcoming-exams-title">{t('timetable.exams.title')}</h2>
    {exams.length === 0 ? <p>{t('timetable.exams.empty')}</p>
      : <CompactList items={exams} label={t('timetable.exams.list')} className="timetable-exam-list" renderItem={({ module, examDate, daysRemaining }) => <li key={module.id}>
          <Link to={timetableModuleNavigation.detail(module.id)}>{module.name}</Link>
          <time dateTime={examDate}>{formatExamDate(examDate)}</time>
          <span>{formatNumber(module.creditPoints)} CP</span>
          <strong>{daysRemaining === 0 ? t('modules.today') : t('modules.examInDays', { count: daysRemaining })}</strong>
        </li>} />}
  </section>
}
