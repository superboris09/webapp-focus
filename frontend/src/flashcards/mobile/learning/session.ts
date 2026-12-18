import { State } from 'ts-fsrs'

import type { ReviewRating } from './reviews'
import { formatLocalDateTime, formatLocalDue } from './day'
import { SAME_SESSION_STEP_MS } from './settings'

/** After this many Again/Hard grades, this visit stops pulling that card back in. */
export const MAX_SAME_SESSION_FAILURES = 3

export type SessionCardRef = {
  id: number
  dueAt: number
  queueKind: 'due' | 'new'
  state?: number
}

export type FutureDue = {
  id: number
  dueAt: number
  state?: number
}

/** `mixed` keeps the existing combined queue. Uni mode chooses `new` or `review`. */
export type StudyScope = 'mixed' | 'new' | 'review'

export type SessionMemory = {
  failures: ReadonlyMap<number, number>
  seenIds: readonly number[]
}

export type PlannedSession = {
  cards: SessionCardRef[]
  mode: 'study' | 'waiting' | 'done'
  nextActionableDueAt: number | null
  nextScheduledDueAt: number | null
  pausedDueAt: number | null
  scheduledSoonCount: number
  repeatsPaused: boolean
}

export type StudyPresentation = 'vocabulary' | 'understanding' | 'plain'

export type StudyStep = 'introduce' | 'new-recall' | 'learning' | 'review' | 'practice'

export function emptySessionMemory(): SessionMemory {
  return { failures: new Map(), seenIds: [] }
}

export function rememberStudyRating(
  memory: SessionMemory,
  cardId: number,
  rating: ReviewRating
): SessionMemory {
  const failures = new Map(memory.failures)

  if (rating === 1 || rating === 2) {
    failures.set(cardId, (failures.get(cardId) ?? 0) + 1)
  }

  return {
    failures,
    seenIds: memory.seenIds.includes(cardId) ? memory.seenIds : [...memory.seenIds, cardId],
  }
}

export function failureLimitReached(memory: SessionMemory, cardId: number): boolean {
  return (memory.failures.get(cardId) ?? 0) >= MAX_SAME_SESSION_FAILURES
}

/**
 * Builds the cards the open visit should show.
 * Failure caps hide a card for the rest of this visit only. Stored due times are not changed.
 */
export function planStudySession(input: {
  due: readonly SessionCardRef[]
  fresh: readonly SessionCardRef[]
  future: readonly FutureDue[]
  memory: SessionMemory
  now: number
  sameSessionMs?: number
}): PlannedSession {
  const upcoming = [...input.future].sort((left, right) => left.dueAt - right.dueAt || left.id - right.id)
  const blocked = new Set<number>()

  for (const card of [...input.due, ...input.fresh, ...upcoming]) {
    if (failureLimitReached(input.memory, card.id)) {
      blocked.add(card.id)
    }
  }

  const cards = uniqueById([
    ...input.due.filter((card) => !blocked.has(card.id)),
    ...input.fresh.filter((card) => !blocked.has(card.id)),
  ])
  const actionable = upcoming.filter((card) => !blocked.has(card.id))
  const paused = [
    ...input.due.filter((card) => blocked.has(card.id)),
    ...upcoming.filter((card) => blocked.has(card.id)),
  ]
  const nextActionableDueAt = actionable[0]?.dueAt ?? null
  const nextScheduledDueAt = upcoming[0]?.dueAt ?? null
  const pausedDueAt = paused.length === 0 ? null : Math.min(...paused.map((card) => card.dueAt))
  const base = {
    cards,
    nextActionableDueAt,
    nextScheduledDueAt,
    pausedDueAt,
    scheduledSoonCount: actionable.length,
    repeatsPaused: paused.length > 0,
  }
  const window = input.sameSessionMs ?? SAME_SESSION_STEP_MS

  if (cards.length > 0) {
    return { ...base, mode: 'study' }
  }

  if (nextActionableDueAt !== null && nextActionableDueAt - input.now <= window) {
    return { ...base, mode: 'waiting' }
  }

  return { ...base, mode: 'done' }
}

export function recordsFsrsRating(kind: 'introduce' | 'recall' | 'rate' | 'practice'): boolean {
  return kind === 'rate'
}

