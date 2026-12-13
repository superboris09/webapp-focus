const TITLES: Record<string, string> = {
  '/flashcards': 'Karteikarten · Focus',
  '/study': 'Studium · Focus',
  '/': 'Focus',
  '/dashboard': 'Dashboard · Focus',
  '/timer': 'Timer · Focus',
  '/focus': 'Timer · Focus',
  '/signup': 'Sign up · Focus',
  '/login': 'Log in · Focus',
  '/terms': 'Terms · Focus',
  '/contact': 'Contact · Focus',
}

export function documentTitle(pathname: string) {
  if (pathname === '/timetable' || pathname.startsWith('/timetable/')) return 'Timetable · Focus'
  if (pathname === '/demo' || pathname.startsWith('/demo/')) return 'Module · Focus Demo'
  return TITLES[pathname] ?? 'Page not found · Focus'
}
