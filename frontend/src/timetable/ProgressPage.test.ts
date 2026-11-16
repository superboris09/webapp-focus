import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import ProgressPage from './ProgressPage'

const state = vi.hoisted(() => ({ navigate: vi.fn(), changeWeek: vi.fn(), openCalendar: null as null | ((week: string) => void) }))
vi.mock('react-router-dom', async original => ({ ...await original<typeof import('react-router-dom')>(), useNavigate: () => state.navigate }))
vi.mock('./planning/WeeklyPlanPreviewProvider', () => ({ useWeeklyPlanPreview: () => ({ week: '2026-11-02', today: '2026-11-09', changeWeek: state.changeWeek, timeZone: 'Europe/Berlin' }) }))
vi.mock('./sessions/SessionHistory', () => ({ default: () => null }))
vi.mock('./review/WeeklyReview', () => ({ default: (props: { onOpenCalendar: (week: string) => void }) => { state.openCalendar = props.onOpenCalendar; return null } }))

describe('Rückblick führt zur richtigen Kalenderwoche', () => {
  it('wechselt Woche UND Route, statt nur den Rückblick umzublättern', () => {
    renderToStaticMarkup(createElement(ProgressPage))
    state.openCalendar!('2026-11-09')
    expect(state.changeWeek).toHaveBeenCalledWith('2026-11-09')
    expect(state.navigate).toHaveBeenCalledWith('/timetable/calendar')
    expect(state.changeWeek.mock.invocationCallOrder[0]).toBeLessThan(state.navigate.mock.invocationCallOrder[0])
  })
})
