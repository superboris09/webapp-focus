import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { CheckInRepository, CheckInRow } from './repository.js'
import { createCheckInService } from './service.js'

const ADA = '00000000-0000-4000-8000-0000000000aa'
const NOW = new Date('2026-11-18T21:25:00.000Z')
const ID = '00000000-0000-4000-8000-0000000000c1'

class MemoryCheckIns implements CheckInRepository {
  rows: CheckInRow[] = []

  insert(row: CheckInRow): void {
    this.rows.push({ ...row })
  }

  update(row: CheckInRow): boolean {
    const index = this.rows.findIndex((item) => item.id === row.id && item.studentId === row.studentId)
    if (index < 0) return false
    this.rows[index] = { ...row }
    return true
  }

  find(): CheckInRow | null {
    return null
  }

  findAny(id: string): CheckInRow | null {
    const row = this.rows.find((item) => item.id === id)
    return row ? { ...row } : null
  }

  list(): CheckInRow[] {
    return this.rows.map((row) => ({ ...row }))
  }
}

describe('check-in edit time', () => {
  it('does not let an older or different same-time copy replace a newer edit', () => {
    const repository = new MemoryCheckIns()
    const service = createCheckInService(repository, () => NOW)
    const created = service.save(ADA, {
      id: ID,
      energy: 'low',
      createdAt: '2026-11-18T21:00:00.000Z',
      updatedAt: '2026-11-18T21:20:00.000Z',
    })
    assert.equal(created.kept, false)
    assert.equal(created.view.updatedAt, '2026-11-18T21:20:00.000Z')

    const older = service.save(ADA, {
      id: ID,
      energy: 'great',
      note: 'stale',
      createdAt: '2026-11-18T21:00:00.000Z',
      updatedAt: '2026-11-18T21:10:00.000Z',
    })
    assert.equal(older.kept, true)
    assert.equal(older.view.energy, 'low')
    assert.equal(repository.rows[0]?.energy, 'low')

    const sameTime = service.save(ADA, {
      id: ID,
      energy: 'okay',
      createdAt: '2026-11-18T21:00:00.000Z',
      updatedAt: '2026-11-18T21:20:00.000Z',
    })
    assert.equal(sameTime.kept, true)
    assert.equal(repository.rows[0]?.energy, 'low')

    const sameCopy = service.save(ADA, {
      id: ID,
      energy: 'low',
      createdAt: '2026-11-18T21:00:00.000Z',
      updatedAt: '2026-11-18T21:20:00.000Z',
    })
    assert.equal(sameCopy.kept, false)
    assert.equal(repository.rows[0]?.energy, 'low')

    const newer = service.save(ADA, {
      id: ID,
      energy: 'great',
      note: 'edited',
      createdAt: '2026-11-18T21:00:00.000Z',
      updatedAt: '2026-11-18T21:24:00.000Z',
    })
    assert.equal(newer.kept, false)
    assert.equal(newer.view.energy, 'great')
    assert.equal(newer.view.note, 'edited')
    assert.equal(repository.rows[0]?.updatedAt, '2026-11-18T21:24:00.000Z')
  })
})
