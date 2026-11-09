import { useEffect, useLayoutEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import DemoLayout from './components/demo/DemoLayout'
import ModulesPage from './pages/demo/ModulesPage'
import ModuleDetailPage from './pages/demo/ModuleDetailPage'
import ModuleEditorPage from './pages/demo/ModuleEditorPage'
import ContactPage from './pages/ContactPage'
import IntroPage from './pages/IntroPage'
import LoginPage from './pages/LoginPage'
import SignupPage from './pages/SignupPage'
import TermsPage from './pages/TermsPage'

function ScrollToTop() {
  const { pathname } = useLocation()
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export default function App() {
  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
  }, [])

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
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<IntroPage />} />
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
      </Routes>
    </>
  )
}
