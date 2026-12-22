import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { copyOverrideThrough, hoursToMinutes, inputNumber, optionalHours, optionalNumber, PlanningEditorSession,
  preferenceOf, preferredWindowsFor, setRemainingEstimate, suggestedProfile } from './editor'
import { LocalStoragePlanningRepository, PLANNING_STORAGE_KEY } from './localStoragePlanningRepository'
import { PlanningService } from './service'
import { PlanningStore } from './store'
import { emptyPlanningSettings } from './types'
import { normalizeWeeklyProfile } from './validation'
import { memoryStorage, settings, timestamp } from './testFixtures'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

async function setup(saved = false) {
  const memory = memoryStorage()
  const repository = new LocalStoragePlanningRepository({ storage: memory.storage, now: () => timestamp })
  const store = new PlanningStore(new PlanningService(repository, () => true))
  await store.ensureLoaded()
  if (saved) await store.save(settings(), 0)
  return { memory, repository, store, editor: new PlanningEditorSession(store.getSnapshot().document!, 'Europe/Berlin') }
}

describe('Eingaben und bearbeitbare Vorschlagswerte', () => {
  it('liefert ein gültiges Profil und schreibt es erst nach ausdrücklichem Speichern', async () => {
    expect(normalizeWeeklyProfile(suggestedProfile('Europe/Berlin'))).toEqual(suggestedProfile('Europe/Berlin'))
    const { editor, store, memory } = await setup()
    expect(editor.getSnapshot()).toMatchObject({ dirty: false, draft: { profile: suggestedProfile('Europe/Berlin') } })
    expect(store.getSnapshot().document?.settings.profile).toBeNull()
    expect(memory.writes).toBe(0)
    expect(await editor.save(store)).toBe(true)
    expect(memory.writes).toBe(1)
    expect(editor.getSnapshot()).toMatchObject({ saved: true, revision: 1, dirty: false })
  })

  it('unterscheidet leere optionale Zahlen von null und lässt ungültige Pflichtzahlen ungültig', () => {
    expect(optionalHours('')).toBeNull()
    expect(optionalNumber('')).toBeNull()
    expect(optionalHours('0')).toBe(0)
    expect(optionalNumber('0')).toBe(0)
    expect(inputNumber('')).toBeNaN()
    expect(hoursToMinutes('')).toBeNaN()
    expect(hoursToMinutes('1.25')).toBe(75)
    expect(hoursToMinutes('0.55')).toBe(33)
    expect(hoursToMinutes('0.001')).toBe(0.06)
  })

  it('schneidet Präferenzen auf erlaubte Fenster zu, ohne Verfügbarkeit zu erzeugen', () => {
    const allowed = [{ startTime: '10:00', endTime: '13:00' }, { startTime: '15:00', endTime: '20:00' }]
    const before = structuredClone(allowed)
    expect(preferredWindowsFor(allowed, 'morning')).toEqual([{ startTime: '10:00', endTime: '12:00' }])
    expect(preferredWindowsFor(allowed, 'afternoon')).toEqual([{ startTime: '12:00', endTime: '13:00' }, { startTime: '15:00', endTime: '18:00' }])
    expect(preferredWindowsFor(allowed, 'evening')).toEqual([{ startTime: '18:00', endTime: '20:00' }])
    expect(preferredWindowsFor(allowed, 'flexible')).toEqual([])
    expect(preferredWindowsFor([], 'morning')).toEqual([])
    expect(allowed).toEqual(before)
    expect(preferenceOf(allowed, preferredWindowsFor(allowed, 'evening'))).toBe('evening')
    expect(preferenceOf(allowed, [{ startTime: '10:15', endTime: '11:00' }])).toBe('custom')
  })

  it('ändert Schätzungsmetadaten nur beim Ändern der Schätzung und verrechnet Fortschritt nicht', () => {
    const draft = settings()
    setRemainingEstimate(draft, 0, 300, timestamp)
    draft.moduleDemands[0].progressPercent = 75
    setRemainingEstimate(draft, 0, 300, '2027-01-01T00:00:00.000Z')
    expect(draft.moduleDemands[0]).toMatchObject({ remainingMinutes: 300, estimateSource: 'user', estimateUpdatedAt: timestamp })
    setRemainingEstimate(draft, 0, 0, timestamp)
    expect(draft.moduleDemands[0]).toMatchObject({ remainingMinutes: 0, estimateSource: 'user' })
    setRemainingEstimate(draft, 0, null, timestamp)
    expect(draft.moduleDemands[0]).toMatchObject({ remainingMinutes: null, estimateSource: null, estimateUpdatedAt: null, progressPercent: 75 })
  })
})

