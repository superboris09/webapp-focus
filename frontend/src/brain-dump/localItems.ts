import { visibleTo, type Viewer } from '../device'
import { readOwnedItems, type GuestStorage, type OwnedBrainItem } from './guestStore'
import { GUEST_STORAGE_KEY, type BrainItem } from './model'

export function guestItems(storage: GuestStorage, viewer?: Viewer): BrainItem[] {
  try {
    const owned = readOwnedItems(storage.getItem(GUEST_STORAGE_KEY))
    if (viewer === undefined) return owned.map((entry) => entry.item)
    return owned.filter((entry) => visibleTo(entry.owner, viewer)).map((entry) => entry.item)
  } catch {
    return []
  }
}

export function guestCopies(storage: GuestStorage): OwnedBrainItem[] {
  try {
    return readOwnedItems(storage.getItem(GUEST_STORAGE_KEY))
  } catch {
    return []
  }
}