export function visibleStudyStep(
  phase: 'introduce' | 'question' | 'revealed' | 'practice' | 'practice-revealed',
  card: { queueKind: 'due' | 'new'; state: number }
): StudyStep {
  if (phase === 'practice' || phase === 'practice-revealed') {
    return 'practice'
  }

  if (phase === 'introduce') {
    return 'introduce'
  }

  if (card.queueKind === 'new') {
    return 'new-recall'
  }

  if (card.state === State.Learning || card.state === State.Relearning) {
    return 'learning'
  }

  return 'review'
}

export function studyStepLabel(step: StudyStep): string {
  switch (step) {
    case 'introduce':
      return 'Neue Karte kennenlernen'
    case 'new-recall':
      return 'Neue Karte selbst abfragen'
    case 'learning':
      return 'Kurze Wiederholung'
    case 'review':
      return 'Fällige Wiederholung'
    case 'practice':
      return 'Übung ohne Bewertung'
  }
}

export function introductionCopy(presentation: StudyPresentation): string {
  switch (presentation) {
    case 'vocabulary':
      return 'Sieh dir Frage und Bedeutung an. Danach fragst du dich selbst ab. Diese Ansicht schreibt noch keine Bewertung.'
    case 'understanding':
      return 'Lies Frage und Musterlösung. Danach formulierst du die Antwort selbst. Diese Ansicht schreibt noch keine Bewertung.'
    case 'plain':
      return 'Sieh dir Vorder- und Rückseite an. Danach fragst du dich selbst ab. Diese Ansicht schreibt noch keine Bewertung.'
  }
}

export function practiceCopy(): string {
  return 'Diese Übung schreibt keine Bewertung und ändert den FSRS-Termin nicht.'
}

export function describeNextReview(dueAt: number, now: number, count: number): string {
  const when = formatReviewMoment(dueAt, now)
  const relative = relativeDelay(Math.max(0, dueAt - now))
  const follow = count > 1 ? ' Danach folgen weitere fällige Karten.' : ''

  return `Gerade ist keine Karte fällig. Die nächste Wiederholung ist am ${when} fällig, ${relative}.${follow} Das Lernen geht dann automatisch weiter.`
}

export function describeLaterReview(dueAt: number, now: number): string {
  if (dueAt <= now) {
    return 'Ein überschrittener Fälligkeitstermin bleibt fällig, bis die Wiederholung abgeschlossen ist. Das Lernen ist nicht abgeschlossen.'
  }

  return `Für den Moment ist nichts fällig. Das Lernen ist nicht abgeschlossen: Die nächste Wiederholung ist am ${formatLocalDue(dueAt)} gespeichert.`
}

export function availableNewCards(input: {
  newCardLimit: number
  introducedToday: number
  unseenNewCount: number
}): number {
  return Math.max(0, Math.min(input.unseenNewCount, input.newCardLimit - input.introducedToday))
}

/**
 * Remembers which cards belong to the open uni session.
 * A new-card session keeps the cards it offered, including after they leave the new queue.
 * A review session keeps the cards that were due when it started, including their later short steps.
 */
export function nextSessionFocusIds(input: {
  scope: StudyScope
  previous: ReadonlySet<number>
  dueIds: readonly number[]
  freshIds: readonly number[]
}): Set<number> {
  if (input.scope === 'mixed') {
    return new Set()
  }

  if (input.scope === 'new') {
    return new Set([...input.previous, ...input.freshIds])
  }

  if (input.previous.size > 0) {
    return new Set(input.previous)
  }

  return new Set(input.dueIds)
}

export function filterScopedQueues(input: {
  scope: StudyScope
  due: readonly SessionCardRef[]
  fresh: readonly SessionCardRef[]
  future: readonly FutureDue[]
  focusIds: ReadonlySet<number>
  now?: number
}): { due: SessionCardRef[]; fresh: SessionCardRef[]; future: FutureDue[] } {
  if (input.scope === 'mixed') {
    return {
      due: [...input.due],
      fresh: [...input.fresh],
      future: [...input.future],
    }
  }

  if (input.scope === 'review') {
    const keep = (card: { id: number }) => input.focusIds.has(card.id)

    return {
      due: input.due.filter(keep),
      fresh: [],
      future: input.future.filter(keep),
    }
  }

  const now = input.now ?? 0
  const ownStep = (card: { id: number; dueAt: number; state?: number }) =>
    input.focusIds.has(card.id) && isOwnLearningStep(card, now)

  return {
    due: input.due.filter(ownStep),
    fresh: input.fresh.filter((card) => input.focusIds.has(card.id)),
    future: input.future.filter(ownStep),
  }
}

