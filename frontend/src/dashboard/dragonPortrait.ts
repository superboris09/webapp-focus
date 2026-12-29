import { clamp01, smoothstep, type DragonIntroState } from './dragonMotion'
import { mixRgb, rgba } from './dragonBackdrop'

export type Point2D = {
  x: number
  y: number
}

export type DragonLandmarks = {
  mouth: Point2D
  throat: Point2D
  nostril: Point2D
  eye: Point2D
}

export type DragonPortraitParams = {
  ctx: CanvasRenderingContext2D
  headBuffer: HTMLCanvasElement
  hctx: CanvasRenderingContext2D | null
  closedImg: HTMLImageElement
  roarImg: HTMLImageElement
  closedReady: boolean
  roarReady: boolean
  intro: DragonIntroState
  anchorX: number
  anchorY: number
  drawW: number
  drawH: number
  rotation: number
  scaleX: number
  pupilX: number
  pupilY: number
  jawOpen: number
  throatGlow: number
  fireLight: number
  eyeFlare: number
  time: number
}

// Normalized anatomical landmarks on dragon-closed.webp / dragon-roar.webp (720x960, pixel-aligned)
export const SPRITE_ASPECT = 720 / 960
export const PIVOT_U = 0.56
export const PIVOT_V = 0.44
export const EYE_U = 0.401
export const EYE_V = 0.386
export const NOSTRIL_U = 0.176
export const NOSTRIL_V = 0.542
export const MOUTH_EXIT_U = 0.268
export const MOUTH_EXIT_V = 0.622
export const THROAT_U = 0.342
export const THROAT_V = 0.596

export const HEAD_BUFFER_W = 540
export const HEAD_BUFFER_H = 720

export function spriteToCanvas(
  u: number,
  v: number,
  anchorX: number,
  anchorY: number,
  drawW: number,
  drawH: number,
  rotation: number,
  scaleX: number,
): Point2D {
  const lx = (u - PIVOT_U) * drawW * scaleX
  const ly = (v - PIVOT_V) * drawH
  const c = Math.cos(rotation)
  const s = Math.sin(rotation)
  return {
    x: anchorX + lx * c - ly * s,
    y: anchorY + lx * s + ly * c,
  }
}

/**
 * Renders the photorealistic dragon emerging slowly from the right edge of the screen,
 * with shadow cloaking that lifts smoothly as it arrives, closed->roar jaw cross-fade,
 * live option-tracking glowing slit eye, and warm firelight reflections.
 */
