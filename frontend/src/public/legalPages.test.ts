// @vitest-environment jsdom
import { createElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import DemoLayout from '../components/demo/DemoLayout'
import FlashcardsPage from '../flashcards/FlashcardsPage'
import SignupPage from '../identity/SignupPage'
import { flattenMessages } from '../i18n/translate'
import { impressum as deImpressum } from '../i18n/de/impressum'
import { privacy as dePrivacy } from '../i18n/de/privacy'
import { impressum as enImpressum, impressumBindingNote } from '../i18n/en/impressum'
import { privacy as enPrivacy } from '../i18n/en/privacy'
import { resetLanguageForTests } from '../i18n/language'
import { ModuleProvider } from '../modules/ModuleProvider'
import { FocusTimerProvider } from '../focus/FocusTimerProvider'
import StudyPage from '../study/StudyPage'
import TimetableLayout from '../timetable/TimetableLayout'
import { TransitionProvider } from '../transition/TransitionLayer'
import ImpressumPage from './ImpressumPage'
import PrivacyPage from './PrivacyPage'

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

describe('impressum and privacy copy', () => {
  it('keeps Legal placeholders verbatim', () => {
    const impressumEn = Object.values(flattenMessages(enImpressum)).join('\n') + '\n' + impressumBindingNote
    const impressumDe = Object.values(flattenMessages(deImpressum)).join('\n')
    const privacyEn = Object.values(flattenMessages(enPrivacy)).join('\n')
    const privacyDe = Object.values(flattenMessages(dePrivacy)).join('\n')

    for (const placeholder of [
      "[BATU'S FULL LEGAL NAME]",
      '[STREET AND HOUSE NUMBER, OR C/O ADDRESS OF AN IMPRESSUM SERVICE]',
      '[POSTAL CODE, e.g. 61440]',
      '[CONTACT EMAIL]',
      '[PHONE NUMBER]',
      '[APP DOMAIN]/contact',
      '[VAT ID]',
      '[REGISTER COURT]',
      '[HRB NUMBER]',
      '[FULL NAME]',
      '[DSA CONTACT EMAIL]',
    ]) {
      expect(impressumEn, placeholder).toContain(placeholder)
    }

    for (const placeholder of [
      '[VOLLSTÄNDIGER NAME VON BATU]',
      '[STRASSE UND HAUSNUMMER ODER C/O-ANSCHRIFT EINES IMPRESSUMSSERVICE]',
      '[PLZ, z. B. 61440]',
      '[KONTAKT-E-MAIL]',
      '[TELEFONNUMMER]',
      '[APP-DOMAIN]/contact',
      '[UST-IDNR.]',
      '[REGISTERGERICHT]',
      '[HRB-NUMMER]',
      '[VOLLSTÄNDIGER NAME]',
      '[DSA-KONTAKT-E-MAIL]',
    ]) {
      expect(impressumDe, placeholder).toContain(placeholder)
    }

    for (const placeholder of [
      '[EFFECTIVE DATE]',
      '[APP DOMAIN]',
      '[BATU FULL LEGAL NAME]',
      '[STREET ADDRESS OR C/O SUMMONABLE ADDRESS]',
      '[POSTAL CODE, e.g. 61440]',
      '[PRIVACY CONTACT EMAIL]',
      '[HOSTING PROVIDER NAME & LOCATION]',
      '[SERVER LOG RETENTION PERIOD, e.g. 7 or 14 days, as configured by you or your host]',
      '[APP DOMAIN]/privacy',
    ]) {
      expect(privacyEn, placeholder).toContain(placeholder)
    }

    for (const placeholder of [
      '[DATUM DES INKRAFTTRETENS]',
      '[APP-DOMAIN]',
      '[VOLLSTÄNDIGER NAME VON BATU]',
      '[STRASSE UND HAUSNUMMER ODER C/O-ANSCHRIFT]',
      '[PLZ, z. B. 61440]',
      '[DATENSCHUTZ-KONTAKT-E-MAIL]',
      '[NAME UND STANDORT DES HOSTING-ANBIETERS]',
      '[SPEICHERDAUER DER SERVER-LOGS, z. B. 7 oder 14 Tage, je nach Einstellung bei dir oder deinem Hoster]',
      '[APP-DOMAIN]/privacy',
    ]) {
      expect(privacyDe, placeholder).toContain(placeholder)
    }
  })
})

describe('ImpressumPage and PrivacyPage', () => {
  it('renders the English and German legal notice with placeholders', () => {
    resetLanguageForTests('en')
    const english = wrap(createElement(ImpressumPage), '/impressum')
    expect(english).toContain('LEGAL NOTICE (IMPRESSUM)')
    expect(english).toContain('Focus GbR')
    expect(english).toContain('[BATU&#x27;S FULL LEGAL NAME]')
    expect(english).toContain('[CONTACT EMAIL]')
    expect(english).toContain(impressumBindingNote)
    expect(english).toContain('href="/privacy"')
    expect(english).toContain('href="/impressum"')

    resetLanguageForTests('de')
    const german = wrap(createElement(ImpressumPage), '/impressum')
    expect(german).toContain('IMPRESSUM')
    expect(german).toContain('Angaben gemäß § 5 DDG')
    expect(german).toContain('[VOLLSTÄNDIGER NAME VON BATU]')
    expect(german).toContain('[KONTAKT-E-MAIL]')
    expect(german).not.toContain(impressumBindingNote)
  })

  it('renders privacy sections and the Meta data-deletion anchor', () => {
    resetLanguageForTests('en')
    const english = wrap(createElement(PrivacyPage), '/privacy')
    expect(english).toContain('PRIVACY POLICY — FOCUS')
    expect(english).toContain('Last updated: [EFFECTIVE DATE]')
    expect(english).toContain('id="data-deletion"')
    expect(english).toContain('href="#data-deletion"')
    expect(english).toContain('16. Data deletion for Facebook Login (Meta)')
    expect(english).toContain('[PRIVACY CONTACT EMAIL]')
    expect(english.match(/<section /g)?.length).toBe(21)

    resetLanguageForTests('de')
    const german = wrap(createElement(PrivacyPage), '/privacy')
    expect(german).toContain('DATENSCHUTZERKLÄRUNG — FOCUS')
    expect(german).toContain('Stand: [DATUM DES INKRAFTTRETENS]')
    expect(german).toContain('id="data-deletion"')
    expect(german).toContain('16. Datenlöschung für die Facebook-Anmeldung (Meta)')
    expect(german).toContain('[DATENSCHUTZ-KONTAKT-E-MAIL]')
  })
})

describe('legal links and signup notice', () => {
  it('shows the Terms and Privacy notice on signup in both languages', () => {
    resetLanguageForTests('en')
    const english = wrap(createElement(SignupPage), '/signup')
    expect(english).toContain('By creating an account, you agree to our ')
    expect(english).toContain('href="/terms"')
    expect(english).toContain('Terms and Conditions')
    expect(english).toContain('href="/privacy"')
    expect(english).toContain('Privacy Policy')

    resetLanguageForTests('de')
    const german = wrap(createElement(SignupPage), '/signup')
    expect(german).toContain('Mit der Registrierung stimmst du unseren ')
    expect(german).toContain('Nutzungsbedingungen (AGB)')
    expect(german).toContain('Datenschutzerklärung')
  })

  it('exposes legal links on timetable, study, flashcards, and demo', () => {
    for (const [page, path] of [
      [createElement(TimetableLayout), '/timetable'],
      [createElement(StudyPage), '/study'],
      [createElement(FlashcardsPage), '/flashcards'],
      [createElement(DemoLayout), '/demo/modules'],
    ] as const) {
      resetLanguageForTests('en')
      const html = wrap(page, path)
      expect(html, path).toContain('href="/terms"')
      expect(html, path).toContain('href="/privacy"')
      expect(html, path).toContain('href="/impressum"')
    }
  })
})
