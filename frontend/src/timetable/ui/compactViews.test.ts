import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import CompactList from './CompactList'
import MissingFeedbackList from '../sessions/MissingFeedbackList'
import { block } from '../planning/engine/fixtures'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Kompakte, zugängliche Listen', () => {
  it('begrenzt die anfängliche Länge, ohne die Quellliste zu verändern oder Einträge unerreichbar zu machen', () => {
    const items = Array.from({ length: 12 }, (_, index) => index + 1)
    const html = renderToStaticMarkup(createElement(CompactList<number>, { items, label: 'Einträgen', renderItem: value => createElement('li', { key: value }, `Eintrag ${value}`) }))
    expect(html.match(/<li>/g)).toHaveLength(5)
    expect(html).toContain('5 von 12 Einträgen')
    expect(html).toContain('Weitere 5 anzeigen')
    expect(html).toContain('Alle anzeigen')
    expect(html).toContain('aria-controls=')
    expect(html).not.toContain('Eintrag 6')
    expect(items).toHaveLength(12)
  })
  it('zeigt bei kurzen Listen keine unnötigen Erweiterungsaktionen', () => {
    const html = renderToStaticMarkup(createElement(CompactList<number>, { items: [1], label: 'Einträgen', renderItem: value => createElement('li', { key: value }, value) }))
    expect(html).not.toContain('Alle anzeigen')
    expect(html).not.toContain('Weitere ')
  })
  it('bietet jede sichtbare Rückmeldung einzeln mit Datum, Uhrzeit, Modul und Status an', () => {
    const blocks = Array.from({ length: 7 }, (_, index) => block(index + 1))
    const onOpen = vi.fn()
    const html = renderToStaticMarkup(createElement(MissingFeedbackList, { blocks, moduleName: () => 'Mathematik', onOpen, disabled: false }))
    expect(html.match(/class="feedback-row"/g)).toHaveLength(5)
    expect(html.match(/>Rückmeldung erfassen<\/button>/g)).toHaveLength(5)
    for (const value of ['Mathematik', 'Geplant:', '09.11.2026', '09:00–10:00', 'Rückmeldung offen', '5 von 7']) expect(html).toContain(value)
    expect(onOpen).not.toHaveBeenCalled()
    expect(html).not.toContain('Alle bestätigen')
  })
  it('zeigt den Editor nur an der ausdrücklich ausgewählten Zeile und bewahrt historische Modulnamen', () => {
    const html = renderToStaticMarkup(createElement(MissingFeedbackList, {
      blocks: [{ ...block(), moduleName: 'Historischer Name' }, block(2)], moduleName: () => 'Neuer Name', onOpen() {}, disabled: true,
      renderEditor: id => id === block(2).id ? createElement('form', { 'aria-label': 'Einzelne Rückmeldung' }) : null,
    }))
    expect(html.match(/<form/g)).toHaveLength(1)
    expect(html).toContain('Historischer Name')
    expect(html).toContain('disabled=""')
  })
  it('erhält Desktop-/Mobilkalender ohne weitere verschachtelte Scrollcontainer', () => {
    const css = readFileSync(new URL('../learning-blocks/calendar.css', import.meta.url), 'utf8')
    expect(css).toContain('.week-scroll.week-expanded { max-height: none; overflow: visible;')
    expect(css).toContain('100svh - var(--header-h, 6rem)')
    expect(css).toContain('.week-matrix-option { display: none; }')
    const learning = readFileSync(new URL('../timetable.css', import.meta.url), 'utf8')
    expect(learning).toContain('.focus-sr-only')
    expect(learning).toContain('.feedback-row { flex-wrap: wrap; }')
  })
})
