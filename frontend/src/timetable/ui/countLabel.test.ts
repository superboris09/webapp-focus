import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { countLabel } from './countLabel'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Deutsche Mengenangaben', () => {
  it.each([[0, '0 Lernblöcke'], [1, '1 Lernblock'], [2, '2 Lernblöcke']] as const)('Lernblöcke: %s', (count, expected) => {
    expect(countLabel(count, 'Lernblock', 'Lernblöcke')).toBe(expected)
  })
  it.each([[0, '0 feste Termine'], [1, '1 fester Termin'], [2, '2 feste Termine']] as const)('feste Termine: %s', (count, expected) => {
    expect(countLabel(count, 'fester Termin', 'feste Termine')).toBe(expected)
  })
})
