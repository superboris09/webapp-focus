import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { LearningDataErrors } from '../TimetableLayout'
import { LearningBlockContext } from '../learning-blocks/LearningBlockProvider'
import { PlanningContext } from '../planning/WeeklyPlanningProvider'
import { previewFixture } from '../planning/previewFixtures'
import { PLANNING_STORAGE_KEY } from '../planning/localStoragePlanningRepository'
import { LEARNING_BLOCK_STORAGE_KEY } from '../learning-blocks/repository'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Speicherfehler bleiben außerhalb des Infobereichs sichtbar', () => {
  it.each([PLANNING_STORAGE_KEY, LEARNING_BLOCK_STORAGE_KEY])('versteckt Fehler von %s nicht und schreibt beim Anzeigen nichts', async key => {
    const c = await previewFixture()
    c.data.set(key, '{')
    await expect((key === PLANNING_STORAGE_KEY ? c.sources.planning : c.sources.blocks).reload()).rejects.toThrow()
    const before = new Map(c.data)
    const html = renderToStaticMarkup(createElement(LearningBlockContext.Provider, { value: c.sources.blocks },
      createElement(PlanningContext.Provider, { value: c.sources.planning }, createElement(LearningDataErrors))))
    expect(html).toContain('role="alert"')
    expect(html).toContain('Vorhandene Daten werden nicht zurückgesetzt')
    expect(html).toContain('neu laden')
    expect(html).not.toContain('<details')
    expect(c.data).toEqual(before)
    expect(c.storage.setItem).not.toHaveBeenCalled()
  })
})
