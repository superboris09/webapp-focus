import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { persistenceFixture, reportNow } from './testFixtures'
import { ModuleContext } from '../../modules/ModuleProvider'
import { PlanningContext } from '../planning/WeeklyPlanningProvider'
import { LearningActivityContext } from '../learning-activity/LearningActivityContext'
import WeeklyReview from './WeeklyReview'
import { id } from '../planning/engine/fixtures'
import { MemoryRouter } from 'react-router-dom'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Integrierte kompakte Fortschrittsansicht', () => {
  it.each(['overview', 'feedback', 'review'] as const)('trennt %s wirklich von den anderen Verwaltungsbereichen', async view => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(reportNow))
    try {
      const c = await persistenceFixture()
      await c.sources.blocks.create({ moduleId: id(1), date: '2026-11-04', startTime: '09:00', endTime: '10:00', goal: '' })
      c.storage.setItem.mockClear(); const before = new Map(c.data)
      const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ModuleContext.Provider, { value: c.sources.modules },
        createElement(PlanningContext.Provider, { value: c.sources.planning }, createElement(LearningActivityContext.Provider, { value: c.store },
          createElement(WeeklyReview, { week: '2026-11-02', timeZone: 'Europe/Berlin', onWeekChange() {}, compact: true, view }))))))
      if (view === 'overview') {
        expect(html).toContain('240 Minuten'); expect(html).toContain('360 Minuten')
        expect(html).toContain('Offene Rückmeldungen bearbeiten')
        expect(html).not.toContain('<details'); expect(html).not.toContain('<form')
        expect(html).not.toContain('review-module-browser')
      } else if (view === 'feedback') {
        expect(html.match(/<form /g)).toHaveLength(1)
        expect(html).toContain('Einheit 1 von 1')
        expect(html).not.toContain('progress-summary')
      } else {
        expect(html).toContain('review-module-browser')
        expect(html).not.toContain('review-module-details')
        expect(html).not.toContain('review-missing')
        expect(html).toContain('<details><summary>Ausführliche Statistik:')
        expect(html).not.toContain('<details open')
        expect(html.indexOf('progress-summary')).toBeLessThan(html.indexOf('review-module-browser'))
      }
      expect(c.data).toEqual(before); expect(c.storage.setItem).not.toHaveBeenCalled()
    } finally { vi.useRealTimers() }
  })
  it('zeigt Wochenwerte und alle offenen Rückmeldungen getrennt aus denselben V3-Daten', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(reportNow))
    try {
      const c = await persistenceFixture()
      for (const date of ['2026-11-04', '2026-10-27']) await c.sources.blocks.create({ moduleId: id(1), date, startTime: '09:00', endTime: '10:00', goal: '' })
      c.storage.setItem.mockClear()
      const before = new Map(c.data)
      const html = renderToStaticMarkup(createElement(ModuleContext.Provider, { value: c.sources.modules },
        createElement(PlanningContext.Provider, { value: c.sources.planning }, createElement(LearningActivityContext.Provider, { value: c.store },
          createElement(WeeklyReview, { week: '2026-11-02', timeZone: 'Europe/Berlin', onWeekChange() {}, compact: true })))))
      const summary = html.match(/<section class="progress-summary"[\s\S]*?<\/section>/)?.[0] ?? ''
      expect(summary).toContain('240 Minuten')
      expect(summary).toContain('360 Minuten')
      expect(summary).toContain('diese Woche</dt><dd>1</dd>')
      expect(summary).toContain('insgesamt: <strong>2</strong>')
      expect(html).toContain('außerhalb dieser Woche (1)')
      expect(html).toContain('27.10.2026')
      expect(html).toContain('<details class="review-module-details">')
      expect(c.data).toEqual(before)
      expect(c.storage.setItem).not.toHaveBeenCalled()
    } finally { vi.useRealTimers() }
  })
})
