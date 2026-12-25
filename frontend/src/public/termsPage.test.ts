// @vitest-environment jsdom
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { flattenMessages } from '../i18n/translate'
import { terms as deTerms } from '../i18n/de/terms'
import { terms as enTerms, termsLanguageClause } from '../i18n/en/terms'
import { resetLanguageForTests } from '../i18n/language'
import TermsPage from './TermsPage'

afterEach(() => {
  resetLanguageForTests('en')
})

function renderTerms() {
  return renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: ['/terms'] }, createElement(TermsPage)),
  )
}

const PLACEHOLDERS = [
  '[EFFECTIVE DATE, e.g., January 1, 2027]',
  '[APP DOMAIN, e.g., https://focus.example.com]',
  '[BATU FULL LEGAL NAME]',
  '[STREET ADDRESS OR C/O SUMMONABLE ADDRESS]',
  '[POSTAL CODE, e.g., 61440]',
  '[CONTACT EMAIL]',
  '[ABUSE / DSA EMAIL, e.g., legal@focus.example.com]',
  '[ABUSE / DSA EMAIL]',
  '[APP DOMAIN]/privacy',
  '[APP DOMAIN]/terms',
]

const GERMAN_PLACEHOLDERS = [
  '[DATUM DES INKRAFTTRETENS, z. B. 01.01.2027]',
  '[APP-DOMAIN, z. B. https://focus.example.com]',
  '[VOLLSTÄNDIGER NAME VON BATU]',
  '[LADUNGSFÄHIGE ANSCHRIFT / C/O-ADRESSE]',
  '[PLZ, z. B. 61440]',
  '[KONTAKT-E-MAIL]',
  '[MELDE-/DSA-E-MAIL, z. B. legal@focus.example.com]',
  '[MELDE-/DSA-E-MAIL]',
  '[APP-DOMAIN]/privacy',
]

describe('terms copy', () => {
  it('keeps every English and German placeholder verbatim', () => {
    const english = Object.values(flattenMessages(enTerms)).join('\n') + '\n' + termsLanguageClause
    const german = Object.values(flattenMessages(deTerms)).join('\n')
    for (const placeholder of PLACEHOLDERS) {
      expect(english, placeholder).toContain(placeholder)
    }
    for (const placeholder of GERMAN_PLACEHOLDERS) {
      expect(german, placeholder).toContain(placeholder)
    }
  })
})

describe('TermsPage', () => {
  it('renders the English title, Focus GbR operator block, and all 15 sections', () => {
    resetLanguageForTests('en')
    const html = renderTerms()
    expect(html).toContain('<article>')
    expect(html).toContain('TERMS AND CONDITIONS (TERMS OF USE) — FOCUS')
    expect(html).toContain('Last updated: [EFFECTIVE DATE, e.g., January 1, 2027]')
    expect(html).toContain('Focus GbR (partnership under German civil law, Gesellschaft bürgerlichen Rechts)')
    expect(html).toContain('Partners: Boris Dasgupta and [BATU FULL LEGAL NAME]')
    expect(html).toContain('1. Scope and Operator')
    expect(html).toContain('6. Acceptable Use')
    expect(html).toContain('10. Liability (German Law Standard — BGB §§ 305–310)')
    expect(html).toContain('15. Governing Law, International Users, and Severability')
    expect(html).toContain(termsLanguageClause)
    expect(html).toContain('(a) upload, store, or share illegal content')
    expect(html).toContain('(d) an express guarantee assumed by us or fraudulent concealment of a defect.')
    expect(html).toContain('<ol class="terms-lettered">')
    expect(html.match(/<section /g)?.length).toBe(15)
    expect(html).toContain('href="/privacy"')
    expect(html).toContain('href="/impressum"')
  })

  it('renders the German title, Focus GbR operator block, and all 15 sections', () => {
    resetLanguageForTests('de')
    const html = renderTerms()
    expect(html).toContain('NUTZUNGSBEDINGUNGEN (AGB) — FOCUS')
    expect(html).toContain('Stand: [DATUM DES INKRAFTTRETENS, z. B. 01.01.2027]')
    expect(html).toContain('Focus GbR (Gesellschaft bürgerlichen Rechts)')
    expect(html).toContain('Gesellschafter: Boris Dasgupta und [VOLLSTÄNDIGER NAME VON BATU]')
    expect(html).toContain('1. Geltungsbereich und Betreiber')
    expect(html).toContain('6. Zulässige Nutzung')
    expect(html).toContain('10. Haftung (§§ 305–310 BGB)')
    expect(html).toContain('15. Anwendbares Recht, internationale Nutzende und Salvatorische Klausel')
    expect(html).toContain('(a) das Hochladen, Speichern oder Teilen rechtswidriger Inhalte')
    expect(html).not.toContain('15.5 Language:')
    expect(html.match(/<section /g)?.length).toBe(15)
    expect(html).toContain('>Datenschutz<')
    expect(html).toContain('>Impressum<')
  })
})
