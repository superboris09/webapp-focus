import { isRecord } from '../../modules/module.validation'
import { emptyActivityDocument, type LearningActivityDocument } from './types'
import { parseActivityDocument, parseLegacyBlocks } from './validation'
import { t } from '../../i18n/translate'

/** Pure migration in memory only. No timestamp generation, writes or invented session outcomes. */
export function readActivityDocument(raw: string | null): LearningActivityDocument {
  if (raw === null) return emptyActivityDocument()
  const value: unknown = JSON.parse(raw)
  if (!isRecord(value)) throw new Error(t('timetable.storage.invalidDocument'))
  if (value.version === 3) return parseActivityDocument(value)
  if (value.version !== 1 && value.version !== 2) throw new Error(t('timetable.storage.unknownVersion'))
  const legacy = parseLegacyBlocks(value, value.version)
  const edited = legacy.blocks.filter(block => block.source === 'planner' && block.updatedAt > block.createdAt).map(block => block.id)
  return { ...emptyActivityDocument(), ...legacy, ...(edited.length ? { lockedBlockIds: edited } : {}) }
}
