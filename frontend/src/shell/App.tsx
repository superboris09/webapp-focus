import { Component, lazy, Suspense, useEffect, useLayoutEffect, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'

import { useI18n } from '../i18n'
import { FocusTimerProvider } from '../focus/FocusTimerProvider'
import { ModuleProvider } from '../modules/ModuleProvider'
import { timetableModuleNavigation } from '../modules/moduleNavigation'
import { TransitionProvider } from '../transition/TransitionLayer'
import { usePrefersReducedMotion } from '../public/usePrefersReducedMotion'
import { useSkin } from '../public/useSkin'
import { useTheme } from '../public/useTheme'

import BrainDumpCorner from '../brain-dump/BrainDumpCorner'
import BrainDumpPage from '../brain-dump/BrainDumpPage'
import QuickCapture from '../brain-dump/QuickCapture'
import CheckInPage from '../check-in/CheckInPage'
import DemoLayout from '../components/demo/DemoLayout'
import DashboardPage from '../dashboard/DashboardPage'
import TimerPage from '../focus/TimerPage'
import ForgotPasswordPage from '../identity/ForgotPasswordPage'
import GuestNotice from '../identity/GuestNotice'
import LoginPage from '../identity/LoginPage'
import ResetPasswordPage from '../identity/ResetPasswordPage'
import SignupPage from '../identity/SignupPage'
import UsernamePage from '../identity/UsernamePage'
import PerformancePage from '../insights/ui/PerformancePage'
import NotesPage from '../notes/NotesPage'
import SharePage from '../notes/SharePage'
import ModuleDetailPage from '../pages/demo/ModuleDetailPage'
import ModuleEditorPage from '../pages/demo/ModuleEditorPage'
import ModulesPage from '../pages/demo/ModulesPage'
import ContactPage from '../public/ContactPage'
import ImpressumPage from '../public/ImpressumPage'
import PrivacyPage from '../public/PrivacyPage'
import TermsPage from '../public/TermsPage'
import ReflectionPage from '../reflection/ReflectionPage'
import StudyPage from '../study/StudyPage'
import PlanningSettingsPage from '../timetable/planning/PlanningSettingsPage'
import TimetableWorkspace from '../timetable/planning/TimetableWorkspace'
import ProgressPage from '../timetable/ProgressPage'
import TimetableLayout from '../timetable/TimetableLayout'
import TimetablePage from '../timetable/TimetablePage'
import TodayPage from '../timetable/TodayPage'

import { documentTitle } from './documentTitle'
import NotFoundPage from './NotFoundPage'
import ThemeSwitcher from './ThemeSwitcher'
import { useScrollRestoration } from './useScrollRestoration'

// Load the presentation page and heavy visualizers dynamically so they stay out of the static learning entry.
const IntroPage = lazy(() => import('../public/IntroPage'))
const FlashcardsPage = lazy(() => import('../flashcards/FlashcardsPage'))
const ScrollFireBeam = lazy(() => import('../public/ScrollFireBeam'))

class FireBeamBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.error(error)
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

export default function App() {
  const { pathname } = useLocation()
  const { language, t } = useI18n()
  const { theme } = useTheme()
  const { skin } = useSkin()
  const reduced = usePrefersReducedMotion()
  useScrollRestoration()

  useLayoutEffect(() => {
    document.title = documentTitle(pathname)
  }, [pathname, language])

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reduced)
  }, [reduced])

  return (
    <ModuleProvider>
      <FocusTimerProvider>
        <TransitionProvider>
          <FireBeamBoundary>
            <Suspense fallback={null}>
              {skin === 'dragon' ? (
                <ScrollFireBeam night={theme === 'dark'} still={reduced} routeKey={pathname} />
              ) : null}
            </Suspense>
          </FireBeamBoundary>

          <div id="app-content">
            <GuestNotice />
            <Routes>
              <Route
                path="/"
                element={(
                  <Suspense fallback={<main className="route-loading" role="status">{t('nav.loadingHome')}</main>}>
                    <IntroPage />
                  </Suspense>
                )}
              />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/brain-dump" element={<BrainDumpPage />} />
              <Route path="/check-in" element={<CheckInPage />} />
              <Route path="/check-in/insights" element={<CheckInPage view="insights" />} />
              <Route path="/reflection" element={<ReflectionPage />} />
              <Route path="/performance" element={<PerformancePage />} />
              <Route path="/notes" element={<NotesPage />}>
                <Route path="d/:documentId" element={null} />
              </Route>
              <Route path="/share/n/:token" element={<SharePage />} />
              <Route path="/study" element={<StudyPage />} />
              <Route
                path="/flashcards"
                element={(
                  <Suspense fallback={<main className="route-loading" role="status">{t('nav.loadingFlashcards')}</main>}>
                    <FlashcardsPage />
                  </Suspense>
                )}
              />
              <Route path="/timer" element={<TimerPage />} />
              <Route path="/focus" element={<TimerPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/signup/username" element={<UsernamePage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/impressum" element={<ImpressumPage />} />
              <Route path="/contact" element={<ContactPage />} />

              <Route path="/timetable" element={<TimetableLayout />}>
                <Route index element={<TodayPage />} />
                <Route path="calendar" element={<TimetableWorkspace />} />
                <Route path="progress" element={<ProgressPage />} />
                <Route path="modules" element={<TimetablePage />} />
                <Route path="settings" element={<PlanningSettingsPage />} />
                <Route path="modules/new" element={<ModuleEditorPage navigation={timetableModuleNavigation} />} />
                <Route path="modules/:moduleId" element={<ModuleDetailPage navigation={timetableModuleNavigation} />} />
                <Route path="modules/:moduleId/edit" element={<ModuleEditorPage navigation={timetableModuleNavigation} />} />
                <Route path="*" element={<Navigate to="/timetable" replace />} />
              </Route>

              <Route path="/demo" element={<DemoLayout />}>
                <Route index element={<Navigate to="modules" replace />} />
                <Route path="modules" element={<ModulesPage />} />
                <Route path="modules/new" element={<ModuleEditorPage />} />
                <Route path="modules/:moduleId" element={<ModuleDetailPage />} />
                <Route path="modules/:moduleId/edit" element={<ModuleEditorPage />} />
                <Route path="*" element={<Navigate to="/demo/modules" replace />} />
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </div>

          <QuickCapture />
          <BrainDumpCorner />
          <ThemeSwitcher />
        </TransitionProvider>
      </FocusTimerProvider>
    </ModuleProvider>
  )
}
