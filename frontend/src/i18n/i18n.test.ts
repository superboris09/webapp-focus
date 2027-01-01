// @vitest-environment jsdom
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import SiteHeader from '../shell/SiteHeader'
import { de } from './de'
import { en } from './en'
import { flattenMessages, messageKeys, t } from './translate'
import { DEFAULT_LANGUAGE, LANGUAGE_KEY } from './types'
import { getLanguage, hydrateLanguage, resetLanguageForTests, setLanguage } from './language'
import { formatIsoDate, formatNumber } from './format'

describe('translation dictionaries', () => {
  it('keeps identical keys in English and German and rejects empty values', () => {
    const english = flattenMessages(en)
    const german = flattenMessages(de)
    expect(messageKeys(en)).toEqual(messageKeys(de))
    for (const [key, value] of Object.entries(english)) {
      expect(value.length, key).toBeGreaterThan(0)
      expect(german[key]?.length, key).toBeGreaterThan(0)
    }
  })
})

describe('language defaults and persistence', () => {
  beforeEach(() => {
    localStorage.clear()
    resetLanguageForTests('en')
    document.documentElement.lang = 'en'
  })

  afterEach(() => {
    localStorage.clear()
    resetLanguageForTests('en')
  })

  it('defaults new visitors to English', () => {
    expect(DEFAULT_LANGUAGE).toBe('en')
    expect(hydrateLanguage()).toBe('en')
    expect(getLanguage()).toBe('en')
    expect(document.documentElement.lang).toBe('en')
  })

  it('toggles to German, updates copy and html lang, and persists', () => {
    setLanguage('de')
    expect(getLanguage()).toBe('de')
    expect(document.documentElement.lang).toBe('de')
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe('de')
    expect(t('nav.study')).toBe('Studium')
    expect(t('nav.flashcards')).toBe('Karteikarten')

    resetLanguageForTests('en')
    expect(hydrateLanguage()).toBe('de')
    expect(document.documentElement.lang).toBe('de')
  })

  it('keeps language off the header and switches visible nav labels', () => {
    const english = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(SiteHeader)))
    expect(english).toContain('Dashboard')
    expect(english).toContain('Settings')
    expect(english).toContain('Account')
    expect(english).not.toContain('>Study<')
    expect(english).not.toContain('>Flashcards<')
    expect(english).not.toContain('>EN<')
    expect(english).not.toContain('>DE<')

    setLanguage('de')
    const german = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(SiteHeader)))
    expect(german).toContain('Dashboard')
    expect(german).toContain('Einstellungen')
    expect(german).toContain('Konto')
    expect(german).not.toContain('>Studium<')
    expect(german).not.toContain('>Karteikarten<')
    expect(german).not.toContain('>Stundenplan<')
  })

  it('formats numbers and ISO dates for the active locale', () => {
    expect(formatNumber(1234.5, { maximumFractionDigits: 1 }, 'en')).toBe('1,234.5')
    expect(formatNumber(1234.5, { maximumFractionDigits: 1 }, 'de')).toBe('1.234,5')
    expect(formatIsoDate('2026-03-09', 'de')).toBe('09.03.2026')
    expect(formatIsoDate('2026-03-09', 'en')).toMatch(/2026/)
  })

  it('pluralizes interpolated counts', () => {
    resetLanguageForTests('en')
    expect(t('common.minutes', { count: 1 })).toBe('1 minute')
    expect(t('common.minutes', { count: 2 })).toBe('2 minutes')
    resetLanguageForTests('de')
    expect(t('common.minutes', { count: 1 })).toBe('1 Minute')
    expect(t('common.minutes', { count: 2 })).toBe('2 Minuten')
  })
})
