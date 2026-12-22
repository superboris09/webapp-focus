import { State } from 'ts-fsrs'

import { extractVocabTerm } from '../vocab/prompt'

import {
  backIdentityKey,
  countDuplicateGroups,
  duplicateIdentity,
  frontIdentityKey,
  type DuplicateCard,
} from './duplicates'
import type { DeckCategory } from '../../settings'
import { t } from '../../../../i18n/translate'

export type InspectedCard = DuplicateCard & {
  id: number
  reviewCount: number
  state: number | null
  dueAt: number | null
  reps: number | null
}

export type ExactDuplicateGroup = {
  count: number
  cards: InspectedCard[]
}

export type SimilarQuestionGroup = {
  variants: number
  cards: InspectedCard[]
}

export type ContentDuplicateGroup = {
  cards: InspectedCard[]
}

export type DuplicateReport = {
  groups: number
  extraCards: number
  exact: ExactDuplicateGroup[]
  sameFront: SimilarQuestionGroup[]
  content: ContentDuplicateGroup[]
}

export function hasLearningProgress(card: Pick<InspectedCard, 'reviewCount' | 'state' | 'reps'>): boolean {
  return card.reviewCount > 0 || (card.reps ?? 0) > 0 || (card.state !== null && card.state !== State.New)
}

export function fsrsStateLabel(state: number | null): string {
  if (state === null) {
    return t('flashcards.fsrs.none')
  }

  if (state === State.New) {
    return t('flashcards.fsrs.new')
  }

  if (state === State.Learning) {
    return t('flashcards.fsrs.learning')
  }

  if (state === State.Review) {
    return t('flashcards.fsrs.review')
  }

  if (state === State.Relearning) {
    return t('flashcards.fsrs.relearning')
  }

  return t('flashcards.fsrs.unknown')
}

export function duplicateSummary(groups: number, extraCards: number): string {
  const groupLabel = groups === 1 ? t('flashcards.fsrs.groupsOne') : t('flashcards.fsrs.groupsOther', { count: groups })
  const copyLabel = extraCards === 1 ? t('flashcards.fsrs.copiesOne') : t('flashcards.fsrs.copiesOther', { count: extraCards })

  return t('flashcards.fsrs.summary', { groups: groupLabel, copies: copyLabel })
}

export function buildDuplicateReport(
  cards: readonly InspectedCard[],
  category: DeckCategory | null = null
): DuplicateReport {
  const exactBuckets = new Map<string, InspectedCard[]>()
  const frontBuckets = new Map<string, InspectedCard[]>()

  for (const card of cards) {
    const exactKey = duplicateIdentity(card).canonical
    const exactBucket = exactBuckets.get(exactKey)
    if (exactBucket) {
      exactBucket.push(card)
    } else {
      exactBuckets.set(exactKey, [card])
    }

    const frontKey = frontIdentityKey(card)
    const frontBucket = frontBuckets.get(frontKey)
    if (frontBucket) {
      frontBucket.push(card)
    } else {
      frontBuckets.set(frontKey, [card])
    }
  }

  const exact = [...exactBuckets.values()]
    .filter((group) => group.length > 1)
    .map((group) => ({
      count: group.length,
      cards: [...group].sort((left, right) => left.id - right.id),
    }))
    .sort((left, right) => right.count - left.count || left.cards[0]!.id - right.cards[0]!.id)

  const sameFront = [...frontBuckets.values()]
    .filter((group) => new Set(group.map((card) => duplicateIdentity(card).canonical)).size > 1)
    .map((group) => ({
      variants: new Set(group.map((card) => duplicateIdentity(card).canonical)).size,
      cards: [...group].sort((left, right) => left.id - right.id),
    }))
    .sort((left, right) => right.variants - left.variants || left.cards[0]!.id - right.cards[0]!.id)

  const totals = countDuplicateGroups(cards)

  return {
    groups: totals.groups,
    extraCards: totals.extraCards,
    exact,
    sameFront,
    content: category === 'sprache' ? contentDuplicateGroups(cards) : [],
  }
}

function contentDuplicateGroups(cards: readonly InspectedCard[]): ContentDuplicateGroup[] {
  const buckets = new Map<string, InspectedCard[]>()

  for (const card of cards) {
    const term = extractVocabTerm(card)

    if (!term) {
      continue
    }

    const key = `${term}\u0000${backIdentityKey(card)}`
    const bucket = buckets.get(key)

    if (bucket) {
      bucket.push(card)
    } else {
      buckets.set(key, [card])
    }
  }

  return [...buckets.values()]
    .filter((group) => new Set(group.map((card) => duplicateIdentity(card).canonical)).size > 1)
    .map((group) => ({
      cards: [...group].sort((left, right) => left.id - right.id),
    }))
    .sort((left, right) => left.cards[0]!.id - right.cards[0]!.id)
}
