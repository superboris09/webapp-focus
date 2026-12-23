import { dictionaries } from './dictionaries'
import { getLanguage, localeFor } from './language'
import {
  isPluralForms,
  type Language,
  type MessageTree,
  type MessageValue,
  type TranslateParams,
} from './types'

export type MessageKey = string

function lookup(tree: MessageTree, key: string): MessageValue | undefined {
  const parts = key.split('.')
  let current: MessageValue | MessageTree | undefined = tree
  for (const part of parts) {
    if (typeof current !== 'object' || current === null || isPluralForms(current)) return undefined
    current = (current as MessageTree)[part]
  }
  return current as MessageValue | undefined
}

export function interpolate(template: string, params?: TranslateParams): string {
  if (!params) return template
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, name: string) => {
    if (!Object.hasOwn(params, name)) return match
    return String(params[name])
  })
}

export function translate(
  key: MessageKey,
  params?: TranslateParams,
  language: Language = getLanguage(),
): string {
  const value = lookup(dictionaries[language], key) ?? lookup(dictionaries.en, key)
  if (typeof value === 'string') return interpolate(value, params)
  if (isPluralForms(value)) {
    const count = typeof params?.count === 'number' ? params.count : Number(params?.count)
    const rule = new Intl.PluralRules(localeFor(language)).select(Number.isFinite(count) ? count : 0)
    const form = rule === 'one' ? value.one : value.other
    return interpolate(form, params)
  }
  return key
}

export function t(key: MessageKey, params?: TranslateParams): string {
  return translate(key, params)
}

export function flattenMessages(
  tree: MessageTree,
  prefix = '',
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') {
      out[path] = value
    } else if (isPluralForms(value)) {
      out[`${path}.one`] = value.one
      out[`${path}.other`] = value.other
    } else {
      Object.assign(out, flattenMessages(value, path))
    }
  }
  return out
}

export function messageKeys(tree: MessageTree): string[] {
  return Object.keys(flattenMessages(tree)).sort()
}
