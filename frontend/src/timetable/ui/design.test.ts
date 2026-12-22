import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import FeedbackMessage from './FeedbackMessage'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

const shell = readFileSync(new URL('../../shell/styles.css', import.meta.url), 'utf8')
const learning = readFileSync(new URL('../timetable.css', import.meta.url), 'utf8')
const preview = readFileSync(new URL('../planning/preview.css', import.meta.url), 'utf8')
function palette(dark: boolean) {
  const content = dark ? shell.slice(shell.indexOf("html[data-theme='dark']")) : shell
  return Object.fromEntries([...content.slice(0, content.indexOf('}')).matchAll(/--([a-z-]+):\s*(#[a-f0-9]{6})/g)].map(match => [match[1], match[2]]))
}
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(index => {
    const channel = parseInt(hex.slice(index, index + 2), 16) / 255
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4
  })
  return r * .2126 + g * .7152 + b * .0722
}
function contrast(a: string, b: string) {
  const light = luminance(a), dark = luminance(b)
  return (Math.max(light, dark) + .05) / (Math.min(light, dark) + .05)
}

describe('Gemeinsame UX-Regeln und Grundkontraste', () => {
  it.each([false, true])('bewahrt Text-/Hinweis-/Linkkontraste im dunklen Modus %s', dark => {
    const colors = palette(dark)
    for (const background of ['paper', 'paper-raised', 'moss-wash', 'clay-wash']) {
      for (const foreground of ['ink', 'ink-soft', 'clay']) expect(contrast(colors[foreground], colors[background]), `${foreground}/${background}`).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrast(colors['ink-soft'], colors.paper)).toBeGreaterThanOrEqual(3)
  })
  it.each(['info', 'warning', 'error', 'success'] as const)('meldet %s mit Text und passenden Live-Semantiken', kind => {
    const html = renderToStaticMarkup(createElement(FeedbackMessage, { kind, title: 'Dein Lernplan', children: 'Die Eingaben bleiben erhalten.' }))
    expect(html).toContain('Dein Lernplan'); expect(html).toContain('Die Eingaben bleiben erhalten.')
    if (kind === 'error') expect(html).toContain('role="alert"')
    else if (kind === 'success') expect(html).toContain('role="status"')
    else expect(html).not.toContain('role="alert"')
  })
  it('hält Fokus und Touchflächen sichtbar und begrenzt mobile Regeln auf den Lernbereich', () => {
    expect(learning).toContain('min-height: 44px')
    expect(learning).toContain('.focus-skip-link:focus')
    expect(learning).toContain('outline: 3px solid var(--moss)')
    expect(learning).toContain('.learning-shell .header-nav')
    expect(learning).toContain('.learning-shell .site-header { min-height: 0; }')
    expect(learning).toContain('.timetable-page.module-area .planning-save-actions { position: static; }')
    expect(learning).toContain('@media (forced-colors: active)')
  })
  it('zeigt Tabellen mobil mit Feldnamen ohne horizontalen Scrollbereich', () => {
    const mobile = preview.slice(preview.indexOf('/* Keep one semantic table'))
    expect(mobile).toContain('overflow: visible')
    expect(mobile).toContain('content: attr(data-label)')
    expect(mobile).toContain('minmax(0, 1fr) minmax(0, 1fr)')
    expect(mobile).toContain('clip-path: inset(50%)')
  })
})
