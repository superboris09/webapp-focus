export interface DropPulse {
  y: number
  speed: number
  length: number
  width: number
  intensity: number
  seed: number
}

export function clamp01(value: number) {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}

export function scrollRatio(scrollY: number, scrollHeight: number, viewportHeight: number) {
  const maxScroll = scrollHeight - viewportHeight
  if (!Number.isFinite(maxScroll) || maxScroll <= 0) return 0
  return clamp01(scrollY / maxScroll)
}

export function isScrollableContainer(scrollHeight: number, clientHeight: number) {
  return Number.isFinite(scrollHeight) && Number.isFinite(clientHeight) && scrollHeight - clientHeight > 24
}

export function virtualScrollProgress(currentProgress: number, deltaY: number, viewportHeight: number) {
  const base = clamp01(currentProgress)
  if (!Number.isFinite(deltaY) || deltaY === 0) return base
  const span = Math.max(Number.isFinite(viewportHeight) ? viewportHeight : 0, 480)
  return clamp01(base + deltaY / span)
}

export function beamHeadY(progress: number, viewportHeight: number, headerHeight: number) {
  const safeHeight = Math.max(viewportHeight, 1)
  const topAnchor = Math.max(headerHeight + 48, safeHeight * 0.22)
  const bottomAnchor = Math.max(topAnchor + 1, safeHeight * 0.84)
  return topAnchor + (bottomAnchor - topAnchor) * clamp01(progress)
}

export function scrollDropImpulse(deltaY: number, currentEnergy: number) {
  const base = clamp01(currentEnergy)
  if (!Number.isFinite(deltaY) || deltaY <= 0) return base
  return clamp01(base + Math.min(0.68, deltaY / 220))
}

export function decayDropEnergy(energy: number, dtSeconds: number) {
  if (!Number.isFinite(energy) || energy <= 0) return 0
  const safeDt = Math.max(0, Math.min(dtSeconds, 0.25))
  const next = energy * Math.exp(-safeDt * 2.1)
  return next < 0.004 ? 0 : next
}

export function spawnDropPulse(
  headY: number,
  headerHeight: number,
  deltaY: number,
  seed = 0,
): DropPulse {
  const strength = clamp01(Math.max(0.38, deltaY / 170))
  const startY = Math.max(headerHeight + 12, headY - (95 + strength * 90))
  return {
    y: startY,
    speed: 420 + strength * 380,
    length: 115 + strength * 125,
    width: 9 + strength * 7,
    intensity: 0.72 + strength * 0.28,
    seed,
  }
}

export function advanceDropPulses(pulses: DropPulse[], dtSeconds: number, viewportHeight: number): DropPulse[] {
  const safeDt = Math.max(0, Math.min(dtSeconds, 0.25))
  const next: DropPulse[] = []
  for (const pulse of pulses) {
    const y = pulse.y + pulse.speed * safeDt
    const intensity = pulse.intensity * Math.exp(-safeDt * 2.35)
    if (intensity > 0.035 && y - pulse.length < viewportHeight + 48) {
      next.push({
        ...pulse,
        y,
        speed: pulse.speed * (1 - safeDt * 0.3),
        intensity,
      })
    }
  }
  return next
}

export function beamGeometry(viewportWidth: number) {
  const narrow = viewportWidth < 720
  const railX = narrow
    ? viewportWidth - 9
    : viewportWidth - Math.min(48, Math.max(30, viewportWidth * 0.033))
  const flameScale = narrow ? 0.56 : 1
  return { narrow, railX, flameScale }
}

export function beamSpread(energy: number, viewportWidth: number) {
  const boost = clamp01(energy)
  const narrow = viewportWidth < 720
  const coneReach = Math.max(340, viewportWidth * (narrow ? 0.92 : 0.78) + boost * 150)
  const coneSpread = (narrow ? 0.34 : 0.42) + boost * 0.09
  const ambientGlow = (narrow ? 0.76 : 1) * (1 + boost * 0.3)
  return { coneReach, coneSpread, ambientGlow }
}

export function flickerFactor(timeSeconds: number) {
  return (
    1 +
    Math.sin(timeSeconds * 6.3) * 0.035 +
    Math.sin(timeSeconds * 13.7 + 1.1) * 0.02 +
    Math.cos(timeSeconds * 3.1 + 0.4) * 0.018
  )
}
