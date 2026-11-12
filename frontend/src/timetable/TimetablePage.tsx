import ModulesPage from '../pages/demo/ModulesPage'
import { timetableModuleNavigation } from '../modules/moduleNavigation'
import UpcomingExams from './UpcomingExams'
import LearningWorkspace from './planning/TimetableWorkspace'

export default function TimetablePage() {
  return <>
    <LearningWorkspace />
    <UpcomingExams />
    <ModulesPage navigation={timetableModuleNavigation} />
  </>
}
