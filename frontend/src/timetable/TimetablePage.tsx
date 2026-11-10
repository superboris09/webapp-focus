import ModulesPage from '../pages/demo/ModulesPage'
import { timetableModuleNavigation } from '../modules/moduleNavigation'
import UpcomingExams from './UpcomingExams'
import LearningCalendar from './learning-blocks/WeekCalendar'

export default function TimetablePage() {
  return <>
    <LearningCalendar />
    <UpcomingExams />
    <ModulesPage navigation={timetableModuleNavigation} />
  </>
}
