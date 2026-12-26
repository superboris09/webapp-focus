import { describe, expect, it } from 'vitest'
import {
  advanceDropPulses,
  beamGeometry,
  beamHeadY,
  beamSpread,
  decayDropEnergy,
  flickerFactor,
  isScrollableContainer,
  scrollDropImpulse,
  scrollRatio,
  spawnDropPulse,
  virtualScrollProgress,
} from './fireBeamMotion'

describe('fire beam motion', () => {
  it('computes clamped scroll ratio safely when content fits or overflows', () => {
    expect(scrollRatio(0, 800, 800)).toBe(0)
    expect(scrollRatio(200, 600, 800)).toBe(0)
    expect(scrollRatio(0, 2400, 800)).toBe(0)
    expect(scrollRatio(800, 2400, 800)).toBe(0.5)
    expect(scrollRatio(2000, 2400, 800)).toBe(1)
  })

  it('positions the initial torch head in the upper viewport and descends monotonically on scroll', () => {
    const top = beamHeadY(0, 900, 68)
    const mid = beamHeadY(0.5, 900, 68)
    const bottom = beamHeadY(1, 900, 68)
    expect(top).toBeGreaterThanOrEqual(116)
    expect(top).toBeLessThan(260)
    expect(mid).toBeGreaterThan(top)
    expect(bottom).toBeGreaterThan(mid)
    expect(bottom).toBeLessThan(900)
  })

  it('boosts drop energy only on downward scroll and decays smoothly to zero', () => {
    const boosted = scrollDropImpulse(120, 0)
    expect(boosted).toBeGreaterThan(0.3)
    expect(scrollDropImpulse(-120, boosted)).toBe(boosted)
    expect(scrollDropImpulse(1200, boosted)).toBeLessThanOrEqual(1)

    const decayed = decayDropEnergy(boosted, 0.2)
    expect(decayed).toBeLessThan(boosted)
    expect(decayDropEnergy(0.002, 0.1)).toBe(0)
  })

  it('advances downward dropping fire pulses and retires faded ones', () => {
    const pulse = spawnDropPulse(260, 68, 160, 1.2)
    const moved = advanceDropPulses([pulse], 0.1, 900)
    expect(moved).toHaveLength(1)
    expect(moved[0].y).toBeGreaterThan(pulse.y)
    expect(moved[0].intensity).toBeLessThan(pulse.intensity)

    const retired = advanceDropPulses(
      [{ y: 1200, speed: 500, length: 90, width: 10, intensity: 0.5, seed: 0 }],
      0.1,
      900,
    )
    expect(retired).toHaveLength(0)
  })

  it('tucks the fire rail cleanly to the edge on narrow mobile viewports', () => {
    const desktop = beamGeometry(1440)
    const mobile = beamGeometry(390)
    expect(desktop.narrow).toBe(false)
    expect(desktop.flameScale).toBe(1)
    expect(mobile.narrow).toBe(true)
    expect(mobile.flameScale).toBeLessThan(0.7)
    expect(390 - mobile.railX).toBeLessThanOrEqual(12)
  })

  it('widens castle light cone when dropping and keeps subtle organic flicker', () => {
    const calm = beamSpread(0, 1280)
    const dropping = beamSpread(0.9, 1280)
    expect(dropping.coneReach).toBeGreaterThan(calm.coneReach)
    expect(dropping.ambientGlow).toBeGreaterThan(calm.ambientGlow)

    for (let t = 0; t < 10; t += 0.37) {
      const f = flickerFactor(t)
      expect(f).toBeGreaterThan(0.9)
      expect(f).toBeLessThan(1.1)
    }
  })

  it('detects genuinely scrollable inner containers and advances virtual scroll progress on short screens', () => {
    expect(isScrollableContainer(800, 800)).toBe(false)
    expect(isScrollableContainer(820, 800)).toBe(false)
    expect(isScrollableContainer(900, 800)).toBe(true)

    const down = virtualScrollProgress(0, 225, 900)
    expect(down).toBeCloseTo(0.25, 5)
    expect(virtualScrollProgress(down, -225, 900)).toBeCloseTo(0, 5)
    expect(virtualScrollProgress(0.9, 500, 900)).toBe(1)
    expect(virtualScrollProgress(0.1, -500, 900)).toBe(0)
  })
})
