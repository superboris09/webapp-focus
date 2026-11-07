const TITLES: Record<string, string> = {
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
  return TITLES[pathname] ?? 'Page not found · Focus'
}
