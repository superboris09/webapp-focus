// @vitest-environment jsdom
import { createElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import BrainDumpPage from '../brain-dump/BrainDumpPage'
import CheckInPage from '../check-in/CheckInPage'
import DashboardPage from '../dashboard/DashboardPage'
import FlashcardsPage from '../flashcards/FlashcardsPage'
import TimerPage from '../focus/TimerPage'
import AccountPage from '../identity/AccountPage'
import ForgotPasswordPage from '../identity/ForgotPasswordPage'
import LoginPage from '../identity/LoginPage'
import ResetPasswordPage from '../identity/ResetPasswordPage'
import SignupPage from '../identity/SignupPage'
import PerformancePage from '../insights/ui/PerformancePage'
import NotesPage from '../notes/NotesPage'
import ImpressumPage from '../public/ImpressumPage'
import IntroPage from '../public/IntroPage'
import PrivacyPage from '../public/PrivacyPage'
import TermsPage from '../public/TermsPage'
import ReflectionPage from '../reflection/ReflectionPage'
import StudyPage from '../study/StudyPage'
import { ModuleProvider } from '../modules/ModuleProvider'
import { FocusTimerProvider } from '../focus/FocusTimerProvider'
import { TransitionProvider } from '../transition/TransitionLayer'
import TimetableLayout from '../timetable/TimetableLayout'
import { en } from './en'
import { resetLanguageForTests } from './language'
import { messageKeys, t } from './translate'

if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent() {
      return false
    },
  })) as typeof window.matchMedia
}

afterEach(() => {
  resetLanguageForTests('en')
})

function wrap(page: ReactElement, path: string) {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(
        ModuleProvider,
        null,
        createElement(
          FocusTimerProvider,
          null,
          createElement(TransitionProvider, null, page),
        ),
      ) as ReactNode,
    ),
  )
}

const PAGES: Array<{ path: string; page: ReactElement; en: string; de: string }> = [
  { path: '/', page: createElement(IntroPage), en: 'Study week', de: 'Studienwoche' },
  { path: '/terms', page: createElement(TermsPage), en: 'TERMS AND CONDITIONS (TERMS OF USE) — FOCUS', de: 'NUTZUNGSBEDINGUNGEN (AGB) — FOCUS' },
  { path: '/privacy', page: createElement(PrivacyPage), en: 'PRIVACY POLICY — FOCUS', de: 'DATENSCHUTZERKLÄRUNG — FOCUS' },
  { path: '/impressum', page: createElement(ImpressumPage), en: 'LEGAL NOTICE (IMPRESSUM)', de: 'Angaben gemäß § 5 DDG' },
  { path: '/login', page: createElement(LoginPage), en: 'Open the week already on your account.', de: 'Öffne die Woche, die schon in deinem Konto liegt.' },
  { path: '/forgot-password', page: createElement(ForgotPasswordPage), en: 'Reset the password for this account.', de: 'Setze das Passwort für dieses Konto zurück.' },
  { path: '/reset-password?token=abcdefghijklmnopqrstuv', page: createElement(ResetPasswordPage), en: 'Choose a new password.', de: 'Wähle ein neues Passwort.' },
  { path: '/signup', page: createElement(SignupPage), en: 'Create the account that holds your week.', de: 'Erstelle das Konto, das deine Woche hält.' },
  { path: '/dashboard', page: createElement(DashboardPage), en: 'Stay with one quiet hour.', de: 'Bleib bei einer ruhigen Stunde.' },

  { path: '/timer', page: createElement(TimerPage), en: 'Start', de: 'Start' },
  { path: '/timetable', page: createElement(TimetableLayout), en: 'Today', de: 'Heute' },
  { path: '/study', page: createElement(StudyPage), en: 'Study', de: 'Studium' },
  { path: '/flashcards', page: createElement(FlashcardsPage), en: 'Flashcards', de: 'Karteikarten' },
  { path: '/notes', page: createElement(NotesPage), en: 'All notes', de: 'Alle Notizen' },
  { path: '/brain-dump', page: createElement(BrainDumpPage), en: 'Brain dump', de: 'Brain-Dump' },
  { path: '/check-in', page: createElement(CheckInPage), en: 'Check-in', de: 'Check-in' },
  { path: '/reflection', page: createElement(ReflectionPage), en: 'Weekly reflection', de: 'Wochenrückblick' },
  { path: '/performance', page: createElement(PerformancePage), en: 'Performance', de: 'Leistung' },
  { path: '/account', page: createElement(AccountPage), en: 'Your account and settings.', de: 'Dein Konto und die Einstellungen.' },
]

const KEYS = messageKeys(en)

function expectNoMissingKeys(html: string) {
  for (const key of KEYS) {
    expect(html.includes(`>${key}<`) || html.includes(`"${key}"`) || html.includes(`>${key} `)).toBe(false)
  }
}

describe('key pages in English and German', () => {
  it.each(PAGES)('renders $path without missing keys in both languages', ({ path, page, en, de }) => {
    resetLanguageForTests('en')
    const english = wrap(page, path)
    expect(english).toContain(en)
    expectNoMissingKeys(english)

    resetLanguageForTests('de')
    const german = wrap(page, path)
    expect(german).toContain(de)
    expectNoMissingKeys(german)
  })

  it('explains an unverified OAuth email conflict on the login page', () => {
    resetLanguageForTests('en')
    const english = wrap(createElement(LoginPage), '/login?oauth=unverified')
    expect(english).toContain('An unverified account already uses that email. Sign in with your username and password.')

    resetLanguageForTests('de')
    const german = wrap(createElement(LoginPage), '/login?oauth=unverified')
    expect(german).toContain('Ein unbestätigtes Konto verwendet diese E-Mail bereits. Melde dich mit Benutzername und Passwort an.')
  })

  it('offers Continue as Guest on the home, login, and sign-up pages', () => {
    resetLanguageForTests('en')
    expect(wrap(createElement(IntroPage), '/')).toContain('Continue as Guest')
    expect(wrap(createElement(LoginPage), '/login')).toContain('Continue as Guest')
    expect(wrap(createElement(SignupPage), '/signup')).toContain('Continue as Guest')

    resetLanguageForTests('de')
    expect(wrap(createElement(IntroPage), '/')).toContain('Als Gast fortfahren')
    expect(wrap(createElement(LoginPage), '/login')).toContain('Als Gast fortfahren')
    expect(wrap(createElement(SignupPage), '/signup')).toContain('Als Gast fortfahren')
  })

  it('lists Study and Flashcards on the dashboard in both languages', () => {
    resetLanguageForTests('en')
    const english = wrap(createElement(DashboardPage), '/dashboard')
    expect(english).toContain('Study')
    expect(english).toContain('Flashcards')
    expect(english).toContain('Notes')

    resetLanguageForTests('de')
    const german = wrap(createElement(DashboardPage), '/dashboard')
    expect(german).toContain('Studium')
    expect(german).toContain('Karteikarten')
    expect(german).toContain('Notizen')
  })

  it('keeps document titles aligned with the active language', () => {
    resetLanguageForTests('en')
    expect(t('nav.titles.study')).toBe('Study · Focus')
    expect(t('nav.titles.performance')).toBe('Performance · Focus')
    resetLanguageForTests('de')
    expect(t('nav.titles.study')).toBe('Studium · Focus')
    expect(t('nav.titles.performance')).toBe('Leistung · Focus')
  })
})
