import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { contains, intersectIntervals, mergeIntervals, overlaps, subtractIntervals, toMinutes, toTime, totalMinutes } from './intervals'
import { resetLanguageForTests } from '../../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Halboffene Zeitintervalle', () => {
  it('vereinigt Überschneidungen und direkte Nachbarn ohne Eingabemutation', () => {
    const input = [{ start: 20, end: 40 }, { start: 0, end: 10 }, { start: 10, end: 25 }]
    expect(mergeIntervals(input)).toEqual([{ start: 0, end: 40 }])
    expect(input[0]).toEqual({ start: 20, end: 40 })
    expect(overlaps({ start: 0, end: 10 }, { start: 10, end: 20 })).toBe(false)
    expect(totalMinutes(input)).toBe(40)
  })
  it('zieht mehrere überlappende Sperren ab und bildet Schnittmengen', () => {
    const available = [{ start: 0, end: 100 }]
    expect(subtractIntervals(available, [{ start: 20, end: 30 }, { start: 25, end: 60 }, { start: 90, end: 120 }]))
      .toEqual([{ start: 0, end: 20 }, { start: 60, end: 90 }])
    expect(intersectIntervals(available, [{ start: -10, end: 10 }, { start: 90, end: 120 }])).toEqual([{ start: 0, end: 10 }, { start: 90, end: 100 }])
    expect(subtractIntervals(available, [{ start: -1, end: 101 }])).toEqual([])
    expect(subtractIntervals([], available)).toEqual([])
    expect(contains([{ start: 0, end: 10 }, { start: 10, end: 20 }], { start: 5, end: 15 })).toBe(true)
  })
  it('weist leere, rückwärts laufende und nicht endliche Intervalle zurück', () => {
    for (const interval of [{ start: 0, end: 0 }, { start: 2, end: 1 }, { start: NaN, end: 2 }, { start: 0, end: Infinity }]) expect(() => mergeIntervals([interval])).toThrow()
  })
  it('konvertiert gültige Uhrzeiten und schützt die Tagesgrenzen', () => {
    expect(toMinutes('23:59')).toBe(1439)
    expect(toTime(0)).toBe('00:00')
    expect(toTime(1439)).toBe('23:59')
    for (const value of ['24:00', '12:60', '9:00', '']) expect(() => toMinutes(value)).toThrow()
    for (const value of [-1, 1440, 0.5, NaN]) expect(() => toTime(value)).toThrow()
  })
})
