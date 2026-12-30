import { learningJson, LearningSyncError } from '../learning-sync/http'
import { emptyOrganizer, parseOrganizer, type OrganizerDocument } from './organizer'
import { OrganizerRepository } from './organizer.repository'
import { t } from '../i18n/translate'

export type OrganizerStore = {
  load(): Promise<OrganizerDocument>
  save(candidate: OrganizerDocument, expected: OrganizerDocument): Promise<OrganizerDocument>
}

export class LocalOrganizerStore implements OrganizerStore {
  private readonly repository: OrganizerRepository

  constructor(repository = new OrganizerRepository()) {
    this.repository = repository
  }

  async load(): Promise<OrganizerDocument> {
    return this.repository.load()
  }

  async save(candidate: OrganizerDocument, expected: OrganizerDocument): Promise<OrganizerDocument> {
    return this.repository.save(candidate, expected)
  }
}

export class AccountOrganizerStore implements OrganizerStore {
  async load(): Promise<OrganizerDocument> {
    const body = await learningJson<unknown>('/api/study-organizer')
    if (body && typeof body === 'object' && 'revision' in body && (body as { revision: unknown }).revision === 0) {
      return emptyOrganizer()
    }
    return parseOrganizer(body)
  }

  async save(candidate: OrganizerDocument, expected: OrganizerDocument): Promise<OrganizerDocument> {
    const current = await this.load()
    if (JSON.stringify(current) !== JSON.stringify(expected)) throw new Error(t('study.errorStorageChanged'))
    const next = parseOrganizer({ ...candidate, version: 2, revision: current.revision + 1 })
    try {
      return parseOrganizer(
        await learningJson<unknown>('/api/study-organizer', {
          method: 'PUT',
          body: { expectedRevision: current.revision, document: next },
        }),
      )
    } catch (cause) {
      if (cause instanceof LearningSyncError && cause.status === 409) throw new Error(t('study.errorStorageChanged'))
      throw cause
    }
  }
}
