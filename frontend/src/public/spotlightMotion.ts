export const SPOTLIGHT_RADIUS = 260

export function follow(current: number, target: number, amount = 0.1) {
  return current + (target - current) * amount
}

export function openingFade(rectTop: number, rectHeight: number, headerHeight: number) {
  const traveled = Math.max(0, headerHeight - rectTop)
  const t = Math.min(1, traveled / Math.max(rectHeight * 0.72, 1))
  return t * t * (3 - 2 * t)
}

export function spotlightMask(x: number, y: number, radius = SPOTLIGHT_RADIUS) {
  if (x < -radius || y < -radius) return 'linear-gradient(transparent, transparent)'
  return `radial-gradient(circle ${radius}px at ${x}px ${y}px, #000 0%, #000 40%, rgba(0,0,0,0.75) 60%, rgba(0,0,0,0.4) 75%, rgba(0,0,0,0.12) 88%, transparent 100%)`
}
