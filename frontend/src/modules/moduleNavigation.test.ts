import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { demoModuleNavigation, timetableModuleNavigation } from './moduleNavigation.ts'

beforeEach(() => { (globalThis as { __focusLanguage?: 'de' | 'en' }).__focusLanguage = 'de' })
afterEach(() => { (globalThis as { __focusLanguage?: 'de' | 'en' }).__focusLanguage = 'en' })

describe('Navigation der Modulbereiche', () => {
  it('behält die bisherigen Demo-Adressen bei', () => {
    assert.equal(demoModuleNavigation.overview, '/demo/modules')
    assert.equal(demoModuleNavigation.create, '/demo/modules/new')
    assert.equal(demoModuleNavigation.detail('id'), '/demo/modules/id')
    assert.equal(demoModuleNavigation.edit('id'), '/demo/modules/id/edit')
  })
  it('verwendet Timetable als Übersicht und eigene Modulunterseiten', () => {
    assert.equal(timetableModuleNavigation.overview, '/timetable/modules')
    assert.equal(timetableModuleNavigation.create, '/timetable/modules/new')
    assert.equal(timetableModuleNavigation.detail('id'), '/timetable/modules/id')
    assert.equal(timetableModuleNavigation.edit('id'), '/timetable/modules/id/edit')
  })
  it('kodiert IDs als einzelne Pfadsegmente', () => {
    assert.equal(timetableModuleNavigation.detail('a/b?x'), '/timetable/modules/a%2Fb%3Fx')
  })
})
