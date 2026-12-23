export const LANGUAGES = ['en', 'de'] as const
export type Language = (typeof LANGUAGES)[number]

export const LANGUAGE_KEY = 'focus-language'
export const DEFAULT_LANGUAGE: Language = 'en'

export type PluralForms = {
  one: string
  other: string
}

export type MessageValue = string | PluralForms | MessageTree

export type MessageTree = {
  readonly [key: string]: MessageValue
}

export type TranslateParams = Record<string, string | number>

export type WidenMessages<T> = T extends string
  ? string
  : T extends PluralForms
    ? PluralForms
    : { [K in keyof T]: WidenMessages<T[K]> }

export function isLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'de'
}

export function isPluralForms(value: unknown): value is PluralForms {
  return (
    typeof value === 'object' &&
    value !== null &&
    'one' in value &&
    'other' in value &&
    typeof (value as PluralForms).one === 'string' &&
    typeof (value as PluralForms).other === 'string'
  )
}
