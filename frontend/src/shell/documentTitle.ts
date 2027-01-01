import { t } from '../i18n/translate'

export function documentTitle(pathname: string) {
  if (pathname === '/timetable' || pathname.startsWith('/timetable/')) return t('nav.titles.timetable')
  if (pathname === '/demo' || pathname.startsWith('/demo/')) return t('nav.titles.demo')
  if (pathname === '/check-in/insights') return t('nav.titles.checkInInsights')
  if (pathname === '/notes' || pathname.startsWith('/notes/')) return t('nav.titles.notes')
  if (pathname.startsWith('/share/n/')) return t('nav.titles.sharedNote')
  const titles: Record<string, string> = {
    '/flashcards': t('nav.titles.flashcards'),
    '/study': t('nav.titles.study'),
    '/': t('nav.titles.home'),
    '/dashboard': t('nav.titles.dashboard'),
    '/timer': t('nav.titles.timer'),
    '/focus': t('nav.titles.timer'),
    '/notes': t('nav.titles.notes'),
    '/brain-dump': t('nav.titles.brainDump'),
    '/check-in': t('nav.titles.checkIn'),
    '/reflection': t('nav.titles.reflection'),
    '/signup': t('nav.titles.signUp'),
    '/signup/username': t('nav.titles.username'),
    '/login': t('nav.titles.logIn'),
    '/forgot-password': t('nav.titles.forgotPassword'),
    '/reset-password': t('nav.titles.resetPassword'),
    '/terms': t('nav.titles.terms'),
    '/privacy': t('nav.titles.privacy'),
    '/impressum': t('nav.titles.impressum'),
    '/contact': t('nav.titles.contact'),
    '/account': t('nav.titles.account'),
    '/performance': t('nav.titles.performance'),
  }
  return titles[pathname] ?? t('nav.titles.notFound')
}

export function notesViewerTitle(name: string) {
  const trimmed = name.trim()
  return trimmed ? `${trimmed} · ${t('nav.titles.notesViewer')}` : t('nav.titles.notesViewer')
}
