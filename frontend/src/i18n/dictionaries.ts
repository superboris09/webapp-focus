import { de } from './de'
import { en } from './en'
import type { Language, MessageTree } from './types'

export const dictionaries: Record<Language, MessageTree> = {
  en,
  de,
}
