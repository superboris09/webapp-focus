import { clamp01, smoothstep } from './dragonMotion'
import type { Point2D } from './dragonPortrait'

export type FireParticle = {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  growth: number
  life: number
  maxLife: number
  kind: 'core' | 'flame' | 'smoke' | 'spark'
  seed: number
}

const MAX_FIRE_PARTICLES = 210

export function spawnFireBurst(
  particles: FireParticle[],
  mouthX: number,
  mouthY: number,
  aimX: number,
  aimY: number,
  intensity: number,
  time: number,
  sizeUnit: number,
): void {
  const dx = aimX - mouthX
  const dy = aimY - mouthY
  const dist = Math.max(140, Math.hypot(dx, dy))
  const baseAngle = Math.atan2(dy, dx) + Math.sin(time * 9.5) * 0.045
  const count = Math.max(4, Math.round(9 * intensity))

  for (let i = 0; i < count; i += 1) {
    if (particles.length >= MAX_FIRE_PARTICLES) particles.shift()
    const roll = Math.random()
    const kind: FireParticle['kind'] =
      roll < 0.24 ? 'core' : roll < 0.66 ? 'flame' : roll < 0.86 ? 'spark' : 'smoke'
    const spread =
      kind === 'core' ? 0.085 : kind === 'flame' ? 0.22 : kind === 'spark' ? 0.38 : 0.28
    const angle = baseAngle + (Math.random() - 0.5) * spread
    const speedBase = dist * (kind === 'spark' ? 1.72 : kind === 'core' ? 1.32 : kind === 'smoke' ? 0.9 : 1.18)
    const speed = speedBase * (0.72 + Math.random() * 0.58) * (0.76 + 0.36 * intensity)

    particles.push({
      x: mouthX + (Math.random() - 0.5) * 16 * sizeUnit,
      y: mouthY + (Math.random() - 0.5) * 14 * sizeUnit,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius:
        (kind === 'core'
          ? 13 + Math.random() * 12
          : kind === 'flame'
            ? 20 + Math.random() * 20
            : kind === 'smoke'
              ? 24 + Math.random() * 22
              : 2.0 + Math.random() * 2.8) * sizeUnit,
      growth:
        (kind === 'core' ? 42 : kind === 'flame' ? 96 : kind === 'smoke' ? 118 : -1.2) * sizeUnit,
      life: 0,
      maxLife:
        kind === 'core'
          ? 0.26 + Math.random() * 0.16
          : kind === 'flame'
            ? 0.5 + Math.random() * 0.28
            : kind === 'smoke'
              ? 0.78 + Math.random() * 0.42
              : 0.48 + Math.random() * 0.5,
      kind,
      seed: Math.random() * Math.PI * 2,
    })
  }
}

export function spawnNostrilSmoke(
  particles: FireParticle[],
  nx: number,
  ny: number,
  sizeUnit: number,
  fiery: boolean,
): void {
  if (particles.length >= MAX_FIRE_PARTICLES) return
  particles.push({
    x: nx + (Math.random() - 0.5) * 5 * sizeUnit,
    y: ny + (Math.random() - 0.5) * 4 * sizeUnit,
    vx: -(22 + Math.random() * 28) * sizeUnit,
    vy: -(24 + Math.random() * 34) * sizeUnit,
    radius: (fiery ? 3.8 : 7.5) * sizeUnit,
    growth: (fiery ? 8 : 26) * sizeUnit,
    life: 0,
    maxLife: fiery ? 0.52 : 0.95 + Math.random() * 0.45,
    kind: fiery ? 'spark' : 'smoke',
    seed: Math.random() * Math.PI * 2,
  })
}

