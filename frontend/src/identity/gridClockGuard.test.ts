import { describe, expect, it, vi } from 'vitest'
import { browserSupportsWebGL, runClock } from './gridClockGuard'

describe('signup clock guard', () => {
  it('does not construct a renderer when WebGL is unavailable', () => {
    expect(browserSupportsWebGL()).toBe(false)
    const start = vi.fn()
    const cleanup = runClock(true, { supported: () => false, start })
    expect(start).not.toHaveBeenCalled()
    expect(() => cleanup()).not.toThrow()
  })

  it('still attempts the clock in reduced motion, and a WebGL throw does not escape', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const start = vi.fn((reduced: boolean) => {
      expect(reduced).toBe(true)
      throw new Error('webgl context')
    })
    let cleanup: () => void = () => {}
    expect(() => {
      cleanup = runClock(true, { supported: () => true, start })
    }).not.toThrow()
    expect(start).toHaveBeenCalledOnce()
    expect(() => cleanup()).not.toThrow()
    error.mockRestore()
  })
})