export function planScopedStudySession(input: {
  scope: StudyScope
  due: readonly SessionCardRef[]
  fresh: readonly SessionCardRef[]
  future: readonly FutureDue[]
  focusIds: ReadonlySet<number>
  memory: SessionMemory
  now: number
  sameSessionMs?: number
}): PlannedSession {
  const scoped = filterScopedQueues(input)

  return planStudySession({
    due: scoped.due,
    fresh: scoped.fresh,
    future: scoped.future,
    memory: input.memory,
    now: input.now,
    sameSessionMs: input.sameSessionMs,
  })
}

export function describeNewCardChoice(input: {
  newCardLimit: number
  introducedToday: number
  unseenNewCount: number
}): { count: number; enabled: boolean; detail: string } {
  const count = availableNewCards(input)

  if (count > 0) {
    return {
      count,
      enabled: true,
      detail:
        count === 1
          ? '1 neue Karte kann heute noch gelernt werden.'
          : `${count} neue Karten können heute noch gelernt werden.`,
    }
  }

  if (input.unseenNewCount === 0) {
    return {
      count: 0,
      enabled: false,
      detail: 'In diesem Stapel sind keine neuen Karten mehr übrig.',
    }
  }

  if (input.newCardLimit === 0) {
    return {
      count: 0,
      enabled: false,
      detail: 'Das Tageslimit für neue Karten ist 0. Heute können keine neuen Karten gelernt werden.',
    }
  }

  return {
    count: 0,
    enabled: false,
    detail: `Das Tageslimit von ${input.newCardLimit} ist erreicht. Weitere neue Karten bleiben für einen späteren Tag liegen. Wiederholungen zählen nicht dazu.`,
  }
}

export function describeReviewChoice(input: {
  dueCount: number
  nextFutureDueAt: number | null
  now: number
}): { count: number; enabled: boolean; detail: string } {
  if (input.dueCount > 0) {
    return {
      count: input.dueCount,
      enabled: true,
      detail: input.dueCount === 1 ? '1 Karte ist jetzt fällig.' : `${input.dueCount} Karten sind jetzt fällig.`,
    }
  }

  const upcoming = describeUpcomingReview(input.nextFutureDueAt, input.now)
  const voluntary =
    'Keine Wiederholungen fällig. Das Üben alter Lerntage ist freiwillig und ändert den Lernstand nicht.'

  return {
    count: 0,
    enabled: true,
    detail: upcoming ? `${voluntary} ${upcoming}` : voluntary,
  }
}

export function soonestFutureDue(values: readonly (number | null)[], now: number): number | null {
  let soonest: number | null = null

  for (const value of values) {
    if (value === null || value <= now) {
      continue
    }

    if (soonest === null || value < soonest) {
      soonest = value
    }
  }

  return soonest
}

export function describeUpcomingReview(dueAt: number | null, now: number): string | null {
  if (dueAt === null || dueAt <= now) {
    return null
  }

  return `Nächste zukünftige Wiederholung: ${formatLocalDue(dueAt)}`
}

