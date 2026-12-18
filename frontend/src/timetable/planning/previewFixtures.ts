import { vi } from 'vitest'
import { LocalStorageModuleRepository } from '../../modules/localStorageModuleRepository'
import { ModuleService } from '../../modules/module.service'
import { ModuleStore } from '../../modules/module.store'
import { LocalStorageLearningBlockRepository } from '../learning-blocks/repository'
import { LearningBlockService } from '../learning-blocks/service'
import { LearningBlockStore } from '../learning-blocks/store'
import { LocalStoragePlanningRepository } from './localStoragePlanningRepository'
import { PlanningService } from './service'
import { PlanningStore } from './store'
import { fixture, id, timestamp } from './engine/fixtures'
import { LocalAcceptanceDataReader } from './acceptance'

export async function previewFixture(twoModules = false, existing = false) {
  const data = new Map<string, string>()
  const storage = { getItem: vi.fn((key: string) => data.get(key) ?? null), setItem: vi.fn((key: string, value: string) => { data.set(key, value) }) }
  let sequence = 0
  const moduleRepository = new LocalStorageModuleRepository({ storage, now: () => timestamp, createId: () => id(++sequence) })
  const modules = new ModuleStore(new ModuleService(moduleRepository))
  await modules.ensureLoaded()
  const first = await modules.create({ name: 'Mathematik', examDate: '2026-12-01', creditPoints: 5, difficulty: 'medium', examAttempt: 1 })
  if (twoModules) await modules.create({ name: 'Physik', examDate: null, creditPoints: 5, difficulty: 'hard', examAttempt: 1 })
  const blockRepository = new LocalStorageLearningBlockRepository({ storage, now: () => timestamp, createId: () => id(100 + ++sequence) })
  const acceptanceClock = { instant: '2026-11-09T07:00:00.000Z' }
  const acceptanceReader = new LocalAcceptanceDataReader(storage)
  const blocks = new LearningBlockStore(new LearningBlockService(blockRepository, moduleId => modules.getSnapshot().modules.some(module => module.id === moduleId),
    { reader: acceptanceReader, now: () => acceptanceClock.instant }))
  await blocks.ensureLoaded()
  if (existing) await blocks.create({ moduleId: first.id, date: '2026-11-09', startTime: '09:00', endTime: '10:00', goal: 'Manueller Termin' })
  const settings = fixture().settings
  if (twoModules) settings.moduleDemands.push({ ...settings.moduleDemands[0], moduleId: id(2) })
  settings.commitments = [{ id: id(50), title: 'Arbeit', category: 'work', moduleId: null, startTime: '11:00', endTime: '12:00', schedule: { kind: 'once', date: '2026-11-09' } }]
  const planningRepository = new LocalStoragePlanningRepository({ storage, now: () => timestamp })
  const planning = new PlanningStore(new PlanningService(planningRepository, moduleId => modules.getSnapshot().modules.some(module => module.id === moduleId)))
  await planning.ensureLoaded()
  await planning.save(settings, 0)
  const writes = { create: vi.spyOn(blockRepository, 'create'), update: vi.spyOn(blockRepository, 'update'), remove: vi.spyOn(blockRepository, 'remove'), accept: vi.spyOn(blockRepository, 'acceptPlan') }
  storage.setItem.mockClear()
  return { data, storage, moduleRepository, blockRepository, planningRepository, acceptanceClock, acceptanceReader, writes, sources: { modules, blocks, planning },
    week: '2026-11-09', instant: '2026-11-09T07:00:00.000Z' }
}
