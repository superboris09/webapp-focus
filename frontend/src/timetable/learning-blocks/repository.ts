import { isModuleId, isRecord, isTimestamp } from '../../modules/module.validation.ts'
import type { LearningBlock, LearningBlockInput } from './types.ts'
import { assertNoOverlap, normalizeBlock, parseBlock } from './validation.ts'

export interface LearningBlockRepository {
  list(): Promise<LearningBlock[]>
  create(input: LearningBlockInput): Promise<LearningBlock>
  update(id: string, input: LearningBlockInput): Promise<LearningBlock>
  remove(id: string): Promise<void>
}

export class LearningBlockNotFoundError extends Error {
  constructor() { super('Dieser Lernblock wurde nicht gefunden. Bitte den Kalender neu laden.'); this.name = 'LearningBlockNotFoundError' }
}

export class LearningBlockStorageError extends Error {
  constructor(message: string, cause: unknown) { super(message, { cause }); this.name = 'LearningBlockStorageError' }
}

export const LEARNING_BLOCK_STORAGE_KEY = 'focus.demo.learningBlocks'
type Options = { storage?: Pick<Storage, 'getItem' | 'setItem'>; createId?: () => string; now?: () => string }

export class LocalStorageLearningBlockRepository implements LearningBlockRepository {
  private readonly options: Options
  constructor(options: Options = {}) { this.options = options }

  private read(): LearningBlock[] {
    try {
      const raw = (this.options.storage ?? globalThis.localStorage).getItem(LEARNING_BLOCK_STORAGE_KEY)
      if (raw === null) return []
      const data: unknown = JSON.parse(raw)
      if (!isRecord(data) || data.version !== 1 || !Array.isArray(data.blocks)) throw new Error('Unbekannte Datenversion.')
      const blocks = data.blocks.map(parseBlock)
      if (new Set(blocks.map(block => block.id)).size !== blocks.length) throw new Error('Doppelte Lernblock-IDs.')
      for (const block of blocks) assertNoOverlap(block, blocks, block.id)
      return blocks
    } catch (cause) {
      throw new LearningBlockStorageError('Lernblöcke konnten nicht gelesen werden. Vorhandene Daten werden nicht überschrieben.', cause)
    }
  }

  private write(blocks: LearningBlock[]): void {
    try {
      (this.options.storage ?? globalThis.localStorage).setItem(LEARNING_BLOCK_STORAGE_KEY, JSON.stringify({ version: 1, blocks }))
    } catch (cause) {
      throw new LearningBlockStorageError('Der Lernblock konnte nicht gespeichert werden. Bitte erneut versuchen.', cause)
    }
  }

  private now(): string {
    const now = (this.options.now ?? (() => new Date().toISOString()))()
    if (!isTimestamp(now)) throw new Error('Ungültiger Zeitstempel.')
    return now
  }

  async list(): Promise<LearningBlock[]> { return this.read() }

  async create(input: LearningBlockInput): Promise<LearningBlock> {
    const normalized = normalizeBlock(input)
    const blocks = this.read()
    assertNoOverlap(normalized, blocks)
    const id = (this.options.createId ?? (() => globalThis.crypto.randomUUID()))()
    if (!isModuleId(id) || blocks.some(block => block.id === id)) throw new Error('Ungültige oder doppelte Lernblock-ID.')
    const now = this.now()
    const block = { ...normalized, id, createdAt: now, updatedAt: now }
    this.write([...blocks, block])
    return block
  }

  async update(id: string, input: LearningBlockInput): Promise<LearningBlock> {
    const normalized = normalizeBlock(input)
    const blocks = this.read()
    const current = blocks.find(block => block.id === id)
    if (!current) throw new LearningBlockNotFoundError()
    assertNoOverlap(normalized, blocks, id)
    const block = { ...normalized, id: current.id, createdAt: current.createdAt, updatedAt: [current.updatedAt, this.now()].sort().at(-1)! }
    this.write(blocks.map(item => item.id === id ? block : item))
    return block
  }

  async remove(id: string): Promise<void> {
    const blocks = this.read()
    if (!blocks.some(block => block.id === id)) throw new LearningBlockNotFoundError()
    this.write(blocks.filter(block => block.id !== id))
  }
}
