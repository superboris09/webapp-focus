import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { createPreview, discardPreview, editPreviewBlock, previewForWeek, previewHasExpired, previewIsStale,
  readPlanningSources, removePreviewBlock, selectedWeek } from './preview'
import { previewFixture } from './previewFixtures'
import { id } from './engine/fixtures'
import { LEARNING_BLOCK_STORAGE_KEY } from '../learning-blocks/repository'
import { MODULE_STORAGE_KEY } from '../../modules/localStorageModuleRepository'
import { PLANNING_STORAGE_KEY } from './localStoragePlanningRepository'
import { LearningBlockValidationError } from '../learning-blocks/validation'
import { summarizePlan } from './engine/summarizePlan'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Flüchtiger Wochenvorschlag aus gemeinsamen Stores', () => {
  it('erzeugt einen abgelösten Snapshot mit Revision und stabilen Vorschlags-IDs ohne Repository-Schreiboperation', async () => {
    const { sources, week, instant, writes, storage } = await previewFixture()
    const preview = createPreview(sources, week, instant, 'plan/1')
    expect(preview.plan.proposedMinutes).toBe(120)
    expect(preview.planningRevision).toBe(1)
    expect(preview.planId).toBe('plan/1')
    expect(preview.input.settings).not.toBe(sources.planning.getSnapshot().document!.settings)
    expect(preview.input.modules).not.toBe(sources.modules.getSnapshot().modules)
    expect(preview.input.existingBlocks).not.toBe(sources.blocks.getSnapshot().blocks)
    expect(preview.plan.blocks.every(block => !('id' in block) && block.goal === '')).toBe(true)
    expect(storage.setItem).not.toHaveBeenCalled()
    for (const spy of Object.values(writes)) expect(spy).not.toHaveBeenCalled()
  })
  it('hält Erstellung, Bearbeitung, Entfernen, Verwerfen und erneute Erstellung vollständig schreibfrei', async () => {
    const { sources, week, instant, storage, writes, data } = await previewFixture()
    const before = new Map(data)
    const original = createPreview(sources, week, instant, 'plan/1')
    const first = original.plan.blocks[0]
    const edited = editPreviewBlock(original, first.proposalId, { ...first, goal: 'Aufgaben 1–3' }, original.sourceVersion, 0)
    const removed = removePreviewBlock(edited, first.proposalId, edited.sourceVersion, 0)
    expect(removed.plan.unplannedMinutes).toBe(60)
    expect(removed.plan.bottlenecks.some(item => item.message.includes('bearbeiteten Vorschau'))).toBe(true)
    expect(discardPreview()).toBeNull()
    const regenerated = createPreview(sources, week, instant, 'plan/2')
    expect(regenerated.plan.blocks.map(block => block.proposalId)).toEqual(original.plan.blocks.map(block => block.proposalId))
    expect(regenerated.planId).not.toBe(original.planId)
    expect(regenerated.plan.proposedMinutes).toBe(120)
    expect(regenerated.edited).toBe(false)
    expect(data).toEqual(before)
    expect(storage.setItem).not.toHaveBeenCalled()
    for (const spy of Object.values(writes)) expect(spy).not.toHaveBeenCalled()
  })
  it('teilt Wochen eindeutig und zeigt niemals einen Vorschlag der falschen Woche an', async () => {
    const { sources, week, instant } = await previewFixture()
    const preview = createPreview(sources, week, instant, 'plan/1')
    expect(selectedWeek('2026-11-15')).toBe(week)
    expect(previewForWeek(preview, '2026-11-15')).toBe(preview)
    expect(previewForWeek(preview, '2026-11-16')).toBeNull()
    expect(previewForWeek(preview, '2026-11-09')).toBe(preview)
    expect(() => selectedWeek('9999-12-31')).toThrow()
  })
  it('behält Identitäten bei gültigen Modul-, Datums-, Zeit- und Lernzieländerungen', async () => {
    const { sources, week, instant } = await previewFixture(true)
    const original = createPreview(sources, week, instant, 'plan/1')
    const target = original.plan.blocks.find(block => block.moduleId === id(2))!
    const withoutTarget = removePreviewBlock(original, target.proposalId, original.sourceVersion, 0)
    const first = withoutTarget.plan.blocks.find(block => block.moduleId === id(1))!
    const edited = editPreviewBlock(withoutTarget, first.proposalId, { ...first, moduleId: id(2), date: '2026-11-13', startTime: '14:00', endTime: '15:00', goal: '  Kapitel 2  ' }, original.sourceVersion, 0)
    expect(edited.planId).toBe(original.planId)
    expect(edited.previewRevision).toBe(2)
    expect(edited.plan.blocks.find(block => block.proposalId === first.proposalId)).toMatchObject({ moduleId: id(2), date: '2026-11-13', startTime: '14:00', endTime: '15:00', goal: 'Kapitel 2' })
    expect(original.plan.blocks.find(block => block.proposalId === first.proposalId)?.moduleId).toBe(id(1))
    expect(edited.plan.modules.find(module => module.moduleId === id(1))?.unplannedMinutes).toBe(60)
    expect(edited.plan.modules.find(module => module.moduleId === id(2))?.unplannedMinutes).toBe(0)
  })
  it('weist Konflikte mit festen Terminen, anderen Vorschlägen, fehlenden Modulen und Wochenwechseln zurück', async () => {
    const { sources, week, instant } = await previewFixture()
    const preview = createPreview(sources, week, instant, 'plan/1')
    const first = preview.plan.blocks[0], other = preview.plan.blocks[1]
    const before = structuredClone(preview)
    const invalid = [
      { ...first, date: '2026-11-09', startTime: '11:00', endTime: '12:00' },
      { ...first, date: other.date, startTime: other.startTime, endTime: other.endTime },
      { ...first, moduleId: id(999) }, { ...first, date: '2026-11-16' },
      { ...first, startTime: '05:00', endTime: '06:00' }, { ...first, goal: 'x'.repeat(301) },
      { ...first, endTime: '09:10' },
    ]
    for (const value of invalid) expect(() => editPreviewBlock(preview, first.proposalId, value, preview.sourceVersion, 0)).toThrow(LearningBlockValidationError)
    expect(preview).toEqual(before)
  })
  it('erkennt Tages-, Wochen- und Modulgrenzen auch nach manuellen Vorschlagsänderungen', async () => {
    const { sources, week, instant } = await previewFixture(true)
    const current = sources.planning.getSnapshot().document!
    const settings = structuredClone(current.settings)
    settings.profile!.maxModulesPerDay = 1
    settings.profile!.days.forEach(day => { day.maxSelfStudyMinutes = day.allowedWindows.length ? 60 : 0 })
    settings.profile!.maxWeeklySelfStudyMinutes = 180
    await sources.planning.save(settings, current.revision)
    const preview = createPreview(sources, week, instant, 'plan/1')
    const first = preview.plan.blocks[0], other = preview.plan.blocks.find(block => block.moduleId !== first.moduleId)!
    expect(() => editPreviewBlock(preview, other.proposalId, { ...other, date: first.date, startTime: '14:00', endTime: '15:00' }, preview.sourceVersion, 0)).toThrow()
    expect(() => editPreviewBlock(preview, first.proposalId, { ...first, endTime: '10:30' }, preview.sourceVersion, 0)).toThrow()
  })
  it('prüft auch vorhandene manuelle Lernblöcke bei Bearbeitungen', async () => {
    const { sources, week, instant } = await previewFixture(false, true)
    const preview = createPreview(sources, week, instant, 'plan/1')
    const first = preview.plan.blocks[0]
    expect(preview.plan.modules[0].existingMinutes).toBe(60)
    expect(() => editPreviewBlock(preview, first.proposalId, { ...first, date: week, startTime: '09:00', endTime: '10:00' }, preview.sourceVersion, 0)).toThrow()
    expect(sources.blocks.getSnapshot().blocks[0].goal).toBe('Manueller Termin')
  })
  it.each(['modules', 'blocks', 'planning'] as const)('erkennt Änderungen an %s und sperrt veraltete Bearbeitungen', async source => {
    const { sources, week, instant, data, storage } = await previewFixture()
    const preview = createPreview(sources, week, instant, 'plan/1')
    if (source === 'modules') await sources.modules.update(id(1), { ...sources.modules.getSnapshot().modules[0], name: 'Neue Mathematik' })
    if (source === 'blocks') await sources.blocks.create({ moduleId: id(1), date: week, startTime: '15:00', endTime: '16:00', goal: '' })
    if (source === 'planning') await sources.planning.save({ ...sources.planning.getSnapshot().document!.settings, absences: [] }, preview.planningRevision)
    const current = readPlanningSources(sources)
    expect(previewIsStale(preview, current.sourceVersion, 0)).toBe(true)
    const before = new Map(data); storage.setItem.mockClear()
    expect(() => editPreviewBlock(preview, preview.plan.blocks[0].proposalId, preview.plan.blocks[0], current.sourceVersion, 0)).toThrow(/veraltet/)
    expect(() => removePreviewBlock(preview, preview.plan.blocks[0].proposalId, current.sourceVersion, 0)).toThrow(/veraltet/)
    expect(discardPreview()).toBeNull(); expect(data).toEqual(before); expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('erkennt externe Invalidierung und behält eine Invalidierung auch nach Rückkehr zum alten Stand', async () => {
    const { sources, week, instant } = await previewFixture()
    const preview = createPreview(sources, week, instant, 'plan/1', 3)
    expect(previewIsStale(preview, preview.sourceVersion, 4)).toBe(true)
    expect(previewIsStale({ ...preview, invalidated: true }, preview.sourceVersion, 3)).toBe(true)
    expect(previewIsStale(preview, preview.sourceVersion, 3)).toBe(false)
  })
  it('markiert verstrichene Startzeiten und validiert Bearbeitungen mit einem neuen expliziten Zeitpunkt', async () => {
    const { sources, week, instant } = await previewFixture()
    const preview = createPreview(sources, week, instant, 'plan/1')
    expect(previewHasExpired(preview, instant)).toBe(false)
    expect(previewHasExpired(preview, '2026-11-09T08:01:00.000Z')).toBe(true)
    expect(previewHasExpired({ ...preview, plan: { ...preview.plan, blocks: [] } }, '2026-11-10T07:00:00.000Z')).toBe(true)
    const first = preview.plan.blocks[0]
    expect(() => editPreviewBlock(preview, first.proposalId, first, preview.sourceVersion, 0, '2026-11-09T08:01:00.000Z')).toThrow()
  })
  it('blockiert unvollständig geladene, gerade ladende und fehlerhafte Daten ohne stille Leerwerte', async () => {
    const { sources, week, instant, data, storage } = await previewFixture()
    const unloaded = { ...sources, blocks: { getSnapshot: () => ({ ...sources.blocks.getSnapshot(), hasLoaded: false }), reload: sources.blocks.reload } }
    expect(readPlanningSources(unloaded).ready).toBe(false)
    expect(() => createPreview(unloaded, week, instant, 'plan/0')).toThrow(/Lernblöcke/)
    const loading = sources.blocks.reload()
    expect(readPlanningSources(sources).ready).toBe(false)
    expect(() => createPreview(sources, week, instant, 'plan/1')).toThrow(/Lernblöcke/)
    await loading
    data.set(LEARNING_BLOCK_STORAGE_KEY, '{')
    await expect(sources.blocks.reload()).rejects.toThrow()
    expect(() => createPreview(sources, week, instant, 'plan/1')).toThrow()
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('meldet fehlendes Profil, fehlende Module und fehlenden Bedarf verständlich', async () => {
    const { sources, week, instant } = await previewFixture()
    const document = sources.planning.getSnapshot().document!
    await sources.planning.save({ ...document.settings, moduleDemands: [] }, document.revision)
    const unknown = createPreview(sources, week, instant, 'plan/1')
    expect(unknown.plan.warnings.some(warning => warning.code === 'missing-demand')).toBe(true)
    expect(unknown.plan.blocks).toEqual([])
    await sources.planning.save({ ...document.settings, profile: null }, document.revision + 1)
    expect(() => createPreview(sources, week, instant, 'plan/2')).toThrow(/Lernzeiten/)
    await sources.modules.remove(id(1))
    expect(readPlanningSources(sources).reasons.join(' ')).toContain('Modul')
  })
  it('reagiert auf neu geladene Tab-Daten statt einen parallelen Datenbestand zu verwenden', async () => {
    const { sources, week, instant, data } = await previewFixture()
    const original = createPreview(sources, week, instant, 'plan/1')
    const modules = JSON.parse(data.get(MODULE_STORAGE_KEY)!)
    modules.modules[0].name = 'Von anderem Tab geändert'
    data.set(MODULE_STORAGE_KEY, JSON.stringify(modules))
    await sources.modules.reload()
    expect(previewIsStale(original, readPlanningSources(sources).sourceVersion, 0)).toBe(true)
    const regenerated = createPreview(sources, week, instant, 'plan/2')
    expect(regenerated.plan.modules[0].name).toBe('Von anderem Tab geändert')
    expect(data.has(PLANNING_STORAGE_KEY)).toBe(true)
  })
  it('teilt Ergebnisbilanz und Validierung mit der Engine und allokiert beim Entfernen nicht automatisch neu', async () => {
    const { sources, week, instant } = await previewFixture()
    const preview = createPreview(sources, week, instant, 'plan/1')
    const removed = removePreviewBlock(preview, preview.plan.blocks[0].proposalId, preview.sourceVersion, 0)
    const expected = summarizePlan(preview.input, removed.plan.blocks)
    expect(removed.plan).toEqual(expected)
    expect(removed.plan.blocks).toHaveLength(1)
  })
})
