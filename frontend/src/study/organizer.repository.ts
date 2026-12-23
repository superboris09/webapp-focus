import { t } from '../i18n/translate'
import { emptyOrganizer, parseOrganizer, type OrganizerDocument } from './organizer'

export const ORGANIZER_STORAGE_KEY = 'focus.study.organizer'
type OrganizerStorage = Pick<Storage, 'getItem' | 'setItem'>
/** Own namespace. Reads never migrate/write; unknown versions and stale sources block writes. */
export class OrganizerRepository {
  private readonly providedStorage: OrganizerStorage | undefined
  constructor(storage?: OrganizerStorage) { this.providedStorage = storage }
  private get storage(): OrganizerStorage { return this.providedStorage ?? globalThis.localStorage }
  load(): OrganizerDocument {
    const raw = this.storage.getItem(ORGANIZER_STORAGE_KEY)
    return raw === null ? emptyOrganizer() : parseOrganizer(JSON.parse(raw))
  }
  save(candidate: OrganizerDocument, expected: OrganizerDocument): OrganizerDocument {
    const raw = this.storage.getItem(ORGANIZER_STORAGE_KEY)
    const current = raw === null ? emptyOrganizer() : parseOrganizer(JSON.parse(raw))
    if (JSON.stringify(current) !== JSON.stringify(expected)) throw new Error(t('study.errorStorageChanged'))
    if (current.revision === Number.MAX_SAFE_INTEGER) throw new Error(t('study.errorRevisionMax'))
    // V1 is read without migration writes. V2 also prevents old 1.1 tabs from silently stripping the new fields.
    const next = parseOrganizer({ ...candidate, version: 2, revision: current.revision + 1 })
    if (this.storage.getItem(ORGANIZER_STORAGE_KEY) !== raw) throw new Error(t('study.errorParallel'))
    this.storage.setItem(ORGANIZER_STORAGE_KEY, JSON.stringify(next))
    return next
  }
}
