import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import TodayPage, { todayOverview } from './TodayPage'
import { block, session, allocation } from './sessions/fixtures'
import { planAdaptiveWeek } from './planning/adaptive/engine'
import { fixture } from './planning/engine/fixtures'
import type { AdaptivePlan } from './planning/adaptive/types'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { resetLanguageForTests } from '../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

const state = vi.hoisted(() => ({ document: { blocks: [], sessions: [] } as { blocks: unknown[]; sessions: unknown[]; updatedAt?: string }, relevant: false, analysis: null as AdaptivePlan | null }))
vi.mock('./sessions/useSessionActivities', () => ({ useSessionActivities: () => ({ document: state.document, hasLoaded: true }), useSessionInstant: () => '2026-11-09T08:30:00.000Z', browserTimeZone: () => 'Europe/Berlin' }))
vi.mock('../modules/useModules', () => ({ useModules: () => ({ modules: [{ id: '00000000-0000-4000-8000-000000000001', name: 'Mathematik' }] }) }))
vi.mock('./planning/WeeklyPlanPreviewProvider', () => ({ useWeeklyPlanPreview: () => ({ today: '2026-11-09', timeZone: 'Europe/Berlin', changeWeek: vi.fn() }) }))
vi.mock('./planning/adaptive/useAdaptiveReschedule', () => ({ useAdaptiveReschedule: () => ({ relevant: state.relevant, analysis: state.analysis }) }))
const now = '2026-11-09T08:30:00.000Z'
const overview = (blocks = [block()], sessions: ReturnType<typeof session>[] = []) => todayOverview(blocks, sessions, '2026-11-09', now, 'Europe/Berlin')
const render = () => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(TodayPage)))

describe('Heute', () => {
  it('zeigt eine neue Rückmeldung sofort, auch wenn sie neuer als der Minuten-Zeitgeber ist', () => {
    const saved = session('completed')
    saved.createdAt = saved.updatedAt = '2026-11-09T08:30:30.000Z'
    state.document = { blocks: [block()], sessions: [saved], updatedAt: saved.updatedAt }; state.relevant = false; state.analysis = null
    const html = render()
    expect(html).toContain('Abgeschlossen')
    expect(html).toContain('40 Minuten')
    expect(html).not.toContain('Zeitangaben prüfen')
  })
  it('unterscheidet laufende, geplante und fehlende Rückmeldungen', () => {
    expect(overview().today[0].status).toBe('in-progress')
    const data = overview([block(1, { startTime: '07:00', endTime: '08:00' }), block(2, { startTime: '11:00', endTime: '12:00' })])
    expect(data.missing).toHaveLength(1)
    expect(data.next?.block.id).toBe(block(2).id)
  })
  it('zählt nur tatsächliche Minuten des Tages und berücksichtigt Rückmeldungen', () => {
    const saved = session('partial')
    saved.createdAt = saved.updatedAt = now
    saved.allocations = [allocation(), allocation(2, { date: '2026-11-08', minutes: 80 })]
    const data = overview([block()], [saved])
    expect(data.minutes).toBe(40)
    expect(data.today[0].status).toBe('partial')
    expect(data.next).toBeUndefined()
    expect(data.missing).toHaveLength(0)
  })
  it('zeigt einen Leerzustand mit einer direkten Planungsaktion', () => {
    state.document = { blocks: [], sessions: [] }; state.relevant = false
    const html = render()
    expect(html).toContain('Heute sind keine Lernblöcke geplant')
    expect(html).toContain('href="/timetable/calendar"')
    expect(html).not.toContain('Deine Lernhistorie')
  })
  it('zeigt Status, Lernziel und Rückmeldung sowie adaptive Hinweise ohne doppelte Kalender', () => {
    state.document = { blocks: [block()], sessions: [] }; state.relevant = true
    state.analysis = planAdaptiveWeek({ ...fixture(), existingBlocks: [block()], sessions: [session('skipped')], planningInstant: '2026-11-11T12:00:00.000Z' })
    const html = render()
    for (const text of ['Mathematik', 'Laufend', 'Manuell erhalten', 'Rückmeldung erfassen', 'Plananpassung prüfen', 'href="/timer"']) expect(html).toContain(text)
    expect(html).not.toContain('Wochenrückblick')
    expect(html.indexOf('class="today-next"')).toBeLessThan(html.indexOf('class="today-notice"'))
  })
  it('verändert bestehende Daten beim Ableiten der Übersicht nicht', () => {
    const blocks = [block()]; const before = JSON.stringify(blocks)
    overview(blocks)
    expect(JSON.stringify(blocks)).toBe(before)
  })
})
