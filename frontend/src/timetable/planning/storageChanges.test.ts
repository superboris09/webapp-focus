import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { relevantPlanningStorageKey, reloadPlanningSources, watchPlanningStorage } from './storageChanges'
import { previewFixture } from './previewFixtures'
import { MODULE_STORAGE_KEY } from '../../modules/localStorageModuleRepository'
import { LEARNING_BLOCK_STORAGE_KEY } from '../learning-blocks/repository'
import { PLANNING_STORAGE_KEY } from './localStoragePlanningRepository'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Änderungen aus anderen Browser-Tabs', () => {
  it('beobachtet ausschließlich relevante Schlüssel und clear-Ereignisse und entfernt seinen Listener', () => {
    const target = new EventTarget(), invalidate = vi.fn()
    const stop = watchPlanningStorage(target, invalidate)
    for (const key of [MODULE_STORAGE_KEY, LEARNING_BLOCK_STORAGE_KEY, PLANNING_STORAGE_KEY, null]) {
      expect(relevantPlanningStorageKey(key)).toBe(true)
      target.dispatchEvent(Object.assign(new Event('storage'), { key }))
    }
    expect(invalidate).toHaveBeenCalledTimes(4)
    expect(relevantPlanningStorageKey('focus.theme')).toBe(false)
    target.dispatchEvent(Object.assign(new Event('storage'), { key: 'focus.theme' }))
    expect(invalidate).toHaveBeenCalledTimes(4)
    stop()
    target.dispatchEvent(Object.assign(new Event('storage'), { key: null }))
    expect(invalidate).toHaveBeenCalledTimes(4)
  })
  it('lädt alle vorhandenen Stores neu und schreibt keine Daten', async () => {
    const { sources, storage, writes } = await previewFixture()
    const reads = [vi.spyOn(sources.modules, 'reload'), vi.spyOn(sources.blocks, 'reload'), vi.spyOn(sources.planning, 'reload')]
    await reloadPlanningSources(sources)
    for (const read of reads) expect(read).toHaveBeenCalledTimes(1)
    expect(storage.setItem).not.toHaveBeenCalled()
    for (const write of Object.values(writes)) expect(write).not.toHaveBeenCalled()
  })
  it('meldet beschädigte Daten, erhält letzte Zustände und lädt unbeeinträchtigte Stores trotzdem', async () => {
    const { sources, data, storage } = await previewFixture(false, true)
    const before = sources.blocks.getSnapshot().blocks
    const reloadModules = vi.spyOn(sources.modules, 'reload'), reloadPlanning = vi.spyOn(sources.planning, 'reload')
    data.set(LEARNING_BLOCK_STORAGE_KEY, '{')
    await expect(reloadPlanningSources(sources)).rejects.toThrow()
    expect(sources.blocks.getSnapshot().blocks).toBe(before)
    expect(sources.blocks.getSnapshot().error).not.toBeNull()
    expect(reloadModules).toHaveBeenCalled(); expect(reloadPlanning).toHaveBeenCalled()
    expect(storage.setItem).not.toHaveBeenCalled()
  })
})
