import { useEffect, useLayoutEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import BrainDumpPage from '../brain-dump/BrainDumpPage'
import CheckInPage from '../check-in/CheckInPage'
import ReflectionPage from '../reflection/ReflectionPage'
import QuickCapture from '../brain-dump/QuickCapture'
import DashboardPage from '../dashboard/DashboardPage'
import PerformancePage from '../insights/ui/PerformancePage'
import TimerPage from '../focus/TimerPage'
import LoginPage from '../identity/LoginPage'
import SignupPage from '../identity/SignupPage'
import NotesPage from '../notes/NotesPage'
import SharePage from '../notes/SharePage'
import ContactPage from '../public/ContactPage'
import IntroPage from '../public/IntroPage'
import TermsPage from '../public/TermsPage'
import { FocusTimerProvider } from '../focus/FocusTimerProvider'
import { TransitionProvider } from '../transition/TransitionLayer'
import { documentTitle } from './documentTitle'
import NotFoundPage from './NotFoundPage'
import { useScrollRestoration } from './useScrollRestoration'

export default function App() {
  const { pathname } = useLocation()
  useScrollRestoration()

  useLayoutEffect(() => {
    document.title = documentTitle(pathname)
  }, [pathname])

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const apply = () => {
      document.documentElement.classList.toggle('reduce-motion', media.matches)
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [])

  return (
    <FocusTimerProvider>
      <TransitionProvider>
        <div id="app-content">
        <Routes>
          <Route path="/" element={<IntroPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/brain-dump" element={<BrainDumpPage />} />
          <Route path="/check-in" element={<CheckInPage />} />
          <Route path="/reflection" element={<ReflectionPage />} />
          <Route path="/check-in/insights" element={<CheckInPage view="insights" />} />
          <Route path="/performance" element={<PerformancePage />} />
          <Route path="/timer" element={<TimerPage />} />
          <Route path="/focus" element={<TimerPage />} />
          <Route path="/notes" element={<NotesPage />}>
            <Route path="d/:documentId" element={null} />
          </Route>
          <Route path="/share/n/:token" element={<SharePage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        </div>
        <QuickCapture />
      </TransitionProvider>
    </FocusTimerProvider>
  )
}
