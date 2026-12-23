import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import ProgressPage from './ProgressPage'
import { MemoryRouter } from 'react-router-dom'
import { resetLanguageForTests } from '../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

const state = vi.hoisted(() => ({ navigate: vi.fn(), changeWeek: vi.fn(), openCalendar: null as null | ((week: string) => void), view: '' }))
vi.mock('react-router-dom', async original => ({ ...await original<typeof import('react-router-dom')>(), useNavigate: () => state.navigate }))
vi.mock('./planning/WeeklyPlanPreviewProvider', () => ({ useWeeklyPlanPreview: () => ({ week: '2026-11-02', today: '2026-11-09', changeWeek: state.changeWeek, timeZone: 'Europe/Berlin' }) }))
vi.mock('./sessions/SessionHistory', () => ({ default: () => createElement('p', null, 'HISTORY_VIEW') }))
vi.mock('./review/WeeklyReview', () => ({ default: (props: { onOpenCalendar: (week: string) => void; view: string }) => { state.openCalendar = props.onOpenCalendar; state.view = props.view; return createElement('p', null, 'REVIEW_COMPONENT') } }))

describe('Rückblick führt zur richtigen Kalenderwoche', () => {
  it.each(['overview', 'feedback', 'review', 'history'])('macht %s als eigene Ansicht mit nativer Navigation erreichbar', view => {
    const html = renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [`/timetable/progress?view=${view}`] }, createElement(ProgressPage)))
    expect(html).toContain('aria-label="Fortschrittsansichten"')
    expect(html.match(/aria-current="page"/g)).toHaveLength(1)
    for (const target of ['overview', 'feedback', 'review', 'history']) expect(html).toContain(`/timetable/progress?view=${target}`)
    if (view === 'history') { expect(html).toContain('HISTORY_VIEW'); expect(html).not.toContain('REVIEW_COMPONENT') }
    else { expect(html).not.toContain('HISTORY_VIEW'); expect(state.view).toBe(view) }
    if (view === 'feedback' || view === 'history') expect(html).not.toContain('aria-label="Auswertungswoche"')
  })
  it('wechselt Woche UND Route, statt nur den Rückblick umzublättern', () => {
    renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ProgressPage)))
    state.openCalendar!('2026-11-09')
    expect(state.changeWeek).toHaveBeenCalledWith('2026-11-09')
    expect(state.navigate).toHaveBeenCalledWith('/timetable/calendar')
    expect(state.changeWeek.mock.invocationCallOrder[0]).toBeLessThan(state.navigate.mock.invocationCallOrder[0])
  })
})