export function drawPhotorealDragon(params: DragonPortraitParams): DragonLandmarks {
  const {
    ctx,
    headBuffer,
    hctx,
    closedImg,
    roarImg,
    closedReady,
    roarReady,
    intro,
    anchorX,
    anchorY,
    drawW,
    drawH,
    rotation,
    scaleX,
    pupilX,
    pupilY,
    jawOpen,
    throatGlow,
    fireLight,
    eyeFlare,
    time,
  } = params

  const mouth = spriteToCanvas(MOUTH_EXIT_U, MOUTH_EXIT_V, anchorX, anchorY, drawW, drawH, rotation, scaleX)
  const throat = spriteToCanvas(THROAT_U, THROAT_V, anchorX, anchorY, drawW, drawH, rotation, scaleX)
  const nostril = spriteToCanvas(NOSTRIL_U, NOSTRIL_V, anchorX, anchorY, drawW, drawH, rotation, scaleX)
  const eye = spriteToCanvas(EYE_U, EYE_V, anchorX, anchorY, drawW, drawH, rotation, scaleX)

  const shadowMix = 1 - intro.headReveal
  const roarMix = roarReady ? smoothstep(0.05, 0.85, jawOpen) : 0

  if (hctx && closedReady) {
    hctx.clearRect(0, 0, HEAD_BUFFER_W, HEAD_BUFFER_H)
    hctx.globalCompositeOperation = 'source-over'

    // 1. Base photorealistic dragon portrait (cross-fading smoothly from closed jaw -> blazing roar)
    if (roarMix < 0.995) {
      hctx.globalAlpha = 1
      hctx.drawImage(closedImg, 0, 0, HEAD_BUFFER_W, HEAD_BUFFER_H)
    }
    if (roarMix > 0.005 && roarReady) {
      hctx.globalAlpha = roarMix
      hctx.drawImage(roarImg, 0, 0, HEAD_BUFFER_W, HEAD_BUFFER_H)
    }
    hctx.globalAlpha = 1

    // 2. Shadow veil that lifts smoothly off the dragon as it glides slowly in from the right
    if (shadowMix > 0.01) {
      hctx.save()
      hctx.globalCompositeOperation = 'source-atop'
      const shadowGrad = hctx.createLinearGradient(0, 0, HEAD_BUFFER_W, 0)
      const frontShadow = clamp01(shadowMix * 0.96)
      const rearShadow = clamp01(shadowMix * 1.12)
      shadowGrad.addColorStop(0, `rgba(4, 14, 11, ${(frontShadow * 0.92).toFixed(3)})`)
      shadowGrad.addColorStop(0.65, `rgba(3, 12, 10, ${(rearShadow * 0.95).toFixed(3)})`)
      shadowGrad.addColorStop(1, `rgba(3, 10, 9, ${(rearShadow * 0.96).toFixed(3)})`)
      hctx.fillStyle = shadowGrad
      hctx.fillRect(0, 0, HEAD_BUFFER_W, HEAD_BUFFER_H)
      hctx.restore()
    }

    // 3. Warm flickering molten firelight reflection across the snout, fangs & scales while breathing fire
    if (fireLight > 0.02 || throatGlow > 0.05) {
      const glow = clamp01(fireLight * 0.95 + throatGlow * 0.45)
      const flicker = 0.88 + 0.12 * Math.sin(time * 24)
      hctx.save()
      hctx.globalCompositeOperation = 'source-atop'
      const rim = hctx.createRadialGradient(
        HEAD_BUFFER_W * MOUTH_EXIT_U,
        HEAD_BUFFER_H * MOUTH_EXIT_V,
        HEAD_BUFFER_W * 0.04,
        HEAD_BUFFER_W * 0.32,
        HEAD_BUFFER_H * 0.54,
        HEAD_BUFFER_W * 0.65,
      )
      rim.addColorStop(0, `rgba(255, 196, 86, ${(0.38 * glow * flicker).toFixed(3)})`)
      rim.addColorStop(0.45, `rgba(246, 118, 30, ${(0.22 * glow * flicker).toFixed(3)})`)
      rim.addColorStop(1, 'rgba(220, 68, 16, 0)')
      hctx.fillStyle = rim
      hctx.fillRect(0, 0, HEAD_BUFFER_W, HEAD_BUFFER_H)
      hctx.restore()
    }

    ctx.save()
    ctx.globalAlpha = intro.fadeOpacity
    ctx.translate(anchorX, anchorY)
    ctx.rotate(rotation)
    ctx.scale(scaleX, 1)
    ctx.drawImage(headBuffer, -PIVOT_U * drawW, -PIVOT_V * drawH, drawW, drawH)
    ctx.restore()
  }

  // 4. Precision live gaze-tracking reptilian eye inside the exact eye socket
  drawDragonEye(ctx, eye, drawW, drawH, rotation, scaleX, pupilX, pupilY, intro.eyeGlow, fireLight, roarMix, eyeFlare, time)

  return { mouth, throat, nostril, eye }
}

