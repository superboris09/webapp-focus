import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { fixture, block, module } from '../engine/fixtures'
import { now, session } from '../../sessions/fixtures'
import { planAdaptiveWeek } from './engine'
import { adaptiveNotice } from './notice'
import AdaptivePanel from './AdaptivePanel'
import { resetLanguageForTests } from '../../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

function analyze(target = 120, available = true, sessions = [session('skipped')]) {
  const input = fixture()
  input.settings.moduleDemands[0].weeklyTargetMinutes = target
  if (!available) {
    input.settings.profile.days = input.settings.profile.days.map(day => ({ ...day, allowedWindows: [], preferredWindows: [], maxSelfStudyMinutes: 0 }))
    input.settings.profile.maxWeeklySelfStudyMinutes = 0
  }
  return planAdaptiveWeek({ ...input, existingBlocks: [block()], sessions, planningInstant: now })
}
function render(analysis: ReturnType<typeof analyze>) {
  const onOpen = vi.fn(), accept = vi.fn()
  const controller: Parameters<typeof AdaptivePanel>[0]['controller'] = {
    analysis, analysisError: '', active: null, relevant: analysis.needsAttention, stale: false, busy: false, ready: true, error: '', success: '', editing: null,
    setEditing: vi.fn(), open: onOpen, discard: vi.fn(), edit: vi.fn(), omit: vi.fn(), accept, modules: [module()], proposals: [], labels: {},
  }
  return { html: renderToStaticMarkup(createElement(MemoryRouter, null, createElement(AdaptivePanel, { controller, onOpen }))), onOpen, accept }
}

describe('Verständliche adaptive Hinweise ohne Änderung der Engine', () => {
  it('bietet nur für echte Kalenderänderungen einen Vorschlag an', () => {
    const analysis = analyze(), before = JSON.stringify(analysis)
    expect(analysis.changes.length).toBeGreaterThan(0)
    expect(adaptiveNotice(analysis).kind).toBe('changes')
    const { html, onOpen, accept } = render(analysis)
    expect(html).toContain('Vorschlag ansehen')
    expect(html).not.toContain('Änderungen übernehmen')
    expect(onOpen).not.toHaveBeenCalled(); expect(accept).not.toHaveBeenCalled()
    expect(JSON.stringify(analysis)).toBe(before)
  })
  it('reproduziert Rückstand ohne verfügbare Zeit und verspricht keinen leeren Vorschlag', () => {
    const analysis = analyze(120, false)
    expect(analysis.needsAttention).toBe(true)
    expect(analysis.changes).toHaveLength(0)
    expect(analysis.plan.unplannedMinutes).toBeGreaterThan(0)
    expect(adaptiveNotice(analysis).kind).toBe('shortfall')
    const { html } = render(analysis)
    expect(html).toContain('keine umsetzbare Kalenderänderung')
    expect(html).toContain('Lernzeiten und Wochenziele prüfen')
    expect(html).not.toContain('Vorschlag ansehen')
    expect(html).not.toContain('könnte angepasst werden')
  })
  it('unterscheidet fehlende Rückmeldungen von einem Anpassungsvorschlag', () => {
    const analysis = analyze(0, true, [])
    expect(analysis.changes).toHaveLength(0)
    expect(adaptiveNotice(analysis)).toMatchObject({ kind: 'feedback', missingFeedback: 1 })
    const { html } = render(analysis)
    expect(html).toContain('Rückmeldungen ergänzen')
    expect(html).not.toContain('Vorschlag ansehen')
  })
  it('zeigt geschützte Konflikte ohne automatische Verschiebung an', () => {
    const analysis = analyze(0)
    analysis.needsAttention = true
    analysis.changes = []
    analysis.protectedConflicts = ['Geschützter Termin überschneidet sich mit Arbeit.']
    expect(adaptiveNotice(analysis).kind).toBe('conflict')
    expect(render(analysis).html).toContain('nicht automatisch verschoben')
    expect(render(analysis).html).not.toContain('Vorschlag ansehen')
  })
  it('fordert ohne Bedarf keine Anpassung an', () => {
    const analysis = analyze(0)
    expect(adaptiveNotice(analysis).kind).toBe('none')
    expect(adaptiveNotice(null).kind).toBe('none')
    expect(render(analysis).html).not.toContain('Vorschlag ansehen')
  })
})
