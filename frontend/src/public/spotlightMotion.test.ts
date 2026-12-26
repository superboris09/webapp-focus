import { describe, expect, it } from 'vitest'
import { follow, openingFade, spotlightMask } from './spotlightMotion'

describe('spotlight motion', () => {
  it('eases the spotlight toward the pointer', () => {
    expect(follow(0, 100, 0.1)).toBe(10)
    expect(follow(10, 100, 0.1)).toBe(19)
  })

  it('fades the opening field as the hero scrolls away', () => {
    expect(openingFade(68, 800, 68)).toBe(0)
    expect(openingFade(-800, 800, 68)).toBe(1)
    expect(openingFade(-200, 800, 68)).toBeGreaterThan(0)
    expect(openingFade(-200, 800, 68)).toBeLessThan(1)
  })

  it('hides the reveal until the pointer is on the page', () => {
    expect(spotlightMask(-999, -999)).toContain('transparent')
    expect(spotlightMask(120, 80)).toContain('circle 260px at 120px 80px')
  })
})
