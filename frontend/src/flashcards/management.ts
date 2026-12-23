import type { LearningCounters, LearningDeck } from './learning'
import { liveSchedules } from './learning'
import { activeCards, activeDeck, activeSettings } from './catalog'
import type { MobileBackup } from './preview'
import type { BackupMedia } from './mobile/model'
import { validateDeckPlanForm, type DeckPlanForm } from './mobile/port/planning/form'
import { createNewSnapshot } from './mobile/learning/scheduler'
import { parseCardHtml } from './mobile/html'
import { rememberCard, selectNewCards, type DuplicateCard } from './mobile/port/import/duplicates'
import { t } from '../i18n/translate'

export type Asset = BackupMedia & { importId: string }
export type CardDraft = { front: string; back: string; topic?: string | null; images?: { side: 'front' | 'back'; name: string; fingerprint?: string }[] }
export type CatalogCommand = { expectedRevision: number; actionId: string } & (
  | { kind: 'rename'; name: string }
  | { kind: 'settings'; form: DeckPlanForm }
  | { kind: 'save-card'; cardId?: number; front: string; back: string }
  | { kind: 'delete-card' | 'restore-card'; cardId: number }
  | { kind: 'delete-deck' | 'restore-deck' }
  | { kind: 'import-cards'; cards: CardDraft[]; media: BackupMedia[] }
)
export function normalizeCardSide(value: string, label: string) {
  const trimmed = value.trim()
  if (!trimmed) throw new Error(t('flashcards.errors.emptySide', { label }))
  if (trimmed.length > 10000) throw new Error(t('flashcards.errors.sideTooLong', { label }))
  return trimmed
}
function increment(value: number) {
  if (!Number.isSafeInteger(value + 1)) throw new Error(t('flashcards.errors.idExhausted'))
  return value + 1
}
export function cardIdentityData(card: { id: number; front: string; back: string }, backup: MobileBackup): DuplicateCard {
  return { ...card, images: backup.cardMedia.filter(link => link.cardId === card.id).map(link => {
    const file = backup.media.find(file => file.id === link.mediaId)!
    return { side: link.side, name: file.originalName, fingerprint: file.storageName }
  }) }
}

/** Read model of the mobile tables; originals and hidden records are retained in storage. */
export function materialize(backup: MobileBackup, states: LearningDeck[], assets: Asset[] = []): MobileBackup {
  const byDeck = new Map(states.map(state => [state.deckId, state]))
  const decks = backup.decks.filter(deck => !byDeck.get(deck.id)?.deleted).map(deck => byDeck.has(deck.id) ? activeDeck(byDeck.get(deck.id)!) : deck)
  const deckIds = new Set(decks.map(deck => deck.id)), originalIds = new Set(backup.cards.map(card => card.id))
  const live = new Map(states.filter(state => !state.deleted).flatMap(activeCards).map(card => [card.id, card]))
  const cards = [...backup.cards.filter(card => deckIds.has(card.deckId) && (!byDeck.has(card.deckId) || live.has(card.id))).map(card => live.get(card.id) ?? card),
    ...[...live.values()].filter(card => !originalIds.has(card.id))]
  const ids = new Set(cards.map(card => card.id))
  const schedules = new Map(states.flatMap(liveSchedules).map(row => [row.cardId, row]))
  return { ...backup, decks, cards,
    settings: backup.settings.filter(settings => deckIds.has(settings.deckId)).map(settings => byDeck.has(settings.deckId) ? activeSettings(byDeck.get(settings.deckId)!) : settings),
    schedules: [...backup.schedules.filter(row => ids.has(row.cardId)).map(row => schedules.get(row.cardId) ?? row), ...[...schedules.values()].filter(row => ids.has(row.cardId) && !originalIds.has(row.cardId))],
    reviews: [...backup.reviews, ...states.flatMap(state => state.reviews.map(({ actionId: _a, visitId: _v, ...review }) => review))].filter(review => ids.has(review.cardId)).sort((a, b) => a.id - b.id),
    studySessions: [...backup.studySessions, ...states.flatMap(state => state.sessions)].filter(session => deckIds.has(session.deckId)).map(session => ({ ...session, cardIds: session.cardIds.filter(id => ids.has(id)) })).sort((a, b) => a.id - b.id),
    media: [...backup.media, ...assets.map(({ importId: _i, ...file }) => file)],
    cardMedia: [...backup.cardMedia, ...states.flatMap(state => state.addedLinks ?? [])].filter(link => ids.has(link.cardId)),
  }
}

