import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import DemoLayout from '../components/demo/DemoLayout'
import ModulesPage from '../pages/demo/ModulesPage'
import ModuleDetailPage from '../pages/demo/ModuleDetailPage'
import ModuleEditorPage from '../pages/demo/ModuleEditorPage'
import DashboardPage from '../dashboard/DashboardPage'
import TimerPage from '../focus/TimerPage'
import LoginPage from '../identity/LoginPage'
import SignupPage from '../identity/SignupPage'
import ContactPage from '../public/ContactPage'
import IntroPage from '../public/IntroPage'
import TermsPage from '../public/TermsPage'
import { documentTitle } from './documentTitle'
import NotFoundPage from './NotFoundPage'
import { useScrollRestoration } from './useScrollRestoration'

export default function App() {
  const { pathname } = useLocation()
  useScrollRestoration()

  useEffect(() => {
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
    <Routes>
      <Route path="/" element={<IntroPage />} />
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="/timer" element={<TimerPage />} />
      <Route path="/focus" element={<TimerPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/contact" element={<ContactPage />} />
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
  )
}
