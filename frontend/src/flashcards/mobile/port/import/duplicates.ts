import { parseCardHtml } from '../../html'
import { imageFileKind, storageNameFor } from '../../images'

export type DuplicateImage = {
  side: 'front' | 'back'
  name: string
  fingerprint?: string
}

export type DuplicateCard = {
  front: string
  back: string
  images?: readonly DuplicateImage[]
}

export type CardIdentity = {
  canonical: string
  aliases: string[]
  usesFingerprint: boolean
}

/**
 * One identity for CSV, TSV and APKG.
 * Visible text is compared after Unicode normalization.
 * Known formatting such as bold or div does not by itself make a second card.
 * Unsupported HTML stays in the key, and images stay part of the identity.
 * A fingerprint is the stored file hash, so a renamed Anki image path can still match.
 */
export function duplicateIdentity(card: DuplicateCard): CardIdentity {
  const front = sideIdentity(card.front, 'front', card.images ?? [])
  const back = sideIdentity(card.back, 'back', card.images ?? [])
  const nameKey = joinKey(front.text, front.names, back.text, back.names)
  const hashKey =
    front.hashes !== null && back.hashes !== null
      ? joinKey(front.text, front.hashes, back.text, back.hashes)
      : null

  if (hashKey !== null && hashKey !== nameKey) {
    return { canonical: hashKey, aliases: [nameKey], usesFingerprint: true }
  }

  return { canonical: nameKey, aliases: [], usesFingerprint: false }
}

export function lookupKeys(identity: CardIdentity): string[] {
  return identity.usesFingerprint ? [identity.canonical] : [identity.canonical, ...identity.aliases]
}

export function registrationKeys(identity: CardIdentity): string[] {
  return [identity.canonical, ...identity.aliases]
}

export function isDuplicateCard(card: DuplicateCard, existing: ReadonlySet<string>): boolean {
  return lookupKeys(duplicateIdentity(card)).some((key) => existing.has(key))
}

export function rememberCard(card: DuplicateCard, seen: Set<string>): void {
  for (const key of registrationKeys(duplicateIdentity(card))) {
    seen.add(key)
  }
}

export function selectNewCards<T extends DuplicateCard>(
  cards: readonly T[],
  existing: ReadonlySet<string>
): { cards: T[]; duplicates: number } {
  const seen = new Set(existing)
  const accepted: T[] = []
  let duplicates = 0

  for (const card of cards) {
    if (isDuplicateCard(card, seen)) {
      duplicates += 1
      continue
    }

    rememberCard(card, seen)
    accepted.push(card)
  }

  return { cards: accepted, duplicates }
}

export function frontIdentityKey(card: DuplicateCard): string {
  return sideKey(sideIdentity(card.front, 'front', card.images ?? []))
}

export function backIdentityKey(card: DuplicateCard): string {
  return sideKey(sideIdentity(card.back, 'back', card.images ?? []))
}

function sideKey(side: { text: string; names: string[]; hashes: string[] | null }): string {
  const tokens = side.hashes !== null && side.hashes.join('|') !== side.names.join('|') ? side.hashes : side.names

  return `${side.text}\u0000${tokens.join('|')}`
}

export function countDuplicateGroups(cards: readonly DuplicateCard[]): { groups: number; extraCards: number } {
  const counts = new Map<string, number>()

  for (const card of cards) {
    const key = duplicateIdentity(card).canonical
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  let groups = 0
  let extraCards = 0

  for (const count of counts.values()) {
    if (count > 1) {
      groups += 1
      extraCards += count - 1
    }
  }

  return { groups, extraCards }
}

export function imageFingerprint(bytes: Uint8Array | undefined): string | undefined {
  if (!bytes) {
    return undefined
  }

  const kind = imageFileKind(bytes)

  if (!kind) {
    return undefined
  }

  return storageNameFor(bytes, kind.extension)
}

export function foldCardText(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[\u200B\u200C\u200D\uFEFF]/g, '')
    .replace(/\u0130/g, 'i')
    .replace(/\u0049/g, 'i')
    .toLowerCase()
    .normalize('NFC')
    .replace(/\u0307/g, '')
    .trim()
    .replace(/\s+/gu, ' ')
}

function sideIdentity(
  source: string,
  side: 'front' | 'back',
  attached: readonly DuplicateImage[]
): { text: string; names: string[]; hashes: string[] | null } {
  let parsed: ReturnType<typeof parseCardHtml> | null = null

  try {
    parsed = parseCardHtml(source)
  } catch {
    parsed = null
  }

  const text = foldCardText(parsed?.ok ? parsed.text : source)
  const htmlNames = parsed?.ok ? parsed.images : []
  const media = attached.filter((image) => image.side === side)
  const names = (htmlNames.length > 0 ? htmlNames : media.map((image) => image.name)).slice().sort()
  const fingerprintByName = new Map<string, string>()

  for (const image of media) {
    if (image.fingerprint) {
      fingerprintByName.set(image.name, image.fingerprint)
    }
  }

  if (names.length === 0) {
    return { text, names, hashes: [] }
  }

  if (names.every((name) => fingerprintByName.has(name))) {
    return {
      text,
      names,
      hashes: names.map((name) => fingerprintByName.get(name)!).sort(),
    }
  }

  if (htmlNames.length > 0 && media.length > 0 && media.every((image) => image.fingerprint)) {
    return {
      text,
      names,
      hashes: media.map((image) => image.fingerprint!).sort(),
    }
  }

  return { text, names, hashes: null }
}

function joinKey(front: string, frontTokens: readonly string[], back: string, backTokens: readonly string[]): string {
  return `${front}\u0000${frontTokens.join('|')}\u0000${back}\u0000${backTokens.join('|')}`
}
