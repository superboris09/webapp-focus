import { describe, expect, it } from 'vitest'
import { themeAfterWrite, themeForFocusEvent, type FocusTheme } from './useTheme'

describe('theme updates', () => {
  it('keeps the theme that was just chosen when storage throws', () => {
    const stored: FocusTheme = 'dark'
    const applied = themeAfterWrite('day', () => {
      throw new Error('storage unavailable')
    })
    expect(applied).toBe('day')

    const event = new CustomEvent('focus-theme', { detail: applied })
    expect(themeForFocusEvent(event, () => stored)).toBe('day')
  })

  it('rereads storage only when the event does not carry a theme', () => {
    expect(themeForFocusEvent(new Event('focus-theme'), () => 'dark')).toBe('dark')
    expect(themeForFocusEvent(new CustomEvent('focus-theme', { detail: 'day' }), () => 'dark')).toBe('day')
  })
})
