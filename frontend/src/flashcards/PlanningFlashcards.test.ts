import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PlanningFlashcards from './PlanningFlashcards'
import type { PlanningDeck } from './integration'
import { resetLanguageForTests } from '../i18n/language'

const state = vi.hoisted(() => ({ decks: [] as PlanningDeck[], error: '', loaded: true }))
vi.mock('./useFlashcardPlanning', () => ({ useFlashcardPlanning: () => ({ ...state, reload: vi.fn() }) }))
vi.mock('../modules/useModules', () => ({ useModules: () => ({ modules: [{ id: 'm', name: 'Klimaschutz' }], hasLoaded: true, error: null }) }))
const deck = (deckId: number, moduleId: string | null, patch: Partial<PlanningDeck> = {}): PlanningDeck => ({ importId: 'source', deckId, moduleId,
  title: `Stapel ${deckId}`, dueNow: 2, dueToday: 3, laterToday: 1, newAvailable: 4, newTotal: 7, introducedToday: 0, limit: 4,
  cardCount: 10, introducedCount: 3, reviewCount: 8, sessionCount: 2, nextFutureDueAt: null, resumable: false, ...patch })
function render(moduleId?: string) {
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(PlanningFlashcards, { moduleId })))
}
describe('Planning flashcards presentation', () => {
  beforeEach(() => { resetLanguageForTests('de') })
  afterEach(() => { resetLanguageForTests('en') })
  it('offers every matching deck and excludes other modules/unlinked decks in block details', () => {
    state.decks = [deck(1, 'm'), deck(2, 'm'), deck(3, null)]
    const html = render('m')
    expect(html).toContain('Stapel 1'); expect(html).toContain('Stapel 2'); expect(html).not.toContain('Stapel 3')
    expect(html).toContain('study=review'); expect(html).not.toContain('study=new')
    expect(html).toContain('2 jetzt fällig')
    const overview = render()
    expect(overview).toContain('Klimaschutz'); expect(overview).toContain('1 heute später fällig'); expect(overview).toContain('study=new')
  })
  it('keeps unlinked and orphaned decks usable, with no guessed module', () => {
    state.decks = [deck(1, null), deck(2, 'deleted', { resumable: true })]
    const html = render()
    expect(html).toContain('Ohne Modulzuordnung'); expect(html).toContain('Nicht mehr verfügbares Modul')
    expect(html).toContain('Sitzung fortsetzen'); expect(html).toContain('study=resume')
  })
  it('does not offer early review or new cards beyond the limit', () => {
    state.decks = [deck(1, null, { dueNow: 0, newAvailable: 0, laterToday: 3 })]
    const html = render()
    expect(html).toContain('3 heute später fällig'); expect(html).toContain('Stapel ansehen')
    expect(html).not.toContain('study=review'); expect(html).not.toContain('study=new')
    expect(render('m')).toBe('')
  })
})
