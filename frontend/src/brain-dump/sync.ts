import { belongsToAccount } from '../device'
import { copyKey } from './accountCopies'
import { readOwnedItems, writeAllOwnedItems, type GuestStorage, type OwnedBrainItem, type ThoughtDelivery } from './guestStore'
import { GUEST_STORAGE_KEY, type BrainItem } from './model'

export type ThoughtPost =
  | { ok: true; item: BrainItem }
  | { ok: false; status: number; code: string | null }

/**
 * Sends this account's new thoughts, and an edit only when the account still has the version it was based on.
 * If the account's copy has moved on, the edit is parked beside it and nothing is sent.
 * A bad request or a foreign id is parked. A network or server error waits.
 */
export async function syncAccountItems(input: {
  storage: GuestStorage
  userId: string
  server: readonly BrainItem[]
  now: number
  newId: () => string
  create: (item: BrainItem) => Promise<ThoughtPost>
  update: (item: BrainItem) => Promise<ThoughtPost>
}): Promise<{ savedIds: string[]; pending: BrainItem[] }> {
  const mine = readOwnedItems(input.storage.getItem(GUEST_STORAGE_KEY)).filter((copy) => belongsToAccount(copy.owner, input.userId))
  const savedIds: string[] = []
  const pending: BrainItem[] = []
  const settled = new Map<string, { drop: boolean; keep: OwnedBrainItem | null }>()
  for (let index = 0; index < mine.length; index += 1) {
    const copy = mine[index]
    if (!copy) continue
    const outcome = await settleThought(copy, input)
    if (outcome.pause) {
      settled.set(copyKey(copy), { drop: false, keep: copy })
      for (const rest of mine.slice(index + 1)) settled.set(copyKey(rest), { drop: false, keep: rest })
      break
    }
    settled.set(copyKey(copy), { drop: Boolean(outcome.savedId), keep: outcome.keep })
    if (outcome.savedId) savedIds.push(outcome.savedId)
    if (outcome.keep && showWhileWaiting(outcome.keep, input.server)) pending.push(outcome.keep.item)
  }
  const kept = readOwnedItems(input.storage.getItem(GUEST_STORAGE_KEY)).flatMap((copy) => {
    if (!belongsToAccount(copy.owner, input.userId)) return [copy]
    const outcome = settled.get(copyKey(copy))
    if (!outcome) return [copy]
    if (outcome.drop) return []
    return [outcome.keep ?? copy]
  })
  writeAllOwnedItems(input.storage, kept)
  return { savedIds, pending }
}

/** The list from before a sync is stale once a copy was saved. Read the account again. */
export async function itemsAfterSync(
  listed: readonly BrainItem[],
  savedIds: readonly string[],
  refetch: () => Promise<{ ok: true; items: BrainItem[] } | { ok: false }>,
): Promise<BrainItem[]> {
  if (savedIds.length === 0) return [...listed]
  const again = await refetch()
  return again.ok ? again.items : [...listed]
}

function showWhileWaiting(copy: OwnedBrainItem, server: readonly BrainItem[]): boolean {
  if (copy.delivery.status === 'parked') return false
  if (copy.delivery.kind === 'edit') {
    const current = server.find((item) => item.id === copy.item.id)
    return !current || current.updatedAt === copy.delivery.baseUpdatedAt
  }
  return !server.some((item) => item.id === copy.item.id)
}

export function mergePendingItems(server: readonly BrainItem[], pending: readonly BrainItem[]): BrainItem[] {
  const pendingIds = new Set(pending.map((item) => item.id))
  return [...server.filter((item) => !pendingIds.has(item.id)), ...pending]
}

const RETRY_BASE_MS = 1000

