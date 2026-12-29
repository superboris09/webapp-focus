import { clamp01, type DragonIntroState } from './dragonMotion'

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  const k = clamp01(t)
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ]
}

export function rgba(rgb: [number, number, number], alpha: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clamp01(alpha).toFixed(3)})`
}

function cellHash(col: number, row: number): number {
  const n = Math.sin(col * 127.1 + row * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

/**
 * Renders a faint, textured black-and-crimson overlapping dragon-scale backdrop
 * onto an offscreen canvas. Concentrated softly behind the dragon and right stage
 * while fading cleanly away behind the left-column menu labels for full legibility.
 */
export function buildBlackRedScaleBackdrop(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || width <= 0 || height <= 0) return null
  const off = document.createElement('canvas')
  off.width = Math.max(1, Math.round(width))
  off.height = Math.max(1, Math.round(height))
  const octx = off.getContext('2d')
  if (!octx) return null

  const narrow = width < 720
  const scaleW = narrow ? 34 : 48
  const scaleH = narrow ? 48 : 68
  const stepX = scaleW * 0.86
  const stepY = scaleH * 0.5

  octx.save()
  // Gentle diagonal sweep so the layered scales drape organically behind the dragon
  octx.translate(width * 0.62, height * 0.5)
  octx.rotate(-0.14)
  octx.translate(-width * 0.62, -height * 0.5)

  const pad = Math.max(width, height) * 0.22
  const startRow = Math.floor(-pad / stepY)
  const endRow = Math.ceil((height + pad) / stepY)
  const startCol = Math.floor(-pad / stepX)
  const endCol = Math.ceil((width + pad) / stepX)

  for (let row = startRow; row <= endRow; row += 1) {
    const rowShift = (row & 1) === 0 ? 0 : stepX * 0.5
    const cy = row * stepY

    for (let col = startCol; col <= endCol; col += 1) {
      const h = cellHash(col, row)
      const h2 = cellHash(col + 19, row + 7)
      const cx = col * stepX + rowShift + (h - 0.5) * 3.5
      const y = cy + (h2 - 0.5) * 3
      const rw = scaleW * (0.46 + h * 0.06)
      const rh = scaleH * (0.56 + cellHash(col + 5, row + 13) * 0.06)

      // Sharp pointed reptilian dragon shield scale (tapered tip, armored upper crown)
      octx.beginPath()
      octx.moveTo(cx, y - rh * 0.84)
      octx.bezierCurveTo(cx + rw * 0.96, y - rh * 0.5, cx + rw * 0.94, y + rh * 0.28, cx, y + rh * 1.04)
      octx.bezierCurveTo(cx - rw * 0.94, y + rh * 0.28, cx - rw * 0.96, y - rh * 0.5, cx, y - rh * 0.84)
      octx.closePath()

      // True pitch-obsidian black core transitioning into deep blood-crimson along the lower scale edge
      // (low green channel prevents blending into muddy olive over the emerald stage)
      const crimsonLift = Math.round(48 + h * 64)
      const fill = octx.createLinearGradient(cx, y - rh * 0.72, cx, y + rh)
      fill.addColorStop(0, 'rgba(5, 2, 3, 0.97)')
      fill.addColorStop(0.52, `rgba(${Math.round(18 + h * 18)}, 3, 6, 0.96)`)
      fill.addColorStop(0.84, `rgba(${crimsonLift + 38}, 6, 12, 0.95)`)
      fill.addColorStop(1, `rgba(${crimsonLift + 76}, 10, 16, 0.94)`)
      octx.fillStyle = fill
      octx.fill()

      // Crisp obsidian-black shadow crease between overlapping scales
      octx.strokeStyle = 'rgba(2, 1, 2, 0.92)'
      octx.lineWidth = narrow ? 1.5 : 2.0
      octx.stroke()

      // Faint crimson-scarlet specular lip catching light along the pointed dragon scale tip
      const rimAlpha = 0.26 + h * 0.38
      octx.beginPath()
      octx.moveTo(cx - rw * 0.76, y + rh * 0.22)
      octx.quadraticCurveTo(cx, y + rh * 1.02, cx + rw * 0.76, y + rh * 0.22)
      octx.strokeStyle = `rgba(${186 + Math.round(h * 58)}, ${14 + Math.round(h * 12)}, ${20 + Math.round(h * 14)}, ${rimAlpha.toFixed(3)})`
      octx.lineWidth = narrow ? 0.9 : 1.2
      octx.stroke()

      // Delicate crimson-lit central keel ridge along the dragon scale midline
      octx.beginPath()
      octx.moveTo(cx, y - rh * 0.36)
      octx.lineTo(cx, y + rh * 0.84)
      octx.strokeStyle = `rgba(175, 16, 22, ${(0.1 + h * 0.16).toFixed(3)})`
      octx.lineWidth = 0.95
      octx.stroke()
    }
  }
  octx.restore()

  // Soft radial + directional atmospheric mask: readable behind the dragon and right stage,
  // dissolving cleanly behind the left menu text.
  octx.save()
  octx.globalCompositeOperation = 'destination-in'
  const maskX = width * (narrow ? 0.78 : 0.72)
  const maskY = height * 0.5
  const maskR = Math.max(width * (narrow ? 0.94 : 0.78), height * 0.8)
  const mask = octx.createRadialGradient(maskX, maskY, maskR * 0.14, maskX, maskY, maskR)
  mask.addColorStop(0, 'rgba(255, 255, 255, 0.98)')
  mask.addColorStop(0.52, 'rgba(255, 255, 255, 0.74)')
  mask.addColorStop(0.84, 'rgba(255, 255, 255, 0.22)')
  mask.addColorStop(1, 'rgba(255, 255, 255, 0)')
  octx.fillStyle = mask
  octx.fillRect(0, 0, width, height)

  // Extra left-edge fade so the feature menu text retains crisp contrast
  const leftFade = octx.createLinearGradient(0, 0, width * (narrow ? 0.4 : 0.44), 0)
  leftFade.addColorStop(0, 'rgba(255, 255, 255, 0.04)')
  leftFade.addColorStop(0.52, 'rgba(255, 255, 255, 0.3)')
  leftFade.addColorStop(1, 'rgba(255, 255, 255, 1)')
  octx.fillStyle = leftFade
  octx.fillRect(0, 0, width, height)
  octx.restore()

  return off
}

/**
 * Draws the faint black-and-red dragon-scale texture subtly across the stage backdrop,
 * gently warming with a smoldering crimson glow during the dragon's fire breath.
 */
export function drawBlackRedScaleBackdrop(
  ctx: CanvasRenderingContext2D,
  scaleBackdrop: HTMLCanvasElement | null,
  width: number,
  height: number,
  intro: DragonIntroState,
  anchorX: number,
  anchorY: number,
  fireLight: number,
  time: number,
  reduced: boolean,
): void {
  if (!scaleBackdrop || intro.scalesBackdropOpacity <= 0.01) return

  // Subtle dark obsidian-crimson dampening behind the scale field so the black-red scales read true
  // obsidian & crimson instead of turning muddy brown over the emerald stage gradient
  ctx.save()
  const shadowR = Math.max(width, height) * 0.68
  const shadowWash = ctx.createRadialGradient(width * 0.72, height * 0.5, 24, width * 0.72, height * 0.5, shadowR)
  shadowWash.addColorStop(0, `rgba(10, 3, 5, ${(0.46 * intro.scalesBackdropOpacity).toFixed(3)})`)
  shadowWash.addColorStop(0.58, `rgba(12, 3, 6, ${(0.28 * intro.scalesBackdropOpacity).toFixed(3)})`)
  shadowWash.addColorStop(1, 'rgba(6, 2, 4, 0)')
  ctx.fillStyle = shadowWash
  ctx.fillRect(0, 0, width, height)

  const breathPulse = reduced ? 0 : Math.sin(time * 0.85) * 0.025
  const baseAlpha = (0.48 + breathPulse + fireLight * 0.14) * intro.scalesBackdropOpacity
  ctx.globalAlpha = clamp01(baseAlpha)
  ctx.drawImage(scaleBackdrop, 0, 0, width, height)

  // Faint smoldering crimson-red glow grazing the dark background scales behind the dragon
  ctx.globalCompositeOperation = 'screen'
  const emberR = Math.max(width, height) * 0.5
  const ember = ctx.createRadialGradient(anchorX - width * 0.08, anchorY, 16, anchorX - width * 0.06, anchorY, emberR)
  ember.addColorStop(0, `rgba(176, 18, 22, ${((0.2 + fireLight * 0.2) * intro.scalesBackdropOpacity).toFixed(3)})`)
  ember.addColorStop(0.52, `rgba(108, 10, 16, ${((0.11 + fireLight * 0.1) * intro.scalesBackdropOpacity).toFixed(3)})`)
  ember.addColorStop(1, 'rgba(32, 3, 6, 0)')
  ctx.fillStyle = ember
  ctx.fillRect(0, 0, width, height)
  ctx.restore()
}

export function drawDragonAura(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  intro: DragonIntroState,
  anchorX: number,
  anchorY: number,
  fireLight: number,
): void {
  const auraR = Math.max(width, height) * 0.5
  const aura = ctx.createRadialGradient(anchorX, anchorY, 16, anchorX, anchorY, auraR)
  const auraRgb = mixRgb([30, 118, 78], [244, 116, 32], fireLight * 0.75)
  aura.addColorStop(0, rgba(auraRgb, (0.2 + fireLight * 0.2) * intro.fadeOpacity))
  aura.addColorStop(0.55, rgba([12, 46, 32], 0.12 * intro.fadeOpacity))
  aura.addColorStop(1, 'rgba(4, 27, 19, 0)')
  ctx.fillStyle = aura
  ctx.fillRect(0, 0, width, height)
}

export function drawRightShadowVeil(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  intro: DragonIntroState,
  time: number,
): void {
  if (intro.hazeOpacity <= 0.01) return
  const veil = ctx.createLinearGradient(width * 0.42, 0, width, 0)
  const wobble = 0.06 * Math.sin(time * 1.1)
  veil.addColorStop(0, 'rgba(4, 27, 19, 0)')
  veil.addColorStop(0.55, `rgba(4, 20, 15, ${(intro.hazeOpacity * (0.34 + wobble)).toFixed(3)})`)
  veil.addColorStop(1, `rgba(3, 14, 11, ${(intro.hazeOpacity * 0.62).toFixed(3)})`)
  ctx.fillStyle = veil
  ctx.fillRect(0, 0, width, height)
}
