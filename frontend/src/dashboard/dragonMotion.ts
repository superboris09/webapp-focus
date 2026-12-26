export const DRAGON_INTRO_DURATION = 4.0
export const DRAGON_FIRE_INTERVAL = 5.0
export const DRAGON_FIRE_DURATION = 1.85

export type DragonFirePhase = 'idle' | 'inhale' | 'breathe' | 'exhale'

export interface DragonIntroState {
  progress: number
  settled: boolean
  fadeOpacity: number
  scalesBackdropOpacity: number
  slideOffsetX: number
  headReveal: number
  eyeGlow: number
  hazeOpacity: number
}

export interface DragonFireState {
  phase: DragonFirePhase
  jawOpen: number
  throatGlow: number
  flameIntensity: number
  cycleIndex: number
}

export interface DragonGaze {
  yaw: number
  pitch: number
  pupilX: number
  pupilY: number
}

export function clamp01(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}

export function smoothstep(edge0: number, edge1: number, x: number) {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

export function easeOutCubic(t: number) {
  const c = clamp01(t)
  return 1 - Math.pow(1 - c, 3)
}

export function easeOutQuart(t: number) {
  const c = clamp01(t)
  return 1 - Math.pow(1 - c, 4)
}

/**
 * One-time slow entrance from the right side of the screen:
 * 1. Early fade-in (0.00..0.35): faint black-red scales surface in the shadowy background while the dragon
 *    begins gliding slowly inward from the right edge.
 * 2. Slow emergence (0.35..0.85): the dragon drifts smoothly into its right-side perch as shadow lifts off
 *    its scales and its glowing slit eye ignites.
 * 3. Clear-out & settle (0.85..1.00): mist clears completely and the dragon stays settled permanently.
 */
export function dragonIntroState(elapsedSeconds: number, reduced: boolean): DragonIntroState {
  if (reduced) {
    return {
      progress: 1,
      settled: true,
      fadeOpacity: 1,
      scalesBackdropOpacity: 1,
      slideOffsetX: 0,
      headReveal: 1,
      eyeGlow: 1,
      hazeOpacity: 0,
    }
  }

  const progress = clamp01(Math.max(0, elapsedSeconds) / DRAGON_INTRO_DURATION)
  const settled = progress >= 1

  const fadeOpacity = smoothstep(0.0, 0.34, progress)
  const scalesBackdropOpacity = smoothstep(0.0, 0.42, progress)
  // Smooth, unhurried horizontal arrival from off-screen right (1) into the settled perch (0).
  const slideOffsetX = 1 - easeOutQuart(progress)
  const headReveal = smoothstep(0.16, 0.88, progress)
  const eyeGlow = smoothstep(0.28, 0.82, progress)
  const hazeOpacity = (1 - smoothstep(0.55, 1.0, progress)) * (0.25 + 0.75 * fadeOpacity)

  return {
    progress,
    settled,
    fadeOpacity,
    scalesBackdropOpacity,
    slideOffsetX,
    headReveal,
    eyeGlow,
    hazeOpacity,
  }
}

/**
 * Every 5 seconds after the one-time entrance completes, the dragon inhales,
 * opens its jaws, and unleashes a fire stream aimed at the feature options.
 */
export function dragonFireState(settledElapsedSeconds: number, reduced: boolean): DragonFireState {
  if (reduced || !Number.isFinite(settledElapsedSeconds) || settledElapsedSeconds < DRAGON_FIRE_INTERVAL) {
    return {
      phase: 'idle',
      jawOpen: 0,
      throatGlow: 0,
      flameIntensity: 0,
      cycleIndex: 0,
    }
  }

  const sinceFirst = settledElapsedSeconds - DRAGON_FIRE_INTERVAL
  const cycleIndex = Math.floor(sinceFirst / DRAGON_FIRE_INTERVAL) + 1
  const localTime = sinceFirst % DRAGON_FIRE_INTERVAL

  if (localTime >= DRAGON_FIRE_DURATION) {
    return {
      phase: 'idle',
      jawOpen: 0,
      throatGlow: 0,
      flameIntensity: 0,
      cycleIndex,
    }
  }

  if (localTime < 0.28) {
    const k = smoothstep(0, 0.28, localTime)
    return {
      phase: 'inhale',
      jawOpen: k * 0.82,
      throatGlow: k,
      flameIntensity: 0,
      cycleIndex,
    }
  }

  if (localTime < 1.35) {
    const rampIn = smoothstep(0.28, 0.42, localTime)
    const taper = 1 - 0.15 * smoothstep(1.16, 1.35, localTime)
    return {
      phase: 'breathe',
      jawOpen: 0.84 + 0.16 * rampIn,
      throatGlow: 1,
      flameIntensity: rampIn * taper,
      cycleIndex,
    }
  }

  const cool = smoothstep(1.35, DRAGON_FIRE_DURATION, localTime)
  const flameFade = 1 - smoothstep(1.35, 1.58, localTime)
  return {
    phase: 'exhale',
    jawOpen: (1 - cool) * 0.85,
    throatGlow: 1 - cool,
    flameIntensity: flameFade * 0.78,
    cycleIndex,
  }
}

/**
 * Computes head pitch/yaw and slit-pupil offsets pointing from the dragon's head
 * on the right directly toward the currently focused feature option on the left.
 */
export function dragonGazeAngles(
  targetNormX: number,
  targetNormY: number,
  headNormX: number,
  headNormY: number,
): DragonGaze {
  const dx = targetNormX - headNormX
  const dy = targetNormY - headNormY
  const pitch = Math.max(-0.46, Math.min(0.48, dy * 1.15))
  const yaw = Math.max(-0.55, Math.min(0.25, dx * 0.85))
  const pupilX = Math.max(-1, Math.min(1, dx * 2.1))
  const pupilY = Math.max(-1, Math.min(1, dy * 2.3))
  return { yaw, pitch, pupilX, pupilY }
}