export function describeSessionOutlook(input: {
  dueNow: number
  newAvailable: number
  nextFutureDueAt: number | null
  now: number
}): string {
  const due =
    input.dueNow === 0
      ? 'Heute ist keine Wiederholung fällig.'
      : input.dueNow === 1
        ? '1 Wiederholung ist heute fällig.'
        : `${input.dueNow} Wiederholungen sind heute fällig.`
  const fresh =
    input.newAvailable === 0
      ? 'Heute können keine weiteren neuen Karten gelernt werden.'
      : input.newAvailable === 1
        ? '1 neue Karte kann heute noch gelernt werden.'
        : `${input.newAvailable} neue Karten können heute noch gelernt werden.`
  const upcoming =
    input.nextFutureDueAt !== null && input.nextFutureDueAt > input.now
      ? `Die nächste zukünftige Wiederholung ist am ${formatLocalDue(input.nextFutureDueAt)}. Das Lernen geht dann weiter.`
      : input.nextFutureDueAt !== null
        ? 'Ein überschrittener Fälligkeitstermin bleibt fällig, bis die Wiederholung abgeschlossen ist.'
        : 'Es ist keine zukünftige Wiederholung gespeichert.'

  return `${due} ${fresh} ${upcoming}`
}

export function describePausedRepeats(dueAt: number | null, now = Date.now()): string {
  const schedule =
    dueAt === null
      ? 'Der gespeicherte FSRS-Termin bleibt erhalten.'
      : dueAt <= now
        ? 'Der gespeicherte FSRS-Termin ist bereits fällig und bleibt erhalten, bis die Wiederholung abgeschlossen ist.'
        : `Der gespeicherte FSRS-Termin bleibt erhalten und ist am ${formatLocalDue(dueAt)} fällig.`

  return `Du hast einzelne Karten in dieser Sitzung schon mehrfach mit Vergessen oder Schwer bewertet. Damit keine Endlosschleife entsteht, legt diese Sitzung sie nicht automatisch noch einmal vor. ${schedule} Mit „Nochmals üben“ kannst du sie ohne neue Bewertung abfragen.`
}

export function newCardLimitNote(input: {
  newCardLimit: number
  introducedToday: number
  unseenNewCount: number
}): string | null {
  if (input.unseenNewCount === 0) {
    return null
  }

  if (input.newCardLimit === 0) {
    return 'Das Tageslimit für neue Karten ist 0. Heute werden nur fällige Wiederholungen gezeigt.'
  }

  if (input.introducedToday >= input.newCardLimit) {
    return `Das Tageslimit von ${input.newCardLimit} gilt nur für neue Karten. Weitere neue Karten bleiben für einen späteren Tag liegen. Wiederholungen sind davon nicht begrenzt.`
  }

  return null
}

export function emptyStudyMessage(
  info: {
    cardCount: number
    dueCount: number
    nextFutureDueAt: number | null
    newCardLimit: number
    introducedToday: number
    unseenNewCount: number
  } | null,
  now = Date.now()
): string {
  if (!info || info.cardCount === 0) {
    return 'In diesem Stapel sind noch keine Karten.'
  }

  const parts = [
    describeSessionOutlook({
      dueNow: info.dueCount,
      newAvailable: availableNewCards(info),
      nextFutureDueAt: info.nextFutureDueAt,
      now,
    }),
  ]
  const limit = newCardLimitNote(info)

  if (limit) {
    parts.push(limit)
  }

  return parts.join(' ')
}

function formatReviewMoment(dueAt: number, now: number): string {
  if (dueAt <= now) {
    return formatLocalDateTime(dueAt)
  }

  return formatLocalDue(dueAt)
}

function relativeDelay(delayMs: number): string {
  if (delayMs < 60_000) {
    return 'in weniger als einer Minute'
  }

  if (delayMs < 60 * 60_000) {
    const minutes = Math.round(delayMs / 60_000)
    return minutes === 1 ? 'in 1 Minute' : `in ${minutes} Minuten`
  }

  const hours = Math.round(delayMs / (60 * 60_000))
  return hours === 1 ? 'in 1 Stunde' : `in ${hours} Stunden`
}

function isOwnLearningStep(card: { dueAt: number; state?: number }, now: number): boolean {
  const dueSoon = card.dueAt - now <= SAME_SESSION_STEP_MS

  if (card.state === undefined) {
    return dueSoon
  }

  const learning = card.state === State.Learning || card.state === State.Relearning

  return learning && dueSoon
}

function uniqueById(cards: SessionCardRef[]): SessionCardRef[] {
  const seen = new Set<number>()
  const unique: SessionCardRef[] = []

  for (const card of cards) {
    if (seen.has(card.id)) {
      continue
    }

    seen.add(card.id)
    unique.push(card)
  }

  return unique
}
