import { modules as enModules } from '../i18n/en/modules.ts'
import { modules as deModules } from '../i18n/de/modules.ts'
import { DEFAULT_LANGUAGE, LANGUAGE_KEY, isLanguage, type Language } from '../i18n/types.ts'

type Tree = Record<string, unknown>

function language(): Language {
  const live = (globalThis as { __focusLanguage?: Language }).__focusLanguage
  if (isLanguage(live)) return live
  try {
    const saved = globalThis.localStorage?.getItem(LANGUAGE_KEY)
    if (isLanguage(saved)) return saved
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_LANGUAGE
}

function lookup(tree: Tree, key: string): unknown {
  return key.split('.').reduce<unknown>((current, part) => {
    if (typeof current !== 'object' || current === null) return undefined
    return (current as Record<string, unknown>)[part]
  }, tree)
}

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : match,
  )
}

/** Node-test-safe translator for module files imported by `node --test`. */
export function mt(key: string, params?: Record<string, string | number>): string {
  const path = key.startsWith('modules.') ? key.slice('modules.'.length) : key
  const lang = language()
  const value = lookup((lang === 'de' ? deModules : enModules) as unknown as Tree, path) ?? lookup(enModules as unknown as Tree, path)
  if (typeof value === 'string') return interpolate(value, params)
  if (value && typeof value === 'object' && 'one' in value && 'other' in value) {
    const count = Number(params?.count)
    const form = count === 1 ? (value as { one: string }).one : (value as { other: string }).other
    return interpolate(form, params)
  }
  return key
}
