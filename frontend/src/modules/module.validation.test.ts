import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { ModuleValidationError, normalizeModuleInput, parseStoredModule } from './module.validation.ts'
import type { ModuleInput } from './module.types.ts'

beforeEach(() => { (globalThis as { __focusLanguage?: 'de' | 'en' }).__focusLanguage = 'de' })
afterEach(() => { (globalThis as { __focusLanguage?: 'de' | 'en' }).__focusLanguage = 'en' })

const valid: ModuleInput = { name: 'Mathematik', examDate: null, creditPoints: 5, examAttempt: 1, difficulty: 'medium' }

describe('Modulvalidierung', () => {
  it('normalisiert Namen und optionale Termine und entfernt fremde Felder', () => {
    assert.deepEqual(normalizeModuleInput({ ...valid, name: ' Mathematik ', examDate: ' ', password: 'nicht speichern' }), valid)
  })

  it('akzeptiert Grenzwerte, alle Schwierigkeiten, vergangene Termine und Schaltjahre', () => {
    for (const creditPoints of [0.1, 5.1, 60]) {
      for (const difficulty of ['easy', 'medium', 'hard']) {
        assert.doesNotThrow(() => normalizeModuleInput({ ...valid, creditPoints, difficulty, name: 'a'.repeat(120), examAttempt: 10, examDate: '2024-02-29' }))
      }
    }
    assert.equal(normalizeModuleInput({ ...valid, examDate: ' 2026-11-09 ' }).examDate, '2026-11-09')
  })

  const invalid: Record<string, unknown[]> = {
    name: ['', '   ', 'a'.repeat(121), null, 5],
    examDate: ['2025-02-29', '2024-02-30', '2026-04-31', '2026-13-01', '2026-00-01', '2026-01-00', '0000-01-01', '09.11.2026', '2026-1-01', '2026-11-09T00:00:00Z', undefined, 42],
    creditPoints: ['', '5', null, undefined, 0, -1, 60.1, 5.55, 0.00000000001, NaN, Infinity],
    examAttempt: ['', '1', null, undefined, 0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1],
    difficulty: ['', 'schwer', undefined, null, 1],
  }
  for (const [field, values] of Object.entries(invalid)) {
    it(`weist ungültige Werte für ${field} mit Feldfehler zurück`, () => {
      for (const value of values) {
        assert.throws(() => normalizeModuleInput({ ...valid, [field]: value }),
          (error: unknown) => error instanceof ModuleValidationError && Boolean(error.fields[field]))
      }
    })
  }

  it('behandelt vollständig fehlende oder falsche Eingaben', () => {
    for (const input of [null, undefined, [], 'test', {}]) {
      assert.throws(() => normalizeModuleInput(input), ModuleValidationError)
    }
  })

  it('prüft gespeicherte Identität, Zeitstempel und normalisierte Werte', () => {
    const stored = { ...valid, id: '00000000-0000-4000-8000-000000000001', createdAt: '2026-11-09T12:00:00.000Z', updatedAt: '2026-11-09T12:00:00.000Z' }
    assert.deepEqual(parseStoredModule(stored), stored)
    for (const patch of [{ id: '' }, { createdAt: 'gestern' }, { updatedAt: '2026-11-08T12:00:00.000Z' }, { name: ' Mathematik' }, { examDate: '' }]) {
      assert.throws(() => parseStoredModule({ ...stored, ...patch }), ModuleValidationError)
    }
  })
})
