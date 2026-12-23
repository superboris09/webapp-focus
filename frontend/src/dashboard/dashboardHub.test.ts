import { describe, expect, it } from 'vitest'
import { INTRO_GUEST_HREF, INTRO_GUEST_LABEL, INTRO_OPENING_LEAD } from '../public/introCopy'
import { documentTitle } from '../shell/documentTitle'
import {
  FEATURE_MENU,
  INITIAL_FEATURE_ID,
  PERFORMANCE_HREF,
  PERFORMANCE_TITLE,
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
    expect(documentTitle('/notes')).toBe('Notes · Focus')
    expect(documentTitle('/brain-dump')).toBe('Brain dump · Focus')
    expect(documentTitle('/check-in')).toBe('Check-in · Focus')
    expect(documentTitle('/reflection')).toBe('Weekly reflection · Focus')
    expect(documentTitle('/check-in/insights')).toBe('Check-in insights · Focus')
    expect(documentTitle('/notes/d/lecture')).toBe('Notes · Focus')
    expect(documentTitle('/share/n/token')).toBe('Shared note · Focus')
    expect(documentTitle('/performance')).toBe('Performance · Focus')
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
  it('lists Pomodoro first, unlocks Notes, and keeps the other features locked', () => {
    expect(FEATURE_MENU.map((item) => item.id)).toEqual([
      'pomodoro',
      'timetable',
      'study',
      'flashcards',
      'performance',
      'notes',
      'brain-dump',
      'check-in',
      'reflection',
      'quiz',
      'chat',
    ])
    expect(FEATURE_MENU.map((item) => item.label)).toEqual([
      'Pomodoro',
      'Timetable',
      'Study',
      'Flashcards',
      'Performance',
      'Notes',
      'Brain dump',
      'Check-in',
      'Weekly reflection',
      'Quiz',
      'Chat',
    ])
    expect(FEATURE_MENU[0]).toEqual({
      id: 'pomodoro',
      label: POMODORO_TITLE,
      available: true,
      href: POMODORO_HREF,
    })
    expect(FEATURE_MENU.find(item => item.id === 'timetable')).toEqual({ id: 'timetable', label: 'Timetable', available: true, href: TIMETABLE_HREF })
    expect(FEATURE_MENU.find((item) => item.id === 'study')).toEqual({
      id: 'study',
      label: 'Study',
      available: true,
      href: '/study',
    })
    expect(FEATURE_MENU.find((item) => item.id === 'flashcards')).toEqual({
      id: 'flashcards',
      label: 'Flashcards',
      available: true,
      href: '/flashcards',
    })
    expect(FEATURE_MENU.find((item) => item.id === 'performance')).toEqual({
      id: 'performance',
      label: PERFORMANCE_TITLE,
      available: true,
      href: PERFORMANCE_HREF,
    })
    expect(FEATURE_MENU.find((item) => item.id === 'notes')).toEqual({
      id: 'notes',
      label: 'Notes',
      available: true,
      href: '/notes',
    })
    expect(FEATURE_MENU.find((item) => item.id === 'brain-dump')).toEqual({
      id: 'brain-dump',
      label: 'Brain dump',
      available: true,
      href: '/brain-dump',
    })
    expect(applyFeatureInput('brain-dump', { type: 'key', key: 'Enter' })).toEqual({
      focusId: 'brain-dump',
      navigateTo: '/brain-dump',
      soon: false,
    })
    expect(FEATURE_MENU.find((item) => item.id === 'check-in')).toEqual({
      id: 'check-in',
      label: 'Check-in',
      available: true,
      href: '/check-in',
    })
    expect(applyFeatureInput('check-in', { type: 'key', key: 'Enter' })).toEqual({
      focusId: 'check-in',
      navigateTo: '/check-in',
      soon: false,
    })
    expect(FEATURE_MENU.find((item) => item.id === 'reflection')).toEqual({
      id: 'reflection',
      label: 'Weekly reflection',
      available: true,
      href: '/reflection',
    })
    expect(applyFeatureInput('reflection', { type: 'key', key: 'Enter' })).toEqual({
      focusId: 'reflection',
      navigateTo: '/reflection',
      soon: false,
    })
    const locked = ['quiz', 'chat']
    expect(
      FEATURE_MENU.filter((item) => locked.includes(item.id)).every((item) => !item.available && item.href === ''),
    ).toBe(true)
    expect(INITIAL_FEATURE_ID).toBe('pomodoro')
  })

  it('moves focus with the arrow keys and wraps at the ends', () => {
    expect(applyFeatureInput('pomodoro', { type: 'key', key: 'ArrowDown' }).focusId).toBe('timetable')
    expect(applyFeatureInput('timetable', { type: 'key', key: 'ArrowDown' }).focusId).toBe('study')
    expect(applyFeatureInput('study', { type: 'key', key: 'ArrowDown' }).focusId).toBe('flashcards')
    expect(applyFeatureInput('flashcards', { type: 'key', key: 'ArrowDown' }).focusId).toBe('performance')
    expect(applyFeatureInput('notes', { type: 'key', key: 'ArrowUp' }).focusId).toBe('performance')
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
      navigateTo: '/notes',
      soon: false,
    })
    expect(applyFeatureInput('notes', { type: 'key', key: ' ' }).navigateTo).toBe('/notes')
    expect(applyFeatureInput('study', { type: 'key', key: 'Enter' })).toEqual({
      focusId: 'study',
      navigateTo: '/study',
      soon: false,
    })
    expect(applyFeatureInput('flashcards', { type: 'key', key: 'Enter' })).toEqual({
      focusId: 'flashcards',
      navigateTo: '/flashcards',
      soon: false,
    })
    expect(applyFeatureInput('performance', { type: 'key', key: 'Enter' })).toEqual({
      focusId: 'performance',
      navigateTo: '/performance',
      soon: false,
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
    expect(
      heroPan('notes', false, [
        { id: 'pomodoro', label: 'Pomodoro', available: true, href: '/timer' },
        { id: 'timetable', label: 'Timetable', available: false, href: '' },
        { id: 'notes', label: 'Notes', available: true, href: '/notes' },
        { id: 'quiz', label: 'Quiz', available: false, href: '' },
        { id: 'chat', label: 'Chat', available: false, href: '' },
      ]),
    ).toEqual({ x: 0, y: 0 })
    expect(heroPan('performance', false).y).toBeLessThan(heroPan('pomodoro', false).y)
    expect(heroPan('chat', true)).toEqual({ x: 0, y: 0 })
  })
})
