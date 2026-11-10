import { describe, expect, it } from 'vitest'
import { INTRO_GUEST_HREF, INTRO_GUEST_LABEL, INTRO_OPENING_LEAD } from '../public/introCopy'
import { documentTitle } from '../shell/documentTitle'
import {
  FEATURE_MENU,
  INITIAL_FEATURE_ID,
  POMODORO_ACTION,
  POMODORO_HREF,
  POMODORO_TITLE,
  applyFeatureInput,
  heroPan,
  puppySchedule,
  featureAction,
  TIMETABLE_HREF,
} from './dashboardHub'

describe('dashboard access', () => {
  it('names the dashboard and keeps the timer public', () => {
    expect(documentTitle('/dashboard')).toBe('Dashboard · Focus')
    expect(documentTitle('/timer')).toBe('Timer · Focus')
    expect(POMODORO_HREF).toBe('/timer')
    expect(POMODORO_TITLE).toBe('Pomodoro')
    expect(POMODORO_ACTION).toBe('Open timer')
  })

  it('points the intro at the dashboard and drops the account-only claim', () => {
    expect(INTRO_OPENING_LEAD).toBe('The timer is open without an account.')
    expect(INTRO_OPENING_LEAD.toLowerCase()).not.toContain('after you have an account')
    expect(INTRO_OPENING_LEAD.toLowerCase()).not.toContain('calendar')
    expect(INTRO_GUEST_HREF).toBe('/dashboard')
    expect(INTRO_GUEST_LABEL).toBe('Continue without an account')
  })
})

describe('feature menu', () => {
  it('opens Timetable with Enter or Space and names its screenreader action', () => {
    const timetable = FEATURE_MENU.find(item => item.id === 'timetable')!
    for (const key of ['Enter', ' ']) {
      expect(applyFeatureInput('timetable', { type: 'key', key })).toEqual({
        focusId: 'timetable', navigateTo: '/timetable', soon: false,
      })
    }
    expect(featureAction(timetable)).toBe('Open Timetable')
    expect(featureAction(FEATURE_MENU[0])).toBe('Open timer')
  })
  it('lists Pomodoro first, enables Timetable and keeps the other features locked', () => {
    expect(FEATURE_MENU.map((item) => item.id)).toEqual(['pomodoro', 'timetable', 'notes', 'quiz', 'chat'])
    expect(FEATURE_MENU.map((item) => item.label)).toEqual(['Pomodoro', 'Timetable', 'Notes', 'Quiz', 'Chat'])
    expect(FEATURE_MENU[0]).toEqual({
      id: 'pomodoro',
      label: POMODORO_TITLE,
      available: true,
      href: POMODORO_HREF,
    })
    expect(FEATURE_MENU.find(item => item.id === 'timetable')).toEqual({
      id: 'timetable', label: 'Timetable', available: true, href: TIMETABLE_HREF,
    })
    expect(FEATURE_MENU.filter((item) => !['pomodoro', 'timetable'].includes(item.id)).every((item) => !item.available)).toBe(true)
    expect(INITIAL_FEATURE_ID).toBe('pomodoro')
  })

  it('moves focus with the arrow keys and wraps at the ends', () => {
    expect(applyFeatureInput('pomodoro', { type: 'key', key: 'ArrowDown' }).focusId).toBe('timetable')
    expect(applyFeatureInput('notes', { type: 'key', key: 'ArrowUp' }).focusId).toBe('timetable')
    expect(applyFeatureInput('chat', { type: 'key', key: 'ArrowDown' })).toEqual({
      focusId: 'pomodoro',
      navigateTo: null,
      soon: false,
    })
    expect(applyFeatureInput('pomodoro', { type: 'key', key: 'ArrowUp' })).toEqual({
      focusId: 'chat',
      navigateTo: null,
      soon: false,
    })
  })

  it('moves focus on hover without opening the row', () => {
    expect(applyFeatureInput('pomodoro', { type: 'hover', id: 'quiz' })).toEqual({
      focusId: 'quiz',
      navigateTo: null,
      soon: false,
    })
    expect(applyFeatureInput('chat', { type: 'hover', id: 'timetable' }).focusId).toBe('timetable')
    expect(applyFeatureInput('pomodoro', { type: 'hover', id: 'missing' }).focusId).toBe('pomodoro')
  })

  it('opens Pomodoro and only shows soon for a locked row', () => {
    expect(applyFeatureInput(INITIAL_FEATURE_ID, { type: 'key', key: 'Enter' })).toEqual({
      focusId: 'pomodoro',
      navigateTo: '/timer',
      soon: false,
    })
    expect(applyFeatureInput('pomodoro', { type: 'key', key: ' ' }).navigateTo).toBe('/timer')

    const hovered = applyFeatureInput('pomodoro', { type: 'hover', id: 'notes' })
    expect(applyFeatureInput(hovered.focusId, { type: 'key', key: 'Enter' })).toEqual({
      focusId: 'notes',
      navigateTo: null,
      soon: true,
    })
    expect(applyFeatureInput('quiz', { type: 'key', key: ' ' })).toEqual({
      focusId: 'quiz',
      navigateTo: null,
      soon: true,
    })
    expect(
      applyFeatureInput('timetable', { type: 'key', key: 'Enter' }, [
        { id: 'timetable', label: 'Timetable', available: false, href: '/timetable' },
      ]),
    ).toEqual({ focusId: 'timetable', navigateTo: null, soon: true })
  })

  it('glances, tracks, then hops, and skips that motion when reduced', () => {
    expect(puppySchedule(false)).toEqual([
      { beat: 'glance', at: 0 },
      { beat: 'track', at: 500 },
      { beat: 'hop', at: 960 },
    ])
    expect(puppySchedule(true)).toEqual([{ beat: 'track', at: 0 }])
    expect(puppySchedule(false).every((step, index, steps) => index === 0 || step.at > steps[index - 1].at)).toBe(
      true,
    )
  })

  it('shifts the portrait toward the focused row and holds still when reduced', () => {
    const top = heroPan('pomodoro', false)
    const bottom = heroPan('chat', false)
    expect(top.y).toBeGreaterThan(0)
    expect(bottom.y).toBeLessThan(0)
    expect(bottom.x).toBeGreaterThan(top.x)
    expect(heroPan('notes', false)).toEqual({ x: 0, y: 0 })
    expect(heroPan('chat', true)).toEqual({ x: 0, y: 0 })
  })
})
