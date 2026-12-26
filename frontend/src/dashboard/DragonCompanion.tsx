import { useEffect, useRef, useState } from 'react'
import dragonClosedSrc from '../assets/dashboard/dragon-closed.webp'
import dragonRoarSrc from '../assets/dashboard/dragon-roar.webp'
import {
  DRAGON_INTRO_DURATION,
  clamp01,
  dragonFireState,
  dragonGazeAngles,
  dragonIntroState,
  smoothstep,
  type DragonFirePhase,
  type DragonIntroState,
} from './dragonMotion'

export type DragonTargetPoint = {
  x: number
  y: number
}

type DragonCompanionProps = {
  focusId: string
  targetPoint: DragonTargetPoint | null
  reduced: boolean
  pan: { x: number; y: number }
}

type FireParticle = {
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

type Point2D = {
  x: number
  y: number
}

// Normalized anatomical landmarks on dragon-closed.webp / dragon-roar.webp (720x960, pixel-aligned)
const SPRITE_ASPECT = 720 / 960
const PIVOT_U = 0.56
const PIVOT_V = 0.44
const EYE_U = 0.401
const EYE_V = 0.386
const NOSTRIL_U = 0.176
const NOSTRIL_V = 0.542
const MOUTH_EXIT_U = 0.268
const MOUTH_EXIT_V = 0.622
const THROAT_U = 0.342
const THROAT_V = 0.596

const MAX_FIRE_PARTICLES = 210
const HEAD_BUFFER_W = 540
const HEAD_BUFFER_H = 720

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}

function mixRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  const k = clamp01(t)
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ]
}