describe('Getrennte Bearbeitungsbereiche und Wiederherstellung', () => {
  it('zeigt gespeicherte Werte, isoliert Bearbeitungen und warnt vor Bereichswechseln', async () => {
    const { editor, store, memory } = await setup(true)
    const original = store.getSnapshot().document!
    editor.change(draft => { draft.profile!.maxWeeklySelfStudyMinutes = 720 })
    expect(editor.getSnapshot().dirty).toBe(true)
    expect(original.settings.profile?.maxWeeklySelfStudyMinutes).toBe(900)
    expect(editor.reset(original, 'demands', () => false)).toBe(false)
    expect(editor.getSnapshot().area).toBe('availability')
    expect(editor.getSnapshot().draft.profile?.maxWeeklySelfStudyMinutes).toBe(720)
    expect(editor.reset(original, 'demands', () => true)).toBe(true)
    expect(editor.getSnapshot()).toMatchObject({ area: 'demands', dirty: false, draft: settings() })
    expect(memory.writes).toBe(1)
  })

  it('speichert ein Wochenziel ohne Restaufwand und stellt es nach Neuladen wieder her', async () => {
    const { store, memory, editor } = await setup()
    editor.reset(store.getSnapshot().document!, 'demands')
    editor.change(draft => { draft.moduleDemands = settings().moduleDemands })
    expect(await editor.save(store)).toBe(true)
    expect(store.getSnapshot().document?.settings.profile).toBeNull()
    const fresh = new PlanningStore(new PlanningService(new LocalStoragePlanningRepository({ storage: memory.storage }), () => true))
    await fresh.ensureLoaded()
    const reopened = new PlanningEditorSession(fresh.getSnapshot().document!, 'UTC', 'demands')
    expect(reopened.getSnapshot().draft.moduleDemands).toEqual(settings().moduleDemands)
    expect(reopened.getSnapshot().draft.profile).toBeNull()
    expect(memory.data.get('focus.demo.modules')).toBe('unveränderte Moduldaten')
    expect(memory.data.get('focus.demo.learningBlocks')).toBe('unveränderte Lernblöcke')
  })

  it('erhält individuelle Präferenzen und alle unveränderten Bereiche beim Speichern', async () => {
    const { editor, store } = await setup(true)
    editor.change(draft => { draft.profile!.days[0].preferredWindows = [{ startTime: '09:15', endTime: '09:45' }] })
    expect(await editor.save(store)).toBe(true)
    editor.reset(store.getSnapshot().document!, 'demands')
    editor.change(draft => { draft.moduleDemands[0].weeklyTargetMinutes = 240 })
    expect(await editor.save(store)).toBe(true)
    expect(store.getSnapshot().document?.settings.profile?.days[0].preferredWindows).toEqual([{ startTime: '09:15', endTime: '09:45' }])
    expect(store.getSnapshot().document?.settings.commitments).toEqual(settings().commitments)
  })

  it('verhindert Doppelspeichern und Änderungen während des Speicherns', async () => {
    const { editor, store, memory } = await setup()
    const first = editor.save(store)
    editor.change(draft => { draft.profile!.timeZone = 'UTC' })
    expect(editor.getSnapshot().draft.profile?.timeZone).toBe('Europe/Berlin')
    expect(editor.reset(store.getSnapshot().document!)).toBe(false)
    expect(await editor.save(store)).toBe(false)
    expect(await first).toBe(true)
    expect(memory.writes).toBe(1)
  })
})

