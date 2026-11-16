import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import WeekNavigation, { adjacentWeek, selectedCalendarDay } from './WeekNavigation'

describe('Kalendernavigation auf Desktop und Smartphone', () => {
  it('wechselt über die realen Navigationselemente vor, zurück und zur aktuellen Woche', () => {
    const onWeekChange = vi.fn()
    const nav = WeekNavigation({ week: '2026-12-28', today: '2027-01-12', onWeekChange })
    for (const button of nav.props.children) button.props.onClick()
    expect(onWeekChange.mock.calls).toEqual([['2026-12-21'], ['2027-01-11'], ['2027-01-04']])
  })
  it('schützt offene Eingaben vor versehentlichen Wochenwechseln', () => {
    const onWeekChange = vi.fn()
    const nav = WeekNavigation({ week: '2026-11-09', today: '2026-11-11', onWeekChange, disabled: true })
    for (const button of nav.props.children) { expect(button.props.disabled).toBe(true); button.props.onClick() }
    expect(onWeekChange).not.toHaveBeenCalled()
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
    const css = readFileSync(new URL('./calendar.css', import.meta.url), 'utf8')
    expect(css).toContain('grid-template-columns: 3.5rem repeat(7, minmax(0, 1fr))')
    const mobile = css.slice(css.indexOf('/* Mobile:'))
    expect(mobile).toContain('@media (max-width: 50rem)')
    expect(mobile).toContain(".week-day[data-selected='false'] { display: none; }")
    expect(mobile).toContain('grid-template-columns: repeat(4, minmax(0, 1fr))')
    expect(css).toContain('white-space: normal; overflow-wrap: anywhere')
  })
})
