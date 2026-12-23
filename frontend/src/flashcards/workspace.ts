import { inspectBackup, verifyImages, type BackupPreview, type MobileBackup } from './preview'
import { inspectBackup as validateMobile } from './mobile/parse-backup'
import { materialize, type Asset } from './management'
import type { LearningDeck } from './learning'
import { t } from '../i18n/translate'

export const WORKSPACE_STORES = ['archives', 'imports', 'moduleLinks', 'learning', 'learningCounters', 'assets', 'safetySnapshots', 'workspaces'] as const
export async function workspaceDigest(stores: unknown) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(stores)))
  return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}
export async function inspectWorkspace(source: string) {
  if (new TextEncoder().encode(source).byteLength > 512 * 1024 * 1024) throw new Error(t('flashcards.workspace.tooLarge'))
  let value: unknown
  try { value = JSON.parse(source) } catch { throw new Error(t('flashcards.workspace.invalidJson')) }
  const root = value as { format?: string; version?: number; stores?: Record<string, Record<string, unknown>[]>; digest?: string }
  if (!root || root.format !== 'focus-flashcards-workspace' || root.version !== 1 || !root.stores) throw new Error(t('flashcards.workspace.unknownFormat'))
  const stores = root.stores
  if (Object.keys(stores).length !== WORKSPACE_STORES.length || WORKSPACE_STORES.some(name => !Array.isArray(stores[name]) || stores[name].some(row => !row || typeof row !== 'object' || Array.isArray(row)))) throw new Error(t('flashcards.workspace.incompleteTables'))
  const digest = await workspaceDigest(stores)
  if (root.digest !== digest) throw new Error(t('flashcards.workspace.checksum'))
  const archives = stores.archives as unknown as BackupPreview[]
  const ids = new Set(archives.map(row => row.fingerprint))
  if (ids.size !== archives.length || stores.imports.length !== archives.length) throw new Error(t('flashcards.workspace.inconsistentImports'))
  for (const archive of archives) {
    const parsed = await inspectBackup(archive.filename, archive.source)
    if (parsed.fingerprint !== archive.fingerprint || JSON.stringify(parsed.backup) !== JSON.stringify(archive.backup)) throw new Error(t('flashcards.workspace.archiveChanged'))
    if (!stores.imports.some(row => row.id === archive.fingerprint && Array.isArray(row.decks))) throw new Error(t('flashcards.workspace.missingManifest'))
    await verifyImages(parsed.backup)
    const states = stores.learning.filter(row => row.importId === archive.fingerprint) as unknown as LearningDeck[]
    for (const state of states) {
      if (!Number.isSafeInteger(state.revision) || state.revision < 0 || !state.base || !Array.isArray(state.base.cards) || !Array.isArray(state.base.schedules) || !Array.isArray(state.base.reviews) || !Array.isArray(state.base.sessions) || !Array.isArray(state.updates) || !Array.isArray(state.reviews) || !Array.isArray(state.sessions)) throw new Error(t('flashcards.workspace.damagedState'))
      if (!archive.backup.decks.some(deck => deck.id === state.deckId)) throw new Error(t('flashcards.workspace.missingDeck'))
      if (state.visit && (!Array.isArray(state.visit.focusIds) || !Array.isArray(state.visit.failures) || !Array.isArray(state.visit.seenIds) || !['question','introduce','revealed'].includes(state.visit.phase) || !['active','paused'].includes(state.visit.status))) throw new Error(t('flashcards.workspace.damagedVisit'))
    }
    const assets = stores.assets.filter(row => row.importId === archive.fingerprint) as unknown as Asset[]
    const current: MobileBackup = materialize(parsed.backup, states, assets)
    const valid = validateMobile(current)
    if (!valid.ok) throw new Error(valid.problems.join('\n'))
    await verifyImages({ media: assets })
    const counters = stores.learningCounters.find(row => row.importId === archive.fingerprint)
    const reviewMax = [...parsed.backup.reviews, ...states.flatMap(state => state.reviews)].reduce((max, row) => Math.max(max, row.id), 0)
    const sessionMax = [...parsed.backup.studySessions, ...states.flatMap(state => state.sessions)].reduce((max, row) => Math.max(max, row.id), 0)
    const cardMax = [...parsed.backup.cards, ...states.flatMap(state => state.addedCards ?? [])].reduce((max,row) => Math.max(max,row.id),0)
    const mediaMax = [...parsed.backup.media,...assets].reduce((max,row) => Math.max(max,row.id),0)
    if ((states.some(state => state.reviews.length || state.addedCards?.length) && !counters) || counters && (
      !Number.isSafeInteger(counters.reviewId) || !Number.isSafeInteger(counters.sessionId)
      || Number(counters.reviewId) < reviewMax || Number(counters.sessionId) < sessionMax
      || counters.cardId !== undefined && (!Number.isSafeInteger(counters.cardId) || Number(counters.cardId) < cardMax)
      || counters.mediaId !== undefined && (!Number.isSafeInteger(counters.mediaId) || Number(counters.mediaId) < mediaMax)
    )) throw new Error(t('flashcards.workspace.inconsistentIds'))
  }
  for (const name of WORKSPACE_STORES.filter(name => !['archives','imports'].includes(name))) for (const row of stores[name]) {
    if (!ids.has(String(row.importId))) throw new Error(t('flashcards.workspace.missingImport'))
  }
  return { stores, digest, importCount: archives.length, cardCount: archives.reduce((count, archive) => count + archive.backup.cards.length, 0) }
}
