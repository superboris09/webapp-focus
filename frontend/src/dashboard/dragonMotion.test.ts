import { describe, expect, it } from 'vitest'
import {
  DRAGON_FIRE_DURATION,
  DRAGON_FIRE_INTERVAL,
  DRAGON_INTRO_DURATION,
  dragonFireState,
  dragonGazeAngles,
  dragonIntroState,
  project3D,
  sampleDragonSpine,
} from './dragonMotion'

describe('dragon 3D entrance, gaze tracking, and fire breath choreography', () => {
  it('shows distant swirling scales first with the head in shadows, then reveals head and eyes as it approaches in 3D', () => {
    const start = dragonIntroState(0, false)
    const earlyFade = dragonIntroState(0.85, false)
    const midSwirl = dragonIntroState(2.4, false)
    const nearClear = dragonIntroState(3.7, false)
    const settled = dragonIntroState(DRAGON_INTRO_DURATION + 4, false)

    // Initial fade-in: scales visible from far away while head and eyes stay shrouded in shadows.
    expect(start.fadeOpacity).toBe(0)
    expect(earlyFade.scalesOpacity).toBeGreaterThan(0.6)
    expect(earlyFade.headReveal).toBe(0)
    expect(earlyFade.eyeGlow).toBe(0)
    expect(earlyFade.approachZ).toBeGreaterThan(4.2)

    // Mid-swirl: dragon lunges closer in 3D perspective (smaller Z => larger projected scale) and head/eyes emerge.
    expect(midSwirl.approachZ).toBeLessThan(earlyFade.approachZ)
    expect(midSwirl.headReveal).toBeGreaterThan(0.2)
    expect(midSwirl.eyeGlow).toBeGreaterThan(0.05)
    expect(midSwirl.swirlTurns).toBeGreaterThan(earlyFade.swirlTurns)

    // Near clear-out and settled one-time finish (never loops back to intro).
    expect(nearClear.approachZ).toBeLessThan(midSwirl.approachZ)
    expect(nearClear.headReveal).toBeGreaterThan(0.9)
    expect(nearClear.eyeGlow).toBeGreaterThan(0.9)
    expect(settled.settled).toBe(true)
    expect(settled.progress).toBe(1)
    expect(settled.hazeOpacity).toBe(0)
    expect(settled.headReveal).toBe(1)
    expect(settled.eyeGlow).toBe(1)
    expect(settled.swirlAmplitude).toBe(0)

    // True 3D perspective: closer Z projects larger on screen.
    const farProj = project3D({ x: 0.4, y: 0, z: earlyFade.approachZ }, 900, 450, 620)
    const closeProj = project3D({ x: 0.4, y: 0, z: settled.approachZ }, 900, 450, 620)
    expect(closeProj.scale).toBeGreaterThan(farProj.scale * 3)
  })

  it('snaps directly to settled clear pose when reduced motion is enabled', () => {
    const reduced = dragonIntroState(0, true)
    expect(reduced.settled).toBe(true)
    expect(reduced.headReveal).toBe(1)
    expect(reduced.eyeGlow).toBe(1)
    expect(reduced.hazeOpacity).toBe(0)
    expect(reduced.swirlAmplitude).toBe(0)
  })

  it('swirls spine segments through 3D depth during entrance and settles into an S-curved neck receding in Z', () => {
    const head = { x: 0.12, y: -0.04, z: 1.18 }
    const settled = dragonIntroState(DRAGON_INTRO_DURATION + 1, false)
    const neck = sampleDragonSpine(0, settled, 5, 0, 0, head)
    const tail = sampleDragonSpine(1, settled, 5, 0, 0, head)
    expect(tail.z).toBeGreaterThan(neck.z + 1.5)

    const early = dragonIntroState(1.0, false)
    const earlyNeck = sampleDragonSpine(0, early, 1, 0, 0, head)
    expect(earlyNeck.z).toBeGreaterThan(neck.z + 2)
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
