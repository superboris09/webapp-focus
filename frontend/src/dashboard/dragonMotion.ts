export const DRAGON_INTRO_DURATION = 4.6
export const DRAGON_FIRE_INTERVAL = 5.0
export const DRAGON_FIRE_DURATION = 1.85

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface ProjectedPoint {
  x: number
  y: number
  scale: number
  z: number
}

export type DragonFirePhase = 'idle' | 'inhale' | 'breathe' | 'exhale'

export interface DragonIntroState {
  progress: number
  settled: boolean
  fadeOpacity: number
  scalesOpacity: number
  headReveal: number
  eyeGlow: number
  hazeOpacity: number
  approachZ: number
  swirlTurns: number
  swirlAmplitude: number
  depthRush: number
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

export function easeInOutCubic(t: number) {
  const c = clamp01(t)
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2
}

export function project3D(point: Vec3, centerX: number, centerY: number, focal: number): ProjectedPoint {
  const safeZ = Math.max(0.32, point.z)
  const scale = focal / safeZ
  return {
    x: centerX + point.x * scale,
    y: centerY + point.y * scale,
    scale,
    z: safeZ,
  }
}

/**
 * One-time 3D entrance choreography:
 * 1. Early fade-in (0.00..0.34): only shimmering scales swirl far back in depth while the head stays shrouded in shadow.
 * 2. Mid approach (0.34..0.78): after sweeping swirls, the dragon lunges forward in 3D perspective (Z shrinks sharply)
 *    as its head carves out of shadow and glowing slit eyes ignite.
 * 3. Clear-out & settle (0.78..1.00): mist clears completely and the dragon locks into its foreground pose permanently.
 */
export function dragonIntroState(elapsedSeconds: number, reduced: boolean): DragonIntroState {
  if (reduced) {
    return {
      progress: 1,
      settled: true,
      fadeOpacity: 1,
      scalesOpacity: 1,
      headReveal: 1,
      eyeGlow: 1,
      hazeOpacity: 0,
      approachZ: 1.18,
      swirlTurns: 2.4,
      swirlAmplitude: 0,
      depthRush: 0,
    }
  }

  const progress = clamp01(Math.max(0, elapsedSeconds) / DRAGON_INTRO_DURATION)
  const settled = progress >= 1

  const fadeOpacity = smoothstep(0.0, 0.16, progress)
  const scalesOpacity = smoothstep(0.02, 0.24, progress)
  // Head remains hidden in shadows through the first distant swirls, then emerges slowly as it surges closer.
  const headReveal = smoothstep(0.35, 0.78, progress)
  // Glowing emerald-gold eyes ignite out of the shadows shortly after the skull silhouette emerges.
  const eyeGlow = smoothstep(0.42, 0.8, progress)
  // Thick abyssal shadow mist clears out smoothly to crystal clarity by the end of the entrance.
  const hazeOpacity = (1 - smoothstep(0.54, 0.98, progress)) * (0.35 + 0.65 * fadeOpacity)

  // True 3D perspective depth: far away (~5.5) -> rushes forward toward the viewer (~1.18).
  const approachEase = easeInOutCubic(smoothstep(0.08, 0.94, progress))
  const approachZ = 5.5 - (5.5 - 1.18) * approachEase

  // ~2.4 graceful helical turns as the serpentine body swirls forward out of the depths.
  const swirlTurns = easeOutCubic(progress) * 2.4
  const swirlAmplitude = 1 - smoothstep(0.56, 0.98, progress)

  // Peaks during the dramatic mid-approach lunge toward the viewer.
  const depthRush = smoothstep(0.22, 0.56, progress) * (1 - smoothstep(0.72, 0.98, progress))

  return {
    progress,
    settled,
    fadeOpacity,
    scalesOpacity,
    headReveal,
    eyeGlow,
    hazeOpacity,
    approachZ,
    swirlTurns,
    swirlAmplitude,
    depthRush,
  }
}

/**
 * Evaluates a 3D spine point along the dragon's serpentine body.
 * `s = 0` sits right behind the skull; `s = 1` is the tapered tail tip.
 */
export function sampleDragonSpine(
  s: number,
  intro: DragonIntroState,
  timeSeconds: number,
  gazePitch: number,
  gazeYaw: number,
  settledHead: Vec3,
): Vec3 {
  const u = clamp01(s)
  const breathWave = Math.sin(timeSeconds * 1.45 - u * 4.8)
  const secondaryWave = Math.cos(timeSeconds * 0.95 - u * 3.1)

  // Settled commanding S-curved dragon neck and coiled scaled body receding into depth behind the right foreground.
  const neckFlexX = Math.sin(u * Math.PI) * gazeYaw * 0.08
  const neckFlexY = (1 - u) * gazePitch * 0.14
  const settledX =
    settledHead.x +
    u * 0.36 +
    Math.sin(u * Math.PI * 1.75 + 0.35) * (0.14 + u * 0.24) +
    breathWave * (0.015 + u * 0.045) +
    neckFlexX
  const settledY =
    settledHead.y +
    0.08 +
    u * 0.88 -
    Math.sin(u * Math.PI * 1.3) * 0.18 +
    secondaryWave * (0.012 + u * 0.03) +
    neckFlexY
  const settledZ = settledHead.z + 0.1 + u * 2.15 + Math.sin(u * Math.PI * 1.5) * 0.26

  if (intro.swirlAmplitude <= 0.001) {
    return { x: settledX, y: settledY, z: settledZ }
  }

  // Sweeping 3D helical corkscrew approaching from far inside the screen.
  const lag = u * 0.22
  const segProgress = clamp01(intro.progress - lag)
  const segApproach = easeInOutCubic(smoothstep(0.06, 0.94, segProgress))
  const segTurns = easeOutCubic(segProgress) * 2.25
  const angle = segTurns * Math.PI * 2 - u * 2.15 + Math.PI * 0.2

  const radiusX = (1.65 - segApproach * 0.85) * (0.82 + u * 0.42)
  const radiusY = (0.95 - segApproach * 0.48) * (0.82 + u * 0.34)
  const swirlX = Math.cos(angle) * radiusX + (0.18 - 0.14 * segApproach)
  const swirlY = Math.sin(angle) * radiusY - 0.04 + u * 0.22
  // Segments corkscrew dramatically out of Z-depth toward the viewer.
  const baseZ = 5.65 - (5.65 - (settledHead.z + 0.12)) * segApproach
  const swirlZ = baseZ + u * 1.9 + Math.sin(angle + 0.6) * 0.64 * (1 - segApproach * 0.55)

  const blend = intro.swirlAmplitude
  return {
    x: settledX * (1 - blend) + swirlX * blend,
    y: settledY * (1 - blend) + swirlY * blend,
    z: settledZ * (1 - blend) + swirlZ * blend,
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
 * Computes 3D head pitch/yaw and slit-pupil offsets pointing from the dragon's head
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
