import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { beginFeedbackFlow, feedbackFlowReducer } from './feedbackFlowState'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Fokussierte Rückmeldungen: reine Navigation ohne Schreibaktionen', () => {
  it('startet stabil und dedupliziert die gewählten Einheiten', () => {
    expect(beginFeedbackFlow(['a', 'b', 'a'])).toEqual({ ids: ['a', 'b'], index: 0, visitedIds: ['a'], savedIds: [], skippedIds: [] })
  })
  it('überspringt ohne ein Ergebnis zu erfinden und erlaubt Zurück', () => {
    const initial = beginFeedbackFlow(['a', 'b']), before = JSON.stringify(initial)
    const skipped = feedbackFlowReducer(initial, { type: 'skip' })
    expect(skipped).toMatchObject({ index: 1, savedIds: [], skippedIds: ['a'], visitedIds: ['a', 'b'] })
    expect(feedbackFlowReducer(skipped, { type: 'back' }).index).toBe(0)
    expect(JSON.stringify(initial)).toBe(before)
  })
  it('geht erst nach bestätigtem Einzel-Speichern weiter und kann übersprungene Einheiten später abschließen', () => {
    let state = feedbackFlowReducer(beginFeedbackFlow(['a', 'b']), { type: 'skip' })
    state = feedbackFlowReducer(state, { type: 'back' })
    state = feedbackFlowReducer(state, { type: 'saved', id: 'a' })
    expect(state).toMatchObject({ index: 1, savedIds: ['a'], skippedIds: [] })
  })
  it('verwechselt einen beendeten Durchgang nicht mit gespeicherten Rückmeldungen', () => {
    let state = beginFeedbackFlow(['a', 'b'])
    state = feedbackFlowReducer(state, { type: 'skip' }); state = feedbackFlowReducer(state, { type: 'skip' })
    expect(state).toMatchObject({ index: 2, savedIds: [], skippedIds: ['a', 'b'] })
    expect(feedbackFlowReducer(state, { type: 'back' }).index).toBe(1)
    expect(feedbackFlowReducer(state, { type: 'next' }).index).toBe(2)
  })
  it('ordnet verzögerte Speichermeldungen der richtigen Einheit zu', () => {
    const state = feedbackFlowReducer(beginFeedbackFlow(['a', 'b']), { type: 'skip' })
    expect(feedbackFlowReducer(state, { type: 'saved', id: 'a' })).toMatchObject({ index: 1, savedIds: ['a'] })
    expect(feedbackFlowReducer(state, { type: 'saved', id: 'unknown' })).toBe(state)
  })
  it('behandelt den leeren Durchgang und seine Grenzen ohne falsche Einträge', () => {
    const state = beginFeedbackFlow([])
    expect(feedbackFlowReducer(state, { type: 'back' }).index).toBe(0)
    expect(feedbackFlowReducer(state, { type: 'skip' })).toEqual(state)
  })
})
