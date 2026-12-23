// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import WeekNavigation, { adjacentWeek, selectedCalendarDay } from './WeekNavigation'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

function renderNav(props: { week: string; today: string; onWeekChange: (week: string) => void; disabled?: boolean }) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  act(() => { root.render(createElement(WeekNavigation, props)) })
  return {
    buttons: [...container.querySelectorAll('button')],
    cleanup() {
      act(() => { root.unmount() })
      container.remove()
    },
  }
}

describe('Kalendernavigation auf Desktop und Smartphone', () => {
  it('wechselt über die realen Navigationselemente vor, zurück und zur aktuellen Woche', () => {
    const onWeekChange = vi.fn()
    const nav = renderNav({ week: '2026-12-28', today: '2027-01-12', onWeekChange })
    for (const button of nav.buttons) act(() => { button.click() })
    expect(onWeekChange.mock.calls).toEqual([['2026-12-21'], ['2027-01-11'], ['2027-01-04']])
    nav.cleanup()
  })
  it('schützt offene Eingaben vor versehentlichen Wochenwechseln', () => {
    const onWeekChange = vi.fn()
    const nav = renderNav({ week: '2026-11-09', today: '2026-11-11', onWeekChange, disabled: true })
    for (const button of nav.buttons) { expect(button.disabled).toBe(true); act(() => { button.click() }) }
    expect(onWeekChange).not.toHaveBeenCalled()
    nav.cleanup()
  })
  it('beachtet Datumsgrenzen und liefert native Buttons mit verständlichen Namen', () => {
    expect(adjacentWeek('9999-12-27', 7)).toBeNull()
    const html = renderToStaticMarkup(createElement(WeekNavigation, { week: '2026-11-09', today: '2026-11-11', onWeekChange() {} }))
    expect(html).toContain('aria-label="Kalenderwoche"')
    expect(html.match(/type="button"/g)).toHaveLength(3)
    expect(html).toContain('Aktuelle Woche')
  })
  it('zeigt mobil heute, den gewählten Tag oder bei fremden Wochen den Montag', () => {
    expect(selectedCalendarDay('2026-11-09', '2026-11-11', '2026-11-12')).toBe('2026-11-12')
    expect(selectedCalendarDay('2026-11-09', '2026-11-11', '2026-11-01')).toBe('2026-11-11')
    expect(selectedCalendarDay('2026-11-16', '2026-11-11', '2026-11-12')).toBe('2026-11-16')
  })
  it('behält die Desktopmatrix und blendet mobil nur die gewählte Tagesliste ein', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'calendar.css'), 'utf8')
    expect(css).toContain('grid-template-columns: 3.5rem repeat(7, minmax(0, 1fr))')
    const mobile = css.slice(css.indexOf('/* Mobile:'))
    expect(mobile).toContain('@media (max-width: 50rem)')
    expect(mobile).toContain(".week-day[data-selected='false'] { display: none; }")
    expect(mobile).toContain('grid-template-columns: repeat(4, minmax(0, 1fr))')
    expect(css).toContain('white-space: normal; overflow-wrap: anywhere')
  })
})
