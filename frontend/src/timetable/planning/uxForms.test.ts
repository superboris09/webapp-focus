import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { fixture, module, block } from './engine/fixtures'
import { copyLearningDays } from './LearningDaysCopy'
import WeeklyProfileForm from './WeeklyProfileForm'
import CommitmentEditor from './CommitmentEditor'
import LearningBlockFields from '../learning-blocks/LearningBlockFields'
import ModuleForm from '../../components/modules/ModuleForm'
import { createSessionDraft, changeSessionOutcome, buildSessionCommand } from '../sessions/editor'
import { session, now, id } from '../sessions/fixtures'
import { blockWithDuration } from '../learning-blocks/formDraft'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Formulare vereinfachen und bekannte Daten bewahren', () => {
  it('setzt die Endzeit mit einer Dauerwahl ohne den Lerntag oder andere Angaben zu verändern', () => {
    const input = block(), before = structuredClone(input)
    expect(blockWithDuration(input, 50)).toEqual({ ...input, endTime: '09:50' })
    expect(blockWithDuration({ ...input, startTime: '23:30' }, 50)).toBeNull()
    expect(blockWithDuration({ ...input, startTime: '' }, 25)).toBeNull()
    expect(input).toEqual(before)
  })
  it('kopiert Lernzeiten nur auf ausdrücklich ausgewählte Tage und nur im Entwurf', () => {
    const { settings } = fixture(), before = structuredClone(settings)
    settings.profile.days[0].preferredWindows = [{ startTime: '10:00', endTime: '11:00' }]
    const original = structuredClone(settings)
    const result = copyLearningDays(settings, 1, [2, 6])
    for (const index of [1, 5]) {
      expect(result.profile!.days[index]).toEqual({ ...original.profile.days[0], weekday: index + 1 })
      expect(result.profile!.days[index].allowedWindows).not.toBe(result.profile!.days[0].allowedWindows)
    }
    expect(result.profile!.days[2]).toEqual(original.profile.days[2])
    expect(result.moduleDemands).toEqual(before.moduleDemands)
    expect(result.commitments).toEqual(before.commitments)
    expect(settings).toEqual(original)
    expect(() => copyLearningDays(settings, 7, [1])).toThrow('Vorlage')
  })
  it('zeigt Tageszusammenfassungen und hält erweiterte Optionen zugeklappt', () => {
    const { settings } = fixture(), before = JSON.stringify(settings)
    const html = renderToStaticMarkup(createElement(WeeklyProfileForm, { draft: settings, change() {} }))
    expect(html.match(/<details class="planning-day">/g)).toHaveLength(7)
    expect(html).toContain('Montag · 09:00–17:00')
    expect(html).toContain('Gleiche Lernzeiten für mehrere Tage')
    expect(html).toContain('Erweiterte Einstellungen')
    expect(html).not.toContain(' open=""')
    expect(JSON.stringify(settings)).toBe(before)
  })
  it('klappt vorhandene Termine ein, ohne Werte oder Ausnahmen zu entfernen', () => {
    const { settings } = fixture()
    settings.commitments.push({ id: id(90), title: 'Arbeit', category: 'work', moduleId: null, startTime: '12:00', endTime: '14:00', schedule: { kind: 'once', date: '2026-11-13' } })
    const before = JSON.stringify(settings)
    const html = renderToStaticMarkup(createElement(CommitmentEditor, { draft: settings, modules: [module()], change() {} }))
    expect(html).toContain('Arbeit · 12:00–14:00 · 13.11.2026')
    expect(html).not.toContain(' open=""')
    expect(html).toContain('Abwesenheiten und freie Tage')
    expect(JSON.stringify(settings)).toBe(before)
  })
  it('bewahrt Modulwerte und lässt Prüfungsdatum und Lernziel optional', () => {
    const initialModule = module(1, { examAttempt: 3, difficulty: 'hard' })
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ModuleForm, { initialModule, busy: false, async onSave() {} })))
    expect(html).toContain('<details class="module-extra">')
    expect(html).toContain('value="3"')
    expect(html).toContain('value="hard" selected=""')
    expect(html.match(/<input[^>]*name="examDate"[^>]*>/)?.[0]).not.toContain('required')
    const fields = renderToStaticMarkup(createElement(LearningBlockFields, { values: block(), modules: [module()], errors: {}, onChange() {} }))
    expect(fields).toContain('<details class="learning-goal-options">')
    expect(fields).toContain('Manuell erhalten')
    expect(fields.match(/<textarea[^>]*>/)?.[0]).not.toContain('required')
  })
  it('übernimmt Modul und Datum auch beim Korrigieren einer ausgefallenen Einheit, aber keine Minuten', () => {
    const existing = session('skipped')
    const draft = createSessionDraft(existing, undefined, '2026-11-11')
    expect(draft.allocations[0]).toMatchObject({ moduleId: existing.planned!.moduleId, date: existing.planned!.date, minutes: '' })
    const changed = changeSessionOutcome(draft, 'completed', existing.planned!.moduleId)
    expect(() => buildSessionCommand(changed, { existing, timeZone: 'Europe/Berlin', now })).toThrow('tatsächlich gelernten Minuten')
    changed.allocations[0].minutes = '25'
    const command = buildSessionCommand(changed, { existing, timeZone: 'Europe/Berlin', now })
    expect(command.session.allocations[0].minutes).toBe(25)
    expect(command.session.planned).toEqual(existing.planned)
  })
  it('erhält eingegebene Minuten beim Ergebniswechsel und löscht Verständnis bei Nicht gelernt', () => {
    const draft = createSessionDraft(undefined, block(), block().date)
    draft.allocations[0].minutes = '20'; draft.understanding = '5'
    const changed = changeSessionOutcome(draft, 'changed', block().moduleId)
    expect(changed.allocations[0]).toMatchObject({ moduleId: '', minutes: '20' })
    const returned = changeSessionOutcome(changed, 'partial', block().moduleId)
    expect(returned.allocations[0]).toMatchObject({ moduleId: block().moduleId, minutes: '20' })
    const skipped = changeSessionOutcome(returned, 'skipped', block().moduleId)
    const command = buildSessionCommand(skipped, { block: block(), timeZone: 'Europe/Berlin', now })
    expect(command.session.allocations).toEqual([])
    expect(command.session.feedback).toBeNull()
  })
})
