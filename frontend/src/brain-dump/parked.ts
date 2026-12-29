import { t } from '../i18n/translate'
import { accountOwner, belongsToAccount, visibleTo, type Viewer } from '../device'
import { readStored } from './accountCopies'
import { writeAllOwnedItems, type GuestStorage, type OwnedBrainItem } from './guestStore'
import { guestCopies } from './localItems'
import { parseThoughtText, type BrainItem } from './model'
import type { ThoughtPost } from './sync'

export function thoughtsNeedingChoice(copies: readonly OwnedBrainItem[]): number {
  return copies.filter((copy) => copy.delivery.status === 'parked').length
}

export function parkedCopies(storage: GuestStorage, viewer: Viewer): OwnedBrainItem[] {
  return guestCopies(storage).filter((copy) => visibleTo(copy.owner, viewer) && copy.delivery.status === 'parked')
}

/** What to show for a parked copy. A conflict keeps the account words beside the device words. */
export function parkedRows(copies: readonly OwnedBrainItem[]): ParkedRow[] {
  return copies
    .filter((copy) => copy.delivery.status === 'parked')
    .map((copy) => ({
      id: copy.item.id,
      deviceText: copy.item.text,
      accountText: copy.delivery.park?.reason === 'changed' ? copy.delivery.park.item.text : null,
      canRetry: copy.delivery.kind === 'create',
    }))
}

export type ParkedRow = {
  id: string
  deviceText: string
  accountText: string | null
  canRetry: boolean
}

export function discardParkedCopy(storage: GuestStorage, userId: string | null, id: string): boolean {
  if (!accountOwner(userId)) return false
  const existing = readStored(storage)
  const next = existing.filter(
    (copy) => !(copy.item.id === id && belongsToAccount(copy.owner, userId) && copy.delivery.status === 'parked'),
  )
  if (next.length === existing.length) return true
  return writeAllOwnedItems(storage, next).ok
}

export function reviseParkedCreate(
  storage: GuestStorage,
  userId: string | null,
  id: string,
  text: string,
): { ok: true } | { ok: false; message: string } {
  const parsed = parseThoughtText(text)
  if (!parsed.ok) return { ok: false, message: parsed.message }
  if (!accountOwner(userId)) return { ok: false, message: t('brainDump.updateKept') }
  const existing = readStored(storage)
  let found = false
  const next = existing.map((copy) => {
    if (!(copy.item.id === id && belongsToAccount(copy.owner, userId) && copy.delivery.status === 'parked' && copy.delivery.kind === 'create')) {
      return copy
    }
    found = true
    return { ...copy, item: { ...copy.item, text: parsed.text } }
  })
  if (!found) return { ok: false, message: t('brainDump.updateKept') }
  if (!writeAllOwnedItems(storage, next).ok) return { ok: false, message: t('brainDump.storeFailed') }
  return { ok: true }
}

export async function retryParkedCreate(
  storage: GuestStorage,
  userId: string | null,
  id: string,
  create: (item: BrainItem) => Promise<ThoughtPost>,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!accountOwner(userId)) return { ok: false, message: t('brainDump.updateKept') }
  const existing = readStored(storage)
  const copy = existing.find(
    (entry) => entry.item.id === id && belongsToAccount(entry.owner, userId) && entry.delivery.status === 'parked' && entry.delivery.kind === 'create',
  )
  if (!copy) return { ok: false, message: t('brainDump.updateKept') }
  const result = await create(copy.item)
  if (!result.ok) return { ok: false, message: t('brainDump.updateKept') }
  const same = result.item.text === copy.item.text && result.item.bucket === copy.item.bucket && result.item.done === copy.item.done
  const next = same
    ? existing.filter((entry) => entry !== copy)
    : existing.map((entry) =>
        entry === copy
          ? {
              ...entry,
              delivery: {
                ...entry.delivery,
                status: 'parked' as const,
                park: { reason: 'changed' as const, item: result.item },
                nextAttemptAt: null,
              },
            }
          : entry,
      )
  if (!writeAllOwnedItems(storage, next).ok) return { ok: false, message: t('brainDump.storeFailed') }
  return { ok: true }
}