export function applyCatalogCommand(state: LearningDeck, command: CatalogCommand, backup: MobileBackup, counters: LearningCounters, now: number) {
  if (state.catalogActions?.includes(command.actionId)) return { state, counters, assets: [] as Asset[], inserted: 0 }
  if (!command.actionId || state.revision !== command.expectedRevision) throw new Error(t('flashcards.errors.deckChanged'))
  let next = { ...state }, inserted = 0
  const assets: Asset[] = []
  if (command.kind === 'rename') {
    const name = command.name.trim()
    if (!name || name.length > 500) throw new Error(t('flashcards.errors.invalidDeckName'))
    next.deckEdit = { ...activeDeck(state), name }
  } else if (command.kind === 'settings') {
    const result = validateDeckPlanForm(state.deckId, command.form, new Date(now))
    if (!result.ok) throw new Error(result.message)
    next.settings = { ...activeSettings(state), ...result.settings }
  } else if (command.kind === 'delete-deck' || command.kind === 'restore-deck') next.deleted = command.kind === 'delete-deck'
  else if (command.kind === 'delete-card' || command.kind === 'restore-card') {
    if (![...state.base.cards, ...(state.addedCards ?? [])].some(card => card.id === command.cardId)) throw new Error(t('flashcards.errors.cardMissing'))
    next.deletedCardIds = command.kind === 'delete-card' ? [...new Set([...(state.deletedCardIds ?? []), command.cardId])]
      : (state.deletedCardIds ?? []).filter(id => id !== command.cardId)
    if (command.kind === 'delete-card' && next.visit?.currentCardId === command.cardId) next.visit = { ...next.visit, currentCardId: null, phase: 'question' }
  } else if (command.kind === 'save-card' || command.kind === 'import-cards') {
    const editing = command.kind === 'save-card' && command.cardId !== undefined
    const drafts: CardDraft[] = command.kind === 'save-card' ? [{ front: command.front, back: command.back }] : command.cards
    const existing = new Set<string>()
    for (const card of activeCards(state)) rememberCard(cardIdentityData(card, backup), existing)
    const prepared = drafts.map(card => ({ ...card, front: normalizeCardSide(card.front, t('flashcards.deck.front')), back: normalizeCardSide(card.back, t('flashcards.deck.back')) }))
    // Manual edits retain their ID and schedule; CSV/APKG reuse the original deduplication.
    const chosen = editing || command.kind === 'save-card' ? prepared : selectNewCards(prepared, existing).cards
    for (const draft of chosen) {
      if (editing) {
        const card = activeCards(state).find(card => card.id === command.cardId)
        if (!card) throw new Error(t('flashcards.errors.cardMissing'))
        next.cardEdits = [...(next.cardEdits ?? []).filter(row => row.id !== card.id), { ...card, front: draft.front, back: draft.back }]
        inserted++; continue
      }
      const cardId = increment(counters.cardId ?? backup.cards.reduce((max, card) => Math.max(max, card.id), 0))
      counters = { ...counters, cardId }
      let front = draft.front, back = draft.back
      const links: MobileBackup['cardMedia'] = []
      for (const image of (draft as CardDraft).images ?? []) {
        const file = command.kind === 'import-cards' ? command.media.find(file => file.originalName === image.name) : undefined
        if (!file) throw new Error(t('flashcards.errors.missingImage', { name: image.name }))
        let stored = [...backup.media, ...assets].find(row => row.storageName === file.storageName)
        if (!stored) {
          const mediaId = increment(counters.mediaId ?? backup.media.reduce((max, row) => Math.max(max, row.id), 0))
          counters = { ...counters, mediaId }; stored = { ...file, id: mediaId }
          assets.push({ ...stored, importId: state.importId })
        }
        if (stored.originalName !== image.name) {
          // A single stored hash can have only one original name in the mobile schema.
          const rewrite = (html: string) => html.replace(/(<img\b[^>]*\bsrc\s*=\s*)(["'])(.*?)\2/gi,
            (match, prefix, quote, src) => src === image.name ? `${prefix}${quote}${stored!.originalName}${quote}` : match)
          if (image.side === 'front') front = rewrite(front); else back = rewrite(back)
        }
        if (!links.some(link => link.side === image.side && link.mediaId === stored!.id)) links.push({ cardId, side: image.side, mediaId: stored.id })
      }
      const card = { id: cardId, deckId: state.deckId, front, back, createdAt: now, topic: (draft as CardDraft).topic ?? null }
      next.addedCards = [...(next.addedCards ?? []), card]
      next.addedSchedules = [...(next.addedSchedules ?? []), { cardId, ...createNewSnapshot(new Date(now)), introducedAt: null, followUpPending: false }]
      next.addedLinks = [...(next.addedLinks ?? []), ...links]
      inserted++
    }
    const files = [...backup.media, ...assets]
    for (const card of activeCards(next)) for (const side of ['front', 'back'] as const) {
      const parsed = parseCardHtml(card[side])
      if (!parsed.ok) throw new Error(parsed.reason)
      for (const name of parsed.images) {
        const link = [...backup.cardMedia, ...(next.addedLinks ?? [])].find(link => link.cardId === card.id && link.side === side && files.find(file => file.id === link.mediaId)?.originalName === name)
        if (!link) throw new Error(t('flashcards.errors.missingImageData', { name }))
      }
    }
  }
  next = { ...next, revision: state.revision + 1, catalogActions: [...(state.catalogActions ?? []), command.actionId] }
  return { state: next, counters, assets, inserted }
}
