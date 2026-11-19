const TITLES: Record<string, string> = {
  '/': 'Focus',
  '/dashboard': 'Dashboard · Focus',
  '/timer': 'Timer · Focus',
  '/focus': 'Timer · Focus',
  '/notes': 'Notes · Focus',
  '/brain-dump': 'Brain dump · Focus',
  '/check-in': 'Check-in · Focus',
  '/reflection': 'Weekly reflection · Focus',
  '/signup': 'Sign up · Focus',
  '/login': 'Log in · Focus',
  '/terms': 'Terms · Focus',
  '/contact': 'Contact · Focus',
  '/performance': 'Performance (sample) · Focus',
}

export function documentTitle(pathname: string) {
  if (pathname === '/check-in/insights') return 'Check-in insights · Focus'
  if (pathname === '/notes' || pathname.startsWith('/notes/')) return 'Notes · Focus'
  if (pathname.startsWith('/share/n/')) return 'Shared note · Focus'
  return TITLES[pathname] ?? 'Page not found · Focus'
}

export function notesViewerTitle(name: string) {
  const trimmed = name.trim()
  return trimmed ? `${trimmed} · Notes · Focus` : 'Notes · Focus'
}
