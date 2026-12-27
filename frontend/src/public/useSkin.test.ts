import { describe, expect, it } from 'vitest'
import { isSkin, skinAfterWrite, skinForFocusEvent, type FocusSkin } from './useSkin'

describe('skin updates', () => {
  it('keeps the skin that was just chosen when storage throws', () => {
    const stored: FocusSkin = 'dragon'
    const applied = skinAfterWrite('classic', () => {
      throw new Error('storage unavailable')
    })
    expect(applied).toBe('classic')
    expect(skinForFocusEvent(new CustomEvent('focus-skin', { detail: applied }), () => stored)).toBe('classic')
  })

  it('accepts only the known skins', () => {
    expect(isSkin('dragon')).toBe(true)
    expect(isSkin('particle')).toBe(true)
    expect(isSkin('classic')).toBe(true)
    expect(isSkin('forest')).toBe(false)
    expect(skinForFocusEvent(new Event('focus-skin'), () => 'dragon')).toBe('dragon')
  })
})