async function settleThought(
  copy: OwnedBrainItem,
  input: {
    server: readonly BrainItem[]
    now: number
    newId: () => string
    create: (item: BrainItem) => Promise<ThoughtPost>
    update: (item: BrainItem) => Promise<ThoughtPost>
  },
): Promise<{ savedId: string | null; keep: OwnedBrainItem | null; pause?: boolean }> {
  if (copy.delivery.status === 'parked') return { savedId: null, keep: copy }
  if (!isDue(copy.delivery, input.now)) return { savedId: null, keep: copy }
  if (copy.delivery.kind === 'edit') {
    const current = input.server.find((item) => item.id === copy.item.id)
    if (!current || current.updatedAt !== copy.delivery.baseUpdatedAt) {
      return { savedId: null, keep: parkEditIfMoved(copy, input.server) }
    }
    const updated = await input.update(copy.item)
    if (updated.ok) return { savedId: copy.item.id, keep: null }
    if (updated.status === 401) return { savedId: null, keep: copy, pause: true }
    return { savedId: null, keep: parkPost(copy, updated, input.now) }
  }
  const first = await input.create(copy.item)
  if (first.ok) return created(copy, first.item)
  if (first.status === 401) return { savedId: null, keep: copy, pause: true }
  if (first.status === 409 && first.code === 'conflict' && !copy.delivery.conflictRetried) {
    const reissued: OwnedBrainItem = {
      ...copy,
      item: { ...copy.item, id: input.newId() },
      delivery: { ...copy.delivery, conflictRetried: true },
    }
    const second = await input.create(reissued.item)
    if (second.ok) return created(reissued, second.item)
    if (second.status === 401) return { savedId: null, keep: reissued, pause: true }
    return { savedId: null, keep: parkPost(reissued, second, input.now) }
  }
  return { savedId: null, keep: parkPost(copy, first, input.now) }
}

function created(copy: OwnedBrainItem, saved: BrainItem): { savedId: string | null; keep: OwnedBrainItem | null } {
  if (saved.text !== copy.item.text || saved.bucket !== copy.item.bucket || saved.done !== copy.item.done) {
    return {
      savedId: null,
      keep: {
        ...copy,
        delivery: { ...copy.delivery, status: 'parked', park: { reason: 'changed', item: saved }, nextAttemptAt: null },
      },
    }
  }
  return { savedId: copy.item.id, keep: null }
}

function parkEditIfMoved(copy: OwnedBrainItem, server: readonly BrainItem[]): OwnedBrainItem {
  const current = server.find((item) => item.id === copy.item.id)
  if (!current || current.updatedAt !== copy.delivery.baseUpdatedAt) {
    return {
      ...copy,
      delivery: {
        ...copy.delivery,
        status: 'parked',
        park: current ? { reason: 'changed', item: current } : { reason: 'invalid' },
        nextAttemptAt: null,
      },
    }
  }
  return copy
}

function parkPost(copy: OwnedBrainItem, result: Exclude<ThoughtPost, { ok: true }>, now: number): OwnedBrainItem {
  if (result.status === 409 && result.code === 'conflict') {
    return { ...copy, delivery: { ...copy.delivery, status: 'parked', park: { reason: 'conflict' }, nextAttemptAt: null } }
  }
  if (result.status === 400 || result.status === 404 || result.status === 409) {
    return { ...copy, delivery: { ...copy.delivery, status: 'parked', park: { reason: 'invalid' }, nextAttemptAt: null } }
  }
  const attempts = copy.delivery.attempts + 1
  return {
    ...copy,
    delivery: {
      ...copy.delivery,
      status: 'pending',
      park: null,
      attempts,
      nextAttemptAt: new Date(now + retryDelayMs(attempts)).toISOString(),
    },
  }
}

function isDue(delivery: ThoughtDelivery, now: number): boolean {
  if (!delivery.nextAttemptAt) return true
  const at = Date.parse(delivery.nextAttemptAt)
  return !Number.isFinite(at) || at <= now
}

function retryDelayMs(attemptsAfterFailure: number): number {
  const step = Math.min(Math.max(attemptsAfterFailure, 1), 5)
  return RETRY_BASE_MS * 2 ** (step - 1)
}
