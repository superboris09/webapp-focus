import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { LEARNING_BLOCK_STORAGE_KEY, LocalStorageLearningBlockRepository, LearningBlockStorageError, PlanAcceptanceConflictError } from './repository'
import { block, id } from '../planning/engine/fixtures'
import { previewFixture } from '../planning/previewFixtures'
import type { PlanAcceptanceBatch } from './acceptance.types'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

function legacy() { const { source: _source, ...value } = block(); return value }
const acceptedAt = '2026-11-09T07:00:00.000Z'
function batch(): PlanAcceptanceBatch {
  return { planId: 'plan/test', requestFingerprint: 'a'.repeat(64), acceptedAt, expectedBlocks: [], expectedSourceVersion: 'test-snapshot', expectedPlanningRevision: 1, proposals: [
    { proposalBlockId: 'proposal/1', input: { moduleId: id(1), date: '2026-11-09', startTime: '09:00', endTime: '10:00', goal: 'Erstes Ziel' } },
    { proposalBlockId: 'proposal/2', input: { moduleId: id(1), date: '2026-11-10', startTime: '09:00', endTime: '10:00', goal: 'Zweites Ziel' } },
  ] }
}

describe('V1/V2-Kompatibilität ohne Migration beim Laden', () => {
  it('liest echte V1-Daten unverändert als manuell und schreibt weder beim Laden noch bei Wiederherstellung', async () => {
    const { data, storage } = await previewFixture()
    const raw = JSON.stringify({ version: 1, blocks: [legacy()] })
    data.set(LEARNING_BLOCK_STORAGE_KEY, raw)
    const repository = new LocalStorageLearningBlockRepository({ storage })
    expect(await repository.list()).toEqual([{ ...legacy(), source: 'manual' }])
    expect(await new LocalStorageLearningBlockRepository({ storage }).list()).toEqual(await repository.list())
    expect(await repository.getPlanAcceptance('unknown')).toBeNull()
    expect(data.get(LEARNING_BLOCK_STORAGE_KEY)).toBe(raw)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('migriert erst beim erfolgreichen Schreiben und erhält alle bisherigen Daten und fremden Schlüssel', async () => {
    const { data, storage } = await previewFixture()
    data.set(LEARNING_BLOCK_STORAGE_KEY, JSON.stringify({ version: 1, blocks: [legacy()] }))
    const foreign = new Map([...data].filter(([key]) => key !== LEARNING_BLOCK_STORAGE_KEY))
    const repository = new LocalStorageLearningBlockRepository({ storage, createId: () => id(200), now: () => acceptedAt })
    await repository.create({ moduleId: id(1), date: '2026-11-11', startTime: '14:00', endTime: '15:00', goal: 'Neu' })
    const saved = JSON.parse(data.get(LEARNING_BLOCK_STORAGE_KEY)!)
    expect(saved.version).toBe(3)
    expect(saved.acceptedPlans).toEqual([])
    expect(saved.blocks[0]).toEqual({ ...legacy(), source: 'manual' })
    expect(saved.blocks[1].source).toBe('manual')
    expect(storage.setItem).toHaveBeenCalledTimes(1)
    for (const [key, raw] of foreign) expect(data.get(key)).toBe(raw)
    expect(await new LocalStorageLearningBlockRepository({ storage }).list()).toEqual(saved.blocks)
  })
  it('lässt eine fehlgeschlagene Migration und den sichtbaren Altbestand vollständig unverändert', async () => {
    const { data, storage } = await previewFixture()
    const raw = JSON.stringify({ version: 1, blocks: [legacy()] })
    data.set(LEARNING_BLOCK_STORAGE_KEY, raw)
    storage.setItem.mockImplementationOnce(() => { throw new Error('QuotaExceededError') })
    const repository = new LocalStorageLearningBlockRepository({ storage })
    await expect(repository.update(id(101), { ...legacy(), goal: 'Änderung' })).rejects.toBeInstanceOf(LearningBlockStorageError)
    expect(data.get(LEARNING_BLOCK_STORAGE_KEY)).toBe(raw)
    expect(await repository.list()).toEqual([{ ...legacy(), source: 'manual' }])
  })
  it('erlaubt manuelles Bearbeiten und Löschen alter Blöcke unter V3', async () => {
    const { data, storage } = await previewFixture()
    data.set(LEARNING_BLOCK_STORAGE_KEY, JSON.stringify({ version: 1, blocks: [legacy()] }))
    const repository = new LocalStorageLearningBlockRepository({ storage, now: () => acceptedAt })
    const updated = await repository.update(id(101), { ...legacy(), goal: 'Bearbeitet' })
    expect(updated).toMatchObject({ source: 'manual', id: id(101), createdAt: legacy().createdAt, goal: 'Bearbeitet' })
    await repository.remove(updated.id)
    expect(await repository.list()).toEqual([])
    expect(JSON.parse(data.get(LEARNING_BLOCK_STORAGE_KEY)!).version).toBe(3)
  })
  it.each([
    '{', JSON.stringify({ version: 3, blocks: [] }), JSON.stringify({ version: 2, blocks: [] }),
    JSON.stringify({ version: 2, blocks: [legacy()], acceptedPlans: [] }),
    JSON.stringify({ version: 2, blocks: [{ ...legacy(), source: 'manual', planId: 'spoof' }], acceptedPlans: [] }),
    JSON.stringify({ version: 2, blocks: [], acceptedPlans: [{ planId: 'bad' }] }),
    JSON.stringify({ version: 1, blocks: [{ ...legacy(), source: 'planner', planId: 'x', proposalBlockId: 'y', acceptedAt: legacy().createdAt }] }),
  ])('überschreibt beschädigte oder unbekannte Daten niemals (%#)', async raw => {
    const { data, storage } = await previewFixture()
    data.set(LEARNING_BLOCK_STORAGE_KEY, raw)
    const repository = new LocalStorageLearningBlockRepository({ storage })
    await expect(repository.list()).rejects.toBeInstanceOf(LearningBlockStorageError)
    await expect(repository.create(batch().proposals[0].input)).rejects.toBeInstanceOf(LearningBlockStorageError)
    await expect(repository.update(id(101), batch().proposals[0].input)).rejects.toBeInstanceOf(LearningBlockStorageError)
    await expect(repository.remove(id(101))).rejects.toBeInstanceOf(LearningBlockStorageError)
    await expect(repository.acceptPlan(batch(), () => undefined)).rejects.toBeInstanceOf(LearningBlockStorageError)
    expect(data.get(LEARNING_BLOCK_STORAGE_KEY)).toBe(raw)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
})

describe('Eine validierte Sammelschreiboperation für den gesamten Bestand', () => {
  it.each(['missing-receipt', 'wrong-proposal', 'duplicate-plan', 'wrong-source'] as const)('überschreibt nachträglich beschädigte Herkunftsprotokolle nicht: %s', async corruption => {
    const { storage, data, blockRepository } = await previewFixture()
    await blockRepository.acceptPlan(batch(), () => undefined)
    const state = JSON.parse(data.get(LEARNING_BLOCK_STORAGE_KEY)!)
    if (corruption === 'missing-receipt') state.acceptedPlans = []
    if (corruption === 'wrong-proposal') state.acceptedPlans[0].proposalBlockIds[0] = 'wrong'
    if (corruption === 'duplicate-plan') state.acceptedPlans.push(state.acceptedPlans[0])
    if (corruption === 'wrong-source') { state.blocks[0].source = 'manual'; delete state.blocks[0].planId; delete state.blocks[0].proposalBlockId; delete state.blocks[0].acceptedAt }
    const raw = JSON.stringify(state)
    data.set(LEARNING_BLOCK_STORAGE_KEY, raw); storage.setItem.mockClear()
    await expect(blockRepository.list()).rejects.toBeInstanceOf(LearningBlockStorageError)
    await expect(blockRepository.remove(state.blocks[0].id)).rejects.toBeInstanceOf(LearningBlockStorageError)
    await expect(blockRepository.acceptPlan(batch(), () => undefined)).rejects.toBeInstanceOf(LearningBlockStorageError)
    expect(data.get(LEARNING_BLOCK_STORAGE_KEY)).toBe(raw)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('schreibt alle neuen Blöcke und genau ein Übernahmeprotokoll gemeinsam', async () => {
    const { storage } = await previewFixture()
    let sequence = 200
    const repository = new LocalStorageLearningBlockRepository({ storage, createId: () => id(sequence++) })
    const validate = vi.fn()
    const result = await repository.acceptPlan(batch(), validate)
    expect(result.blocks).toHaveLength(2)
    expect(result.receipt.proposalBlockIds).toEqual(['proposal/1', 'proposal/2'])
    expect(result.blocks.every(block => block.source === 'planner' && block.planId === 'plan/test' && block.acceptedAt === acceptedAt)).toBe(true)
    expect(validate).toHaveBeenCalledTimes(1)
    expect(storage.setItem).toHaveBeenCalledTimes(1)
    expect(await repository.getPlanAcceptance('plan/test')).toEqual(result.receipt)
  })
  it('speichert bei einem ungültigen zweiten Block keinen ersten Block', async () => {
    const { storage, data } = await previewFixture()
    const input = batch()
    input.proposals[1].input = { ...input.proposals[0].input, startTime: '09:30', endTime: '10:30' }
    const before = new Map(data)
    await expect(new LocalStorageLearningBlockRepository({ storage }).acceptPlan(input, () => undefined)).rejects.toThrow(/Überschneidung/)
    expect(data).toEqual(before)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('speichert bei einer doppelten neu erzeugten ID keinen Teilbestand', async () => {
    const { storage, data } = await previewFixture()
    const before = new Map(data)
    await expect(new LocalStorageLearningBlockRepository({ storage, createId: () => id(200) }).acceptPlan(batch(), () => undefined)).rejects.toThrow(/doppelte/)
    expect(data).toEqual(before)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('verweigert das Schreiben bei verletzten letzten Vorbedingungen oder verändertem Bestand', async () => {
    const { storage, blockRepository, sources } = await previewFixture()
    await expect(blockRepository.acceptPlan(batch(), () => { throw new PlanAcceptanceConflictError() })).rejects.toBeInstanceOf(PlanAcceptanceConflictError)
    expect(storage.setItem).not.toHaveBeenCalled()
    await sources.blocks.create({ ...batch().proposals[0].input, startTime: '15:00', endTime: '16:00' })
    storage.setItem.mockClear()
    await expect(blockRepository.acceptPlan(batch(), () => undefined)).rejects.toBeInstanceOf(PlanAcceptanceConflictError)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
  it('erhält das Protokoll beim Bearbeiten/Löschen und erzeugt bei einer Wiederholung keine gelöschten Blöcke neu', async () => {
    const { storage, blockRepository } = await previewFixture()
    const input = batch(), accepted = await blockRepository.acceptPlan(input, () => undefined)
    const first = accepted.blocks[0]
    const edited = await blockRepository.update(first.id, { ...first, date: '2026-11-13', goal: 'Manuell nachbearbeitet', source: 'manual' } as typeof first)
    expect(edited).toMatchObject({ source: 'planner', planId: 'plan/test', proposalBlockId: 'proposal/1', acceptedAt })
    await blockRepository.remove(first.id)
    storage.setItem.mockClear()
    const repeated = await new LocalStorageLearningBlockRepository({ storage }).acceptPlan(input, () => { throw new Error('Nicht erneut prüfen/schreiben') })
    expect(repeated.alreadyAccepted).toBe(true)
    expect(repeated.blocks).toHaveLength(1)
    expect(repeated.blocks.some(block => block.id === first.id)).toBe(false)
    expect(storage.setItem).not.toHaveBeenCalled()
    const reserved = new LocalStorageLearningBlockRepository({ storage, createId: () => first.id })
    await expect(reserved.create({ ...first, date: '2026-11-15' })).rejects.toThrow(/doppelte/)
  })
})