export function stepFireParticles(particles: FireParticle[], dt: number, time: number): void {
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i]
    p.life += dt
    if (p.life >= p.maxLife) {
      particles.splice(i, 1)
      continue
    }
    p.x += p.vx * dt
    p.y += (p.vy + Math.sin(time * 12 + p.seed) * (p.kind === 'spark' ? 46 : 26)) * dt
    p.vx *= 1 - dt * (p.kind === 'smoke' ? 1.85 : p.kind === 'spark' ? 0.85 : 1.32)
    p.vy = p.vy * (1 - dt * 1.08) - (p.kind === 'smoke' ? 30 : 16) * dt
    p.radius = Math.max(0.8, p.radius + p.growth * dt)
  }
}

export function drawFireStreamAndParticles(
  ctx: CanvasRenderingContext2D,
  particles: FireParticle[],
  mouth: Point2D,
  throat: Point2D,
  aimX: number,
  aimY: number,
  fireIntensity: number,
  throatGlow: number,
  time: number,
  sizeUnit: number,
): void {
  if (fireIntensity > 0.02 || throatGlow > 0.05) {
    const angle = Math.atan2(aimY - mouth.y, aimX - mouth.x)
    const dist = Math.hypot(aimX - mouth.x, aimY - mouth.y)
    const reach = Math.max(220, dist * 1.14)
    const flicker = 0.86 + 0.14 * Math.sin(time * 28)

    ctx.save()
    ctx.globalCompositeOperation = 'screen'

    if (fireIntensity > 0.02) {
      ctx.save()
      ctx.translate(mouth.x, mouth.y)
      ctx.rotate(angle)
      ctx.scale(1, 0.36 + 0.05 * Math.sin(time * 18))
      const coneGrad = ctx.createRadialGradient(reach * 0.12, 0, 0, reach * 0.38, 0, reach)
      coneGrad.addColorStop(0, `rgba(255, 242, 186, ${(0.52 * fireIntensity * flicker).toFixed(3)})`)
      coneGrad.addColorStop(0.28, `rgba(255, 158, 42, ${(0.36 * fireIntensity * flicker).toFixed(3)})`)
      coneGrad.addColorStop(0.66, `rgba(230, 78, 16, ${(0.16 * fireIntensity).toFixed(3)})`)
      coneGrad.addColorStop(1, 'rgba(205, 50, 12, 0)')
      ctx.fillStyle = coneGrad
      ctx.beginPath()
      ctx.arc(reach * 0.38, 0, reach, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()

      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      const streamLen = Math.min(reach * 0.86, dist * 0.94)
      const dirX = Math.cos(angle)
      const dirY = Math.sin(angle)
      const perpX = -dirY
      const perpY = dirX
      const lobes = 18

      for (let i = 0; i < lobes; i += 1) {
        const u = i / (lobes - 1)
        const flow = u * streamLen
        const wave =
          (Math.sin(time * 22 - u * 8.5) * 14 + Math.cos(time * 15 - u * 5.2) * 9) *
          sizeUnit *
          Math.pow(u, 0.7)
        const liftY = -u * u * 26 * sizeUnit
        const lx = mouth.x + dirX * flow + perpX * wave
        const ly = mouth.y + dirY * flow + perpY * wave + liftY
        const lobeR = (18 + u * 64 + Math.sin(time * 27 + i * 1.4) * 5) * sizeUnit * (0.75 + 0.25 * fireIntensity)
        const env = smoothstep(0.0, 0.14, u) * (1 - smoothstep(0.62, 1.0, u))
        const lobeAlpha = fireIntensity * (0.28 + 0.5 * env) * (0.88 + 0.12 * Math.sin(time * 30 - i))

        const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, lobeR)
        if (u < 0.32) {
          g.addColorStop(0, `rgba(255, 253, 228, ${(lobeAlpha * 0.92).toFixed(3)})`)
          g.addColorStop(0.36, `rgba(255, 214, 92, ${(lobeAlpha * 0.68).toFixed(3)})`)
          g.addColorStop(0.72, `rgba(248, 122, 24, ${(lobeAlpha * 0.28).toFixed(3)})`)
          g.addColorStop(1, 'rgba(220, 56, 12, 0)')
        } else {
          g.addColorStop(0, `rgba(255, 232, 128, ${(lobeAlpha * 0.64).toFixed(3)})`)
          g.addColorStop(0.4, `rgba(255, 138, 28, ${(lobeAlpha * 0.46).toFixed(3)})`)
          g.addColorStop(0.76, `rgba(224, 58, 14, ${(lobeAlpha * 0.2).toFixed(3)})`)
          g.addColorStop(1, 'rgba(180, 32, 8, 0)')
        }
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(lx, ly, lobeR, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.restore()
    }

    const flareR = (38 + throatGlow * 32 + fireIntensity * 58) * sizeUnit
    const flare = ctx.createRadialGradient(throat.x, throat.y, 2, mouth.x, mouth.y, flareR)
    const strength = Math.max(throatGlow * 0.72, fireIntensity)
    flare.addColorStop(0, `rgba(255, 250, 222, ${(0.68 * strength * flicker).toFixed(3)})`)
    flare.addColorStop(0.42, `rgba(255, 148, 34, ${(0.38 * strength * flicker).toFixed(3)})`)
    flare.addColorStop(1, 'rgba(230, 74, 14, 0)')
    ctx.fillStyle = flare
    ctx.beginPath()
    ctx.arc(mouth.x, mouth.y, flareR, 0, Math.PI * 2)
    ctx.fill()

    ctx.restore()
  }

  for (const p of particles) {
    if (p.kind !== 'smoke') continue
    const u = clamp01(p.life / p.maxLife)
    const alpha = Math.sin(u * Math.PI) * 0.22
    if (alpha <= 0.01) continue
    const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius)
    grad.addColorStop(0, `rgba(92, 64, 42, ${alpha.toFixed(3)})`)
    grad.addColorStop(0.6, `rgba(26, 36, 30, ${(alpha * 0.62).toFixed(3)})`)
    grad.addColorStop(1, 'rgba(10, 22, 16, 0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const p of particles) {
    if (p.kind === 'smoke') continue
    const u = clamp01(p.life / p.maxLife)
    const env = Math.sin(Math.pow(u, 0.72) * Math.PI)
    if (env <= 0.01) continue

    if (p.kind === 'core') {
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius)
      grad.addColorStop(0, `rgba(255, 254, 236, ${(0.9 * env).toFixed(3)})`)
      grad.addColorStop(0.45, `rgba(255, 214, 92, ${(0.62 * env).toFixed(3)})`)
      grad.addColorStop(1, 'rgba(255, 134, 26, 0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2)
      ctx.fill()
    } else if (p.kind === 'flame') {
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius)
      grad.addColorStop(0, `rgba(255, 224, 114, ${(0.62 * env).toFixed(3)})`)
      grad.addColorStop(0.38, `rgba(255, 136, 30, ${(0.46 * env).toFixed(3)})`)
      grad.addColorStop(0.75, `rgba(222, 58, 14, ${(0.22 * env).toFixed(3)})`)
      grad.addColorStop(1, 'rgba(176, 36, 10, 0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2)
      ctx.fill()
    } else {
      const tailX = p.x - p.vx * 0.028
      const tailY = p.y - p.vy * 0.028
      ctx.strokeStyle = `rgba(255, 236, 168, ${(0.92 * env).toFixed(3)})`
      ctx.lineWidth = Math.max(1.2, p.radius * 0.85)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(tailX, tailY)
      ctx.lineTo(p.x, p.y)
      ctx.stroke()

      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius * 2.8)
      grad.addColorStop(0, `rgba(255, 248, 206, ${(0.85 * env).toFixed(3)})`)
      grad.addColorStop(0.5, `rgba(255, 156, 42, ${(0.45 * env).toFixed(3)})`)
      grad.addColorStop(1, 'rgba(235, 82, 16, 0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.radius * 2.8, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}