function rgba(rgb: [number, number, number], alpha: number) {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clamp01(alpha).toFixed(3)})`
}

function cellHash(col: number, row: number) {
  const n = Math.sin(col * 127.1 + row * 311.7) * 43758.5453123
  return n - Math.floor(n)
}

/**
 * Renders a faint, textured black-and-crimson overlapping dragon-scale backdrop
 * onto an offscreen canvas. Concentrated softly behind the dragon and right stage
 * while fading cleanly away behind the left-column menu labels for full legibility.
 */
function buildBlackRedScaleBackdrop(width: number, height: number): HTMLCanvasElement | null {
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
      // (low green channel prevents blending into muddy olive over the emerald stage!)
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

  // Soft radial + directional atmospheric mask: clearly readable as faint black-red scales
  // behind the dragon and right/center-right stage, dissolving cleanly behind the left menu text.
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

function spriteToCanvas(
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

export default function DragonCompanion({ focusId, targetPoint, reduced, pan }: DragonCompanionProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [stagePhase, setStagePhase] = useState<'intro' | 'settled'>(reduced ? 'settled' : 'intro')
  const [firePhase, setFirePhase] = useState<DragonFirePhase>('idle')

  const targetRef = useRef<DragonTargetPoint>(targetPoint ?? { x: 0.25, y: 0.56 })
  const panRef = useRef(pan)
  const alertPulseRef = useRef(0)
  const prevFocusRef = useRef(focusId)
  const redrawRef = useRef<(() => void) | null>(null)

  if (targetPoint) targetRef.current = targetPoint
  panRef.current = pan

  useEffect(() => {
    if (prevFocusRef.current !== focusId) {
      prevFocusRef.current = focusId
      alertPulseRef.current = 1
    }
  }, [focusId])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let ctx: CanvasRenderingContext2D | null = null
    try {
      ctx = canvas.getContext('2d')
    } catch {
      return
    }
    if (!ctx) return

    let width = canvas.clientWidth || window.innerWidth || 1200
    let height = canvas.clientHeight || window.innerHeight || 800
    let dpr = Math.min(window.devicePixelRatio || 1, 1.75)
    let scaleBackdrop: HTMLCanvasElement | null = null

    const resize = () => {
      width = Math.max(1, canvas.clientWidth || window.innerWidth || 1200)
      height = Math.max(1, canvas.clientHeight || window.innerHeight || 800)
      dpr = Math.min(window.devicePixelRatio || 1, 1.75)
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
      scaleBackdrop = buildBlackRedScaleBackdrop(width, height)
    }

    resize()

    // Offscreen scratch canvas for clean source-atop shadow cloaking, roar cross-fade & firelight rim reflections
    const headBuffer = document.createElement('canvas')
    headBuffer.width = HEAD_BUFFER_W
    headBuffer.height = HEAD_BUFFER_H
    const hctx = headBuffer.getContext('2d')

    const closedImg = new Image()
    const roarImg = new Image()
    let closedReady = false
    let roarReady = false

    closedImg.decoding = 'async'
    roarImg.decoding = 'async'
    closedImg.onload = () => {
      closedReady = closedImg.naturalWidth > 0
      if (reduced) redrawRef.current?.()
    }
    roarImg.onload = () => {
      roarReady = roarImg.naturalWidth > 0
      if (reduced) redrawRef.current?.()
    }
    closedImg.src = dragonClosedSrc
    roarImg.src = dragonRoarSrc

    let elapsed = reduced ? DRAGON_INTRO_DURATION : 0
    let smoothYaw = -0.22
    let smoothTilt = 0
    let smoothPupilX = -0.65
    let smoothPupilY = 0
    let smoothPanX = panRef.current.x
    let smoothPanY = panRef.current.y
    let lastReportedSettled = reduced
    let lastReportedFire: DragonFirePhase = 'idle'
    let nostrilSmokeTimer = 0

    const fireParticles: FireParticle[] = []

    const spawnFireBurst = (
      mouthX: number,
      mouthY: number,
      aimX: number,
      aimY: number,
      intensity: number,
      time: number,
      sizeUnit: number,
    ) => {
      const dx = aimX - mouthX
      const dy = aimY - mouthY
      const dist = Math.max(140, Math.hypot(dx, dy))
      const baseAngle = Math.atan2(dy, dx) + Math.sin(time * 9.5) * 0.045
      const count = Math.max(4, Math.round(9 * intensity))

      for (let i = 0; i < count; i += 1) {
        if (fireParticles.length >= MAX_FIRE_PARTICLES) fireParticles.shift()
        const roll = Math.random()
        const kind: FireParticle['kind'] =
          roll < 0.24 ? 'core' : roll < 0.66 ? 'flame' : roll < 0.86 ? 'spark' : 'smoke'
        const spread =
          kind === 'core' ? 0.085 : kind === 'flame' ? 0.22 : kind === 'spark' ? 0.38 : 0.28
        const angle = baseAngle + (Math.random() - 0.5) * spread
        const speedBase = dist * (kind === 'spark' ? 1.72 : kind === 'core' ? 1.32 : kind === 'smoke' ? 0.9 : 1.18)
        const speed = speedBase * (0.72 + Math.random() * 0.58) * (0.76 + 0.36 * intensity)

        fireParticles.push({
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

    const spawnNostrilSmoke = (nx: number, ny: number, sizeUnit: number, fiery: boolean) => {
      if (fireParticles.length >= MAX_FIRE_PARTICLES) return
      fireParticles.push({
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

    /**
     * Draws the faint black-and-red dragon-scale texture subtly across the stage backdrop,
     * gently warming with a smoldering crimson glow during the dragon's fire breath.
     */
    const drawBlackRedScaleBackdrop = (
      intro: DragonIntroState,
      anchorX: number,
      anchorY: number,
      fireLight: number,
      time: number,
    ) => {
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

    /**
     * Renders the photorealistic dragon emerging slowly from the right edge of the screen,
     * with shadow cloaking that lifts smoothly as it arrives, closed->roar jaw cross-fade,
     * live option-tracking glowing slit eye, and warm firelight reflections.
     */
    const drawPhotorealDragon = (
      intro: DragonIntroState,
      anchorX: number,
      anchorY: number,
      drawW: number,
      drawH: number,
      rotation: number,
      scaleX: number,
      pupilX: number,
      pupilY: number,
      jawOpen: number,
      throatGlow: number,
      fireLight: number,
      eyeFlare: number,
      time: number,
    ): { mouth: Point2D; throat: Point2D; nostril: Point2D; eye: Point2D } => {
      const mouth = spriteToCanvas(MOUTH_EXIT_U, MOUTH_EXIT_V, anchorX, anchorY, drawW, drawH, rotation, scaleX)
      const throat = spriteToCanvas(THROAT_U, THROAT_V, anchorX, anchorY, drawW, drawH, rotation, scaleX)
      const nostril = spriteToCanvas(NOSTRIL_U, NOSTRIL_V, anchorX, anchorY, drawW, drawH, rotation, scaleX)
      const eye = spriteToCanvas(EYE_U, EYE_V, anchorX, anchorY, drawW, drawH, rotation, scaleX)

      const reveal = intro.headReveal
      const shadowMix = 1 - reveal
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
      const eyeGlow = intro.eyeGlow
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
        bloom.addColorStop(
          0,
          rgba(mixRgb([184, 248, 86], [255, 224, 96], hot), 0.64 * eyeGlow * pulse),
        )
        bloom.addColorStop(
          0.38,
          rgba(mixRgb([62, 194, 78], [255, 146, 34], hot), 0.28 * eyeGlow * pulse),
        )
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

      return { mouth, throat, nostril, eye }
    }

    const drawFireStreamAndParticles = (
      mouth: Point2D,
      throat: Point2D,
      aimX: number,
      aimY: number,
      fireIntensity: number,
      throatGlow: number,
      time: number,
      sizeUnit: number,
    ) => {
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

      for (const p of fireParticles) {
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
      for (const p of fireParticles) {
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

    const drawRightShadowVeil = (intro: DragonIntroState, time: number) => {
      if (intro.hazeOpacity <= 0.01) return
      const veil = ctx.createLinearGradient(width * 0.42, 0, width, 0)
      const wobble = 0.06 * Math.sin(time * 1.1)
      veil.addColorStop(0, 'rgba(4, 27, 19, 0)')
      veil.addColorStop(0.55, `rgba(4, 20, 15, ${(intro.hazeOpacity * (0.34 + wobble)).toFixed(3)})`)
      veil.addColorStop(1, `rgba(3, 14, 11, ${(intro.hazeOpacity * 0.62).toFixed(3)})`)
      ctx.fillStyle = veil
      ctx.fillRect(0, 0, width, height)
    }

    const renderFrame = (dt: number, time: number) => {
      const intro = dragonIntroState(elapsed, reduced)
      const settledElapsed = Math.max(0, elapsed - DRAGON_INTRO_DURATION)
      const fire = dragonFireState(settledElapsed, reduced)

      if (intro.settled !== lastReportedSettled) {
        lastReportedSettled = intro.settled
        setStagePhase(intro.settled ? 'settled' : 'intro')
      }
      if (fire.phase !== lastReportedFire) {
        lastReportedFire = fire.phase
        setFirePhase(fire.phase)
      }

      const narrow = width < 720
      // Larger, commanding dragon head & neck framed cleanly on the right side
      const drawH = narrow
        ? Math.min(height * 0.72, width * 1.26)
        : Math.min(height * 1.16, width * 0.86)
      const drawW = drawH * SPRITE_ASPECT

      const settledAnchorX = width * (narrow ? 0.96 : 0.815)
      const settledAnchorY = narrow
        ? height * 0.48
        : Math.max(height * 0.505, drawH * 0.43 + 8)

      smoothPanX = reduced ? 0 : lerp(smoothPanX, panRef.current.x, Math.min(1, dt * 4.5))
      smoothPanY = reduced ? 0 : lerp(smoothPanY, panRef.current.y, Math.min(1, dt * 4.5))
      alertPulseRef.current = reduced ? 0 : Math.max(0, alertPulseRef.current - dt * 2.1)

      const target = targetRef.current
      const eyeRefNormX = (settledAnchorX + (EYE_U - PIVOT_U) * drawW) / width
      const eyeRefNormY = (settledAnchorY + (EYE_V - PIVOT_V) * drawH) / height
      const rawGaze = dragonGazeAngles(target.x, target.y, eyeRefNormX, eyeRefNormY)

      const menuRelY = target.y - 0.58
      // Dragon faces LEFT: clockwise (+rad) lifts snout UP toward top options; counter-clockwise (-rad) dips snout DOWN
      const desiredTilt = Math.max(-0.22, Math.min(0.22, -menuRelY * 0.92))

      const lockStrength = intro.settled ? 1 : smoothstep(0.25, 0.88, intro.progress)
      const desiredYaw = lerp(-0.1, rawGaze.yaw, lockStrength)
      const desiredPupilX = lerp(-0.35, rawGaze.pupilX, lockStrength)
      const desiredPupilY = lerp(0, Math.max(-1, Math.min(1, menuRelY * 4.2)), lockStrength)

      const gazeRate = reduced ? 1 : Math.min(1, dt * 7.5)
      smoothYaw = lerp(smoothYaw, desiredYaw, gazeRate)
      smoothTilt = lerp(smoothTilt, lerp(0, desiredTilt, lockStrength), gazeRate)
      smoothPupilX = lerp(smoothPupilX, desiredPupilX, gazeRate)
      smoothPupilY = lerp(smoothPupilY, desiredPupilY, gazeRate)

      // Slow, unhurried horizontal entrance from the right edge of the screen + gentle breathing motion
      const slidePx = drawW * (narrow ? 0.56 : 0.48) * intro.slideOffsetX
      const breathY = reduced ? 0 : Math.sin(time * 1.45) * (narrow ? 4.5 : 7)
      const recoilX = fire.phase === 'inhale' ? fire.throatGlow * 14 : -fire.flameIntensity * 10
      const anchorX = settledAnchorX + slidePx + smoothPanX * 0.35 + recoilX
      const anchorY = settledAnchorY + smoothPanY * 0.4 + breathY

      const idleRoll = reduced ? 0 : Math.sin(time * 1.1) * 0.018
      const headRotation = smoothTilt + idleRoll
      const headScaleX = 1 - Math.abs(smoothYaw + 0.22) * 0.07
      const fireLight = clamp01(fire.flameIntensity * 0.95 + fire.throatGlow * 0.35)

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)

      // 0. Faint black-red dragon-scale texture subtly woven into the dark background
      drawBlackRedScaleBackdrop(intro, anchorX, anchorY, fireLight, time)

      // 1. Subtle atmospheric emerald/crimson-amber aura behind the dragon
      const auraR = Math.max(width, height) * 0.5
      const aura = ctx.createRadialGradient(anchorX, anchorY, 16, anchorX, anchorY, auraR)
      const auraRgb = mixRgb([30, 118, 78], [244, 116, 32], fireLight * 0.75)
      aura.addColorStop(0, rgba(auraRgb, (0.2 + fireLight * 0.2) * intro.fadeOpacity))
      aura.addColorStop(0.55, rgba([12, 46, 32], 0.12 * intro.fadeOpacity))
      aura.addColorStop(1, 'rgba(4, 27, 19, 0)')
      ctx.fillStyle = aura
      ctx.fillRect(0, 0, width, height)

      // 2. Photorealistic larger dragon emerging slowly from the right side with live option-tracking eye
      const { mouth, throat, nostril } = drawPhotorealDragon(
        intro,
        anchorX,
        anchorY,
        drawW,
        drawH,
        headRotation,
        headScaleX,
        smoothPupilX,
        smoothPupilY,
        fire.jawOpen,
        fire.throatGlow,
        fireLight,
        alertPulseRef.current,
        time,
      )

      // 3. Every 5 seconds after settling, unleash volumetric aimed fire straight toward the focused feature option
      const aimX = Math.max(width * 0.12, Math.min(width * 0.44, target.x * width))
      const rawAimY = Math.max(height * 0.14, Math.min(height * 0.88, target.y * height))
      const maxUpDelta = Math.max(60, Math.abs(mouth.x - aimX) * 0.62)
      const aimY = Math.max(mouth.y - maxUpDelta, rawAimY)
      const sizeUnit = Math.max(0.38, (drawH / 760) * (narrow ? 0.62 : 1))

      if (!reduced) {
        if (fire.flameIntensity > 0.04) {
          spawnFireBurst(mouth.x, mouth.y, aimX, aimY, fire.flameIntensity, time, sizeUnit)
        }

        nostrilSmokeTimer += dt
        const smokeCadence = fire.phase === 'inhale' ? 0.055 : fire.phase === 'exhale' ? 0.075 : 0.45
        if (intro.headReveal > 0.75 && nostrilSmokeTimer >= smokeCadence) {
          nostrilSmokeTimer = 0
          spawnNostrilSmoke(nostril.x, nostril.y, sizeUnit, fire.phase === 'inhale')
        }

        for (let i = fireParticles.length - 1; i >= 0; i -= 1) {
          const p = fireParticles[i]
          p.life += dt
          if (p.life >= p.maxLife) {
            fireParticles.splice(i, 1)
            continue
          }
          p.x += p.vx * dt
          p.y += (p.vy + Math.sin(time * 12 + p.seed) * (p.kind === 'spark' ? 46 : 26)) * dt
          p.vx *= 1 - dt * (p.kind === 'smoke' ? 1.85 : p.kind === 'spark' ? 0.85 : 1.32)
          p.vy = p.vy * (1 - dt * 1.08) - (p.kind === 'smoke' ? 30 : 16) * dt
          p.radius = Math.max(0.8, p.radius + p.growth * dt)
        }
      }

      drawFireStreamAndParticles(mouth, throat, aimX, aimY, fire.flameIntensity, fire.throatGlow, time, sizeUnit)

      // 4. Soft right-side shadow mist that clears out cleanly as the dragon finishes arriving
      drawRightShadowVeil(intro, time)
    }

    let frame = 0
    let stopped = false
    let prevNow = performance.now()

    if (reduced) {
      const drawStatic = () => renderFrame(0.016, 0)
      redrawRef.current = drawStatic
      drawStatic()
      const onResize = () => {
        resize()
        drawStatic()
      }
      window.addEventListener('resize', onResize, { passive: true })
      return () => {
        redrawRef.current = null
        window.removeEventListener('resize', onResize)
      }
    }

    const tick = (now: number) => {
      if (stopped) return
      frame = requestAnimationFrame(tick)
      if (document.hidden) {
        prevNow = now
        return
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - prevNow) / 1000))
      prevNow = now
      elapsed += dt
      renderFrame(dt, now / 1000)
    }

    frame = requestAnimationFrame(tick)
    window.addEventListener('resize', resize, { passive: true })

    return () => {
      stopped = true
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
    }
  }, [reduced])

  // Under reduced motion, redraw static dragon pose whenever the focused option changes
  useEffect(() => {
    if (!reduced) return
    redrawRef.current?.()
  }, [focusId, reduced, targetPoint?.x, targetPoint?.y])

  return (
    <div
      className="select-hero"
      aria-hidden="true"
      data-dragon-phase={stagePhase}
      data-dragon-fire={firePhase}
    >
      <div className="dragon">
        <canvas className="dragon-canvas" ref={canvasRef} />
      </div>
    </div>
  )
}