describe('Validierungs-, Speicher- und Revisionsfehler in der Bearbeitung', () => {
  it('liefert feldbezogene Fehler und behält ungültige Eingaben bis zur Korrektur', async () => {
    const { editor, store, memory } = await setup()
    editor.change(draft => { draft.profile!.minimumBlockMinutes = 100 })
    expect(await editor.save(store)).toBe(false)
    expect(editor.getSnapshot()).toMatchObject({ dirty: true, saving: false, draft: { profile: { minimumBlockMinutes: 100 } }, fields: { 'profile.preferredBlockMinutes': expect.any(String) } })
    expect(memory.writes).toBe(0)
    editor.change(draft => { draft.profile!.preferredBlockMinutes = 120 })
    expect(await editor.save(store)).toBe(true)
  })

  it('erhält ungespeicherte Eingaben bei Schreibfehlern und erlaubt Wiederholung', async () => {
    const { editor, store, memory } = await setup(true)
    const raw = memory.data.get(PLANNING_STORAGE_KEY)
    editor.change(draft => { draft.profile!.maxModulesPerDay = 3 })
    memory.failWrites(true)
    expect(await editor.save(store)).toBe(false)
    expect(editor.getSnapshot()).toMatchObject({ dirty: true, draft: { profile: { maxModulesPerDay: 3 } }, error: expect.stringContaining('gespeichert') })
    expect(memory.data.get(PLANNING_STORAGE_KEY)).toBe(raw)
    memory.failWrites(false)
    expect(await editor.save(store)).toBe(true)
    expect(store.getSnapshot().document?.settings.profile?.maxModulesPerDay).toBe(3)
  })

  it('verhindert Überschreiben neuerer Einstellungen und behält die alte Bearbeitungsrevision', async () => {
    const { editor, store } = await setup(true)
    editor.change(draft => { draft.profile!.maxModulesPerDay = 3 })
    await store.save(emptyPlanningSettings(), 1)
    expect(await editor.save(store)).toBe(false)
    expect(editor.getSnapshot()).toMatchObject({ revision: 1, dirty: true, draft: { profile: { maxModulesPerDay: 3 } } })
    expect(store.getSnapshot().document).toMatchObject({ revision: 2, settings: emptyPlanningSettings() })
    expect(editor.reset(store.getSnapshot().document!, 'availability', () => false)).toBe(false)
    expect(editor.reset(store.getSnapshot().document!, 'availability', () => true)).toBe(true)
    expect(editor.getSnapshot()).toMatchObject({ revision: 2, dirty: false })
  })

  it('prüft Serienausnahmen und speichert Ausfall und Ersatztermin im vorhandenen Modell', async () => {
    const { editor, store } = await setup(true)
    editor.reset(store.getSnapshot().document!, 'commitments')
    editor.change(draft => { draft.commitmentExceptions[0].occurrenceDate = '2026-11-12' })
    expect(await editor.save(store)).toBe(false)
    expect(editor.getSnapshot().fields.commitmentExceptions).toContain('Serientermin')
    editor.change(draft => { draft.commitmentExceptions[0] = { ...settings().commitmentExceptions[0], kind: 'replace', date: '2026-11-16', startTime: '10:00', endTime: '11:00' } })
    expect(await editor.save(store)).toBe(true)
    expect(store.getSnapshot().document?.settings.commitmentExceptions[0]).toMatchObject({ occurrenceDate: '2026-11-11', kind: 'replace', date: '2026-11-16' })
  })

  it('prüft neue Modulreferenzen auch beim Speichern aus der UI', async () => {
    const { repository, store } = await setup()
    const restricted = new PlanningStore(new PlanningService(repository, () => false))
    await restricted.ensureLoaded()
    const editor = new PlanningEditorSession(store.getSnapshot().document!, 'Europe/Berlin', 'demands')
    editor.change(draft => { draft.moduleDemands = settings().moduleDemands })
    expect(await editor.save(restricted)).toBe(false)
    expect(editor.getSnapshot().draft.moduleDemands).toHaveLength(1)
    expect(editor.getSnapshot().error).toContain('existiert nicht')
  })
})

describe('Abweichende Lernzeiten für Ferienzeiträume', () => {
  it('erstellt reguläre Tagesausnahmen über Jahres- und Schaltjahrgrenzen und erhält Abwesenheiten', () => {
    const input = settings()
    input.dayOverrides[0].date = '2026-12-31'
    const result = copyOverrideThrough(input, 0, '2027-01-02')
    expect(result.dayOverrides.map(day => day.date)).toEqual(['2026-12-31', '2027-01-01', '2027-01-02'])
    expect(result.absences).toEqual(input.absences)
    expect(input.dayOverrides).toHaveLength(1)
    input.dayOverrides[0].date = '2028-02-28'
    expect(copyOverrideThrough(input, 0, '2028-03-01').dayOverrides.map(day => day.date)).toContain('2028-02-29')
  })

  it('überschreibt keine vorhandenen Tagesausnahmen und begrenzt fehlerhafte Zeiträume', () => {
    const input = settings()
    input.dayOverrides.push({ ...structuredClone(input.dayOverrides[0]), date: '2026-12-29' })
    const before = structuredClone(input)
    expect(() => copyOverrideThrough(input, 0, '2026-12-30')).toThrow(/bereits/)
    expect(input).toEqual(before)
    expect(() => copyOverrideThrough(input, 0, '')).toThrow(/Datum/)
    expect(() => copyOverrideThrough(input, 0, '2026-12-27')).toThrow(/Enddatum/)
    input.dayOverrides.length = 1
    expect(() => copyOverrideThrough(input, 0, '2028-12-31')).toThrow(/höchstens/)
  })
})
