import { useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import TimerPage from '../focus/TimerPage'
import LoginPage from '../identity/LoginPage'
import SignupPage from '../identity/SignupPage'
import ContactPage from '../public/ContactPage'
import IntroPage from '../public/IntroPage'
import TermsPage from '../public/TermsPage'
import NotFoundPage from './NotFoundPage'
import { useScrollRestoration } from './useScrollRestoration'

const TITLES: Record<string, string> = {
  '/': 'Focus',
  '/timer': 'Timer · Focus',
  '/focus': 'Timer · Focus',
  '/signup': 'Sign up · Focus',
  '/login': 'Log in · Focus',
  '/terms': 'Terms · Focus',
  '/contact': 'Contact · Focus',
}

export default function App() {
  const { pathname } = useLocation()
  useScrollRestoration()

  useEffect(() => {
    document.title = TITLES[pathname] ?? 'Page not found · Focus'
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
      <Route path="/timer" element={<TimerPage />} />
      <Route path="/focus" element={<TimerPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/contact" element={<ContactPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