function drawDragonEye(
  ctx: CanvasRenderingContext2D,
  eye: Point2D,
  drawW: number,
  drawH: number,
  rotation: number,
  scaleX: number,
  pupilX: number,
  pupilY: number,
  eyeGlow: number,
  fireLight: number,
  roarMix: number,
  eyeFlare: number,
  time: number,
): void {
  const eyeRx = Math.max(4, drawW * 0.036 * scaleX)
  const eyeRy = Math.max(3, drawH * 0.022)
  const socketAngle = rotation - 0.28

  ctx.save()
  ctx.translate(eye.x, eye.y)
  ctx.rotate(socketAngle)

  if (eyeGlow > 0.01) {
    const hot = clamp01(fireLight * 0.9 + roarMix * 0.75 + eyeFlare * 0.45)
    const pulse = 0.94 + 0.06 * Math.sin(time * 3.1)

    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    const bloomR = eyeRx * (3.1 + hot * 1.45)
    const bloom = ctx.createRadialGradient(0, 0, eyeRx * 0.12, 0, 0, bloomR)
    bloom.addColorStop(0, rgba(mixRgb([184, 248, 86], [255, 224, 96], hot), 0.64 * eyeGlow * pulse))
    bloom.addColorStop(0.38, rgba(mixRgb([62, 194, 78], [255, 146, 34], hot), 0.28 * eyeGlow * pulse))
    bloom.addColorStop(1, 'rgba(30, 140, 60, 0)')
    ctx.fillStyle = bloom
    ctx.beginPath()
    ctx.arc(0, 0, bloomR, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()

    ctx.save()
    ctx.globalAlpha = clamp01(eyeGlow * 1.05)
    ctx.beginPath()
    ctx.moveTo(-eyeRx * 1.08, eyeRy * 0.14)
    ctx.quadraticCurveTo(-eyeRx * 0.06, -eyeRy * 1.18, eyeRx * 1.08, -eyeRy * 0.12)
    ctx.quadraticCurveTo(eyeRx * 0.04, eyeRy * 1.12, -eyeRx * 1.08, eyeRy * 0.14)
    ctx.closePath()
    ctx.clip()

    const shiftX = pupilX * eyeRx * 0.34
    const shiftY = pupilY * eyeRy * 0.36
    const irisGrad = ctx.createRadialGradient(shiftX, shiftY, eyeRx * 0.08, shiftX, shiftY, eyeRx * 1.12)
    irisGrad.addColorStop(0, rgba(mixRgb([246, 250, 128], [255, 248, 194], hot), 0.98))
    irisGrad.addColorStop(0.42, rgba(mixRgb([154, 226, 56], [255, 196, 48], hot), 0.96))
    irisGrad.addColorStop(0.78, rgba(mixRgb([42, 146, 52], [218, 96, 18], hot), 0.95))
    irisGrad.addColorStop(1, rgba([6, 30, 16], 0.96))
    ctx.fillStyle = irisGrad
    ctx.fillRect(-eyeRx * 1.5, -eyeRy * 1.5, eyeRx * 3, eyeRy * 3)

    ctx.strokeStyle = rgba(mixRgb([248, 255, 168], [255, 236, 144], hot), 0.24)
    ctx.lineWidth = Math.max(0.55, eyeRx * 0.045)
    for (let f = 0; f < 12; f += 1) {
      const fa = (f / 12) * Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(shiftX + Math.cos(fa) * eyeRx * 0.16, shiftY + Math.sin(fa) * eyeRy * 0.18)
      ctx.lineTo(shiftX + Math.cos(fa) * eyeRx * 0.95, shiftY + Math.sin(fa) * eyeRy * 0.95)
      ctx.stroke()
    }

    const slitW = eyeRx * (0.155 - hot * 0.05)
    const slitH = eyeRy * 0.88
    ctx.fillStyle = '#030805'
    ctx.beginPath()
    ctx.moveTo(shiftX, shiftY - slitH)
    ctx.quadraticCurveTo(shiftX + slitW * 1.55, shiftY, shiftX, shiftY + slitH)
    ctx.quadraticCurveTo(shiftX - slitW * 1.55, shiftY, shiftX, shiftY - slitH)
    ctx.closePath()
    ctx.fill()

    const lidShadow = ctx.createLinearGradient(0, -eyeRy * 1.1, 0, eyeRy * 0.3)
    lidShadow.addColorStop(0, 'rgba(3, 14, 9, 0.72)')
    lidShadow.addColorStop(0.45, 'rgba(3, 14, 9, 0.18)')
    lidShadow.addColorStop(1, 'rgba(3, 14, 9, 0)')
    ctx.fillStyle = lidShadow
    ctx.fillRect(-eyeRx * 1.4, -eyeRy * 1.4, eyeRx * 2.8, eyeRy * 2.8)

    ctx.fillStyle = `rgba(250, 255, 240, ${(0.54 * eyeGlow).toFixed(3)})`
    ctx.beginPath()
    ctx.ellipse(-eyeRx * 0.36, -eyeRy * 0.3, eyeRx * 0.14, eyeRy * 0.09, -0.38, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  ctx.restore()
}
