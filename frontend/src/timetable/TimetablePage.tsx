import ModulesPage from '../pages/demo/ModulesPage'
import { timetableModuleNavigation } from '../modules/moduleNavigation'
import UpcomingExams from './UpcomingExams'

export default function TimetablePage() {
  return <>

    <UpcomingExams />
    <ModulesPage navigation={timetableModuleNavigation} />
  </>
}
