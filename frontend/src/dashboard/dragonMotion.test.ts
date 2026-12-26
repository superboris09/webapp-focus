import { describe, expect, it } from 'vitest'
import {
  DRAGON_FIRE_DURATION,
  DRAGON_FIRE_INTERVAL,
  DRAGON_INTRO_DURATION,
  dragonFireState,
  dragonGazeAngles,
  dragonIntroState,
} from './dragonMotion'

describe('dragon right-side entrance, gaze tracking, and fire breath choreography', () => {
  it('slides slowly in from the right edge once, fading in background scales and dragon head before settling permanently', () => {
    const start = dragonIntroState(0, false)
    const early = dragonIntroState(0.7, false)
    const mid = dragonIntroState(2.0, false)
    const nearEnd = dragonIntroState(3.4, false)
    const settled = dragonIntroState(DRAGON_INTRO_DURATION + 4, false)

    // Starts off-screen to the right and hidden.
    expect(start.fadeOpacity).toBe(0)
    expect(start.slideOffsetX).toBe(1)
    expect(start.headReveal).toBe(0)
    expect(start.eyeGlow).toBe(0)

    // Early entrance: scales backdrop and faded silhouette begin gliding left from the right edge.
    expect(early.fadeOpacity).toBeGreaterThan(0.35)
    expect(early.scalesBackdropOpacity).toBeGreaterThan(0.3)
    expect(early.slideOffsetX).toBeLessThan(1)
    expect(early.slideOffsetX).toBeGreaterThan(0.4)

    // Mid-entrance: continues moving monotonically toward final perch as head and eyes emerge.
    expect(mid.slideOffsetX).toBeLessThan(early.slideOffsetX)
    expect(mid.headReveal).toBeGreaterThan(early.headReveal)
    expect(mid.eyeGlow).toBeGreaterThan(0.2)

    // Near clear-out and permanent settled finish (never loops back).
    expect(nearEnd.slideOffsetX).toBeLessThan(mid.slideOffsetX)
    expect(nearEnd.headReveal).toBeGreaterThan(0.9)
    expect(nearEnd.eyeGlow).toBeGreaterThan(0.95)
    expect(settled.settled).toBe(true)
    expect(settled.progress).toBe(1)
    expect(settled.slideOffsetX).toBe(0)
    expect(settled.hazeOpacity).toBe(0)
    expect(settled.headReveal).toBe(1)
    expect(settled.eyeGlow).toBe(1)
    expect(settled.scalesBackdropOpacity).toBe(1)
  })

  it('snaps directly to settled clear pose when reduced motion is enabled', () => {
    const reduced = dragonIntroState(0, true)
    expect(reduced.settled).toBe(true)
    expect(reduced.slideOffsetX).toBe(0)
    expect(reduced.headReveal).toBe(1)
    expect(reduced.eyeGlow).toBe(1)
    expect(reduced.scalesBackdropOpacity).toBe(1)
    expect(reduced.hazeOpacity).toBe(0)
  })

  it('tracks top, middle, and bottom feature options smoothly in pitch and pupil direction', () => {
    const top = dragonGazeAngles(0.24, 0.2, 0.68, 0.46)
    const middle = dragonGazeAngles(0.24, 0.46, 0.68, 0.46)
    const bottom = dragonGazeAngles(0.24, 0.82, 0.68, 0.46)

    expect(top.pitch).toBeLessThan(middle.pitch)
    expect(bottom.pitch).toBeGreaterThan(middle.pitch)
    expect(top.pupilY).toBeLessThan(0)
    expect(bottom.pupilY).toBeGreaterThan(0)
    expect(middle.pupilX).toBeLessThan(0)
  })

  it('blows fire every 5 seconds after settling and stays idle under reduced motion', () => {
    expect(DRAGON_FIRE_INTERVAL).toBe(5)
    expect(dragonFireState(0, false).phase).toBe('idle')
    expect(dragonFireState(4.99, false).phase).toBe('idle')

    const inhale = dragonFireState(5.12, false)
    expect(inhale.phase).toBe('inhale')
    expect(inhale.cycleIndex).toBe(1)
    expect(inhale.jawOpen).toBeGreaterThan(0)
    expect(inhale.throatGlow).toBeGreaterThan(0)

    const breathe = dragonFireState(5.65, false)
    expect(breathe.phase).toBe('breathe')
    expect(breathe.jawOpen).toBeGreaterThan(0.85)
    expect(breathe.flameIntensity).toBeGreaterThan(0.8)

    const exhale = dragonFireState(5.0 + 1.5, false)
    expect(exhale.phase).toBe('exhale')
    expect(exhale.throatGlow).toBeLessThan(1)

    const between = dragonFireState(5.0 + DRAGON_FIRE_DURATION + 0.2, false)
    expect(between.phase).toBe('idle')
    expect(between.flameIntensity).toBe(0)

    // Repeats cleanly at 10s, 15s, ...
    const secondBurst = dragonFireState(10.65, false)
    expect(secondBurst.phase).toBe('breathe')
    expect(secondBurst.cycleIndex).toBe(2)

    expect(dragonFireState(5.65, true).phase).toBe('idle')
  })
})
