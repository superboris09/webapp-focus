import { describe, expect, it } from 'vitest'
import { DEFAULT_NEXT_PATH, returnQuery, safeNextPath } from './returnPath'

describe('login and signup next path', () => {
  it('keeps a same-origin path and defaults to the timer', () => {
    expect(safeNextPath(null)).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath(undefined)).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath('')).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath('   ')).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath('/notes')).toBe('/notes')
    expect(safeNextPath('  /notes/d/abc  ')).toBe('/notes/d/abc')
    expect(safeNextPath('/timer?range=week')).toBe('/timer?range=week')
    expect(safeNextPath('/')).toBe('/')
    expect(DEFAULT_NEXT_PATH).toBe('/timer')
  })

  it('rejects protocol-relative URLs, schemes, and backslashes', () => {
    expect(safeNextPath('//evil.example')).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath('///evil.example')).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath('https://evil.example/notes')).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath('HTTP://evil.example')).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath('javascript:alert(1)')).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath('notes')).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath('\\notes')).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath('/notes\\..\\login')).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath('/\\evil.example')).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath('/%2F%2Fevil.example')).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath('/%5Cnotes')).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath('/notes/https://evil.example')).toBe(DEFAULT_NEXT_PATH)
    expect(safeNextPath('/notes\n/login')).toBe(DEFAULT_NEXT_PATH)
  })

  it('only forwards a valid next query between login and signup', () => {
    expect(returnQuery(null)).toBe('')
    expect(returnQuery('/notes')).toBe(`?next=${encodeURIComponent('/notes')}`)
    expect(returnQuery('//evil.example')).toBe('')
    expect(returnQuery('https://evil.example')).toBe('')
    expect(returnQuery('/foo\\bar')).toBe('')
  })
})
