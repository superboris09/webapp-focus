import { State } from 'ts-fsrs'

import { NEW_CARDS_PER_DAY } from './settings'

export type QueueCard = {
  id: number
  createdAt: number
  state: number
  dueAt: number
  introducedAt: number | null
}

export type StudyQueue = {
  due: QueueCard[]
  fresh: QueueCard[]
  /** Already introduced cards whose FSRS due time is still ahead. */
  future: QueueCard[]
  introducedToday: number
  nextFutureDueAt: number | null
}

export function buildStudyQueue(
  cards: QueueCard[],
  now: number,
  dayStart: number,
  dayEnd: number,
  newCardsPerDay = NEW_CARDS_PER_DAY
): StudyQueue {
  const introducedToday = cards.filter(
    (card) =>
      card.introducedAt !== null && card.introducedAt >= dayStart && card.introducedAt < dayEnd
  ).length
  const due = cards
    .filter((card) => card.state !== State.New && card.dueAt <= now)
    .sort((left, right) => left.dueAt - right.dueAt || left.id - right.id)
  const remainingNew = Math.max(0, newCardsPerDay - introducedToday)
  const fresh = cards
    .filter((card) => card.state === State.New)
    .sort((left, right) => left.createdAt - right.createdAt || left.id - right.id)
    .slice(0, remainingNew)
  const future = cards
    .filter((card) => card.state !== State.New && card.dueAt > now)
    .sort((left, right) => left.dueAt - right.dueAt || left.id - right.id)

  return {
    due,
    fresh,
    future,
    introducedToday,
    nextFutureDueAt: future[0]?.dueAt ?? null,
  }
}
