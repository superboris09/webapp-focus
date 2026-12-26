import { useEffect, useRef, useState } from 'react'
import dragonClosedSrc from '../assets/dashboard/dragon-closed.webp'
import dragonRoarSrc from '../assets/dashboard/dragon-roar.webp'
import {
  DRAGON_INTRO_DURATION,
  clamp01,
  dragonFireState,
  dragonGazeAngles,
  dragonIntroState,
  project3D,
  sampleDragonSpine,
  smoothstep,
  type DragonFirePhase,
  type DragonIntroState,
  type Vec3,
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

type DepthMote = {
  x: number
  y: number
  z: number
  size: number
  hue: 'emerald' | 'gold'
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

const SPINE_SEGMENTS = 104
const MAX_FIRE_PARTICLES = 210
const HEAD_BUFFER_W = 480
const HEAD_BUFFER_H = 640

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

function createDepthMotes(count: number): DepthMote[] {
  const motes: DepthMote[] = []
  for (let i = 0; i < count; i += 1) {
    const angle = (i * 2.39996) % (Math.PI * 2)
    const dist = 0.22 + ((i * 0.37) % 1.48)
    motes.push({
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist * 0.76,
      z: 0.85 + ((i * 0.43) % 4.65),
      size: 1.15 + ((i * 0.29) % 2.15),
      hue: i % 3 === 0 ? 'gold' : 'emerald',
    })
  }
  return motes
}

/**
 * Extracts a circular photorealistic scale-texture stamp from the dragon's neck
 * so the 3D swirling entrance coils share the exact metallic emerald-obsidian scales
 * of the photorealistic dragon portrait.
 */
function buildScaleStamp(img: HTMLImageElement): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || !img.naturalWidth || !img.naturalHeight) return null
  const size = 128
  const off = document.createElement('canvas')
  off.width = size
  off.height = size
  const octx = off.getContext('2d')
  if (!octx) return null

  // Sample the large, detailed metallic emerald neck scales in the lower-right of dragon-closed.webp
  const sx = img.naturalWidth * 0.56
  const sy = img.naturalHeight * 0.62
  const sw = img.naturalWidth * 0.3
  const sh = img.naturalHeight * 0.28

  octx.save()
  octx.beginPath()
  octx.arc(size / 2, size / 2, size * 0.48, 0, Math.PI * 2)
  octx.clip()
  octx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size)

  // Soft cylindrical specular bevel + feathered radial alpha mask
  octx.globalCompositeOperation = 'destination-in'
  const mask = octx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.49)
  mask.addColorStop(0, 'rgba(255, 255, 255, 1)')
  mask.addColorStop(0.72, 'rgba(255, 255, 255, 0.94)')
  mask.addColorStop(1, 'rgba(255, 255, 255, 0)')
  octx.fillStyle = mask
  octx.fillRect(0, 0, size, size)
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

    const resize = () => {
      width = Math.max(1, canvas.clientWidth || window.innerWidth || 1200)
      height = Math.max(1, canvas.clientHeight || window.innerHeight || 800)
      dpr = Math.min(window.devicePixelRatio || 1, 1.75)
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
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
    let scaleStamp: HTMLCanvasElement | null = null

    closedImg.decoding = 'async'
    roarImg.decoding = 'async'
    closedImg.onload = () => {
      closedReady = closedImg.naturalWidth > 0
      if (closedReady) scaleStamp = buildScaleStamp(closedImg)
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
    let smoothPitch = 0
    let smoothTilt = 0
    let smoothPupilX = -0.65
    let smoothPupilY = 0
    let smoothPanX = panRef.current.x
    let smoothPanY = panRef.current.y
    let lastReportedSettled = reduced
    let lastReportedFire: DragonFirePhase = 'idle'
    let nostrilSmokeTimer = 0

    const fireParticles: FireParticle[] = []
    const depthMotes = createDepthMotes(44)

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
     * Draws a continuous, densely overlapping 3D serpentine dragon body covered in
     * real emerald-obsidian dragon scales. During early fade-in only these gleaming
     * distant scales are visible swirling across depth while the head stays cloaked in shadow.
     */
    const drawSwirlingScaleBody = (
      intro: DragonIntroState,
      time: number,
      gazePitch: number,
      gazeYaw: number,
      settledHead: Vec3,
      centerX: number,
      centerY: number,
      focal: number,
      fireLight: number,
    ) => {
      // Fade approach coils completely to 0 once the photorealistic dragon settles into the foreground
      const bodyVisibility = intro.scalesOpacity * smoothstep(0.03, 0.34, intro.swirlAmplitude)
      if (bodyVisibility <= 0.015) return

      type SegmentSample = {
        index: number
        s: number
        proj: ReturnType<typeof project3D>
        radiusPx: number
      }

      const samples: SegmentSample[] = []
      for (let i = 0; i < SPINE_SEGMENTS; i += 1) {
        const s = i / (SPINE_SEGMENTS - 1)
        const world = sampleDragonSpine(s, intro, time, gazePitch, gazeYaw, settledHead)
        const proj = project3D(world, centerX, centerY, focal)
        const girth =
          s < 0.14
            ? lerp(0.16, 0.215, s / 0.14)
            : s < 0.62
              ? lerp(0.215, 0.14, (s - 0.14) / 0.48)
              : lerp(0.14, 0.018, (s - 0.62) / 0.38)
        samples.push({
          index: i,
          s,
          proj,
          radiusPx: Math.max(3.5, girth * proj.scale),
        })
      }

      const tangents: number[] = samples.map((_seg, i) => {
        const prev = samples[Math.max(0, i - 1)].proj
        const next = samples[Math.min(samples.length - 1, i + 1)].proj
        return Math.atan2(next.y - prev.y, next.x - prev.x)
      })

      // Sort back-to-front by Z so 3D helical loops cross organically over one another
      const ordered = [...samples].sort((a, b) => b.proj.z - a.proj.z)
      const earlyRimBoost = (1 - intro.headReveal) * 0.72

      for (const seg of ordered) {
        const { proj, radiusPx, s, index } = seg
        const angle = tangents[index]
        const depthFog = clamp01((proj.z - 1.15) / 4.4)
        // Taper the very front few segments softly into the photorealistic head/neck once head appears
        const neckDockFade = s < 0.08 ? lerp(1 - intro.headReveal * 0.65, 1, s / 0.08) : 1
        const alpha = bodyVisibility * neckDockFade * (1 - depthFog * 0.38)
        if (alpha <= 0.015) continue

        ctx.save()
        ctx.translate(proj.x, proj.y)
        ctx.rotate(angle)
        ctx.globalAlpha = alpha

        // 1. Dark shadowed cylindrical tube core (gives solid continuous serpentine mass)
        const coreGrad = ctx.createLinearGradient(0, -radiusPx, 0, radiusPx)
        const dorsalRgb = mixRgb(
          mixRgb([22, 82, 54], [6, 28, 20], depthFog * 0.75),
          [224, 134, 48],
          fireLight * (1 - s) * 0.38,
        )
        const midRgb = mixRgb([8, 36, 25], [3, 15, 11], depthFog * 0.8)
        const underRgb = mixRgb([3, 13, 10], [2, 10, 7], depthFog)
        coreGrad.addColorStop(0, rgba(dorsalRgb, 0.96))
        coreGrad.addColorStop(0.55, rgba(midRgb, 0.98))
        coreGrad.addColorStop(1, rgba(underRgb, 0.96))

        ctx.fillStyle = coreGrad
        ctx.beginPath()
        ctx.ellipse(0, 0, radiusPx * 1.38, radiusPx * 0.96, 0, 0, Math.PI * 2)
        ctx.fill()

        // 2. Swept-back dark obsidian-emerald dorsal spine spikes along upper ridge
        if (index % 4 === 0 && radiusPx > 6) {
          const spikeLen = radiusPx * (0.58 + 0.24 * Math.sin(s * Math.PI))
          ctx.beginPath()
          ctx.moveTo(-radiusPx * 0.32, -radiusPx * 0.74)
          ctx.quadraticCurveTo(radiusPx * 0.16, -radiusPx * 0.9 - spikeLen * 0.7, radiusPx * 0.76, -radiusPx * 0.72 - spikeLen)
          ctx.lineTo(radiusPx * 0.44, -radiusPx * 0.56)
          ctx.closePath()
          ctx.fillStyle = rgba(mixRgb([20, 68, 46], [5, 22, 16], depthFog), 0.92)
          ctx.fill()
          ctx.strokeStyle = rgba(mixRgb([128, 232, 162], [44, 128, 86], depthFog), 0.36 + earlyRimBoost * 0.32)
          ctx.lineWidth = Math.max(0.7, radiusPx * 0.036)
          ctx.stroke()
        }

        // 3. Real photorealistic metallic dragon scale texture stamped along the coil!
        const shimmer = 0.5 + 0.5 * Math.sin(time * 2.8 - index * 0.34)
        if (scaleStamp) {
          ctx.save()
          ctx.globalAlpha = alpha * (0.86 + earlyRimBoost * 0.14)
          const stampW = radiusPx * 2.3
          const stampH = radiusPx * 1.85
          // Subtle phase flip so neighboring stamps interlock organically like real overlapping scales
          if (index % 2 === 1) ctx.scale(1, -1)
          ctx.drawImage(scaleStamp, -stampW * 0.5, -stampH * 0.5, stampW, stampH)
          ctx.restore()
        }

        // 4. Crisp shimmering metallic emerald scale-ridge highlights — gleaming unmistakably even far away!
        const rimRgb = mixRgb(
          mixRgb([146, 246, 178], [84, 198, 136], depthFog * 0.55),
          [255, 198, 92],
          fireLight * (1 - s * 0.85) * 0.62,
        )
        const scaleArcs = radiusPx > 24 ? 3 : 2
        for (let k = 0; k < scaleArcs; k += 1) {
          const frac = scaleArcs === 2 ? (k === 0 ? -0.34 : 0.24) : (k - 1) * 0.42
          const ay = frac * radiusPx
          const ax = (index % 2 === 0 ? -0.18 : 0.18) * radiusPx
          const rx = radiusPx * 0.56
          const ry = radiusPx * 0.28
          ctx.beginPath()
          ctx.moveTo(ax - rx * 0.65, ay)
          ctx.quadraticCurveTo(ax, ay - ry * 1.1, ax + rx * 0.72, ay)
          ctx.strokeStyle = rgba(
            rimRgb,
            (0.28 + shimmer * 0.36 + earlyRimBoost * 0.44) * (1 - Math.abs(frac) * 0.3),
          )
          ctx.lineWidth = Math.max(0.85, radiusPx * 0.044)
          ctx.stroke()
        }

        ctx.restore()
      }
    }

    /**
     * Renders the photorealistic dragon portrait with true 3D perspective zoom,
     * volumetric source-atop shadow cloaking during the early swirl, smooth
     * closed->roar jaw cross-fade, live option-tracking glowing slit eye, and firelight reflections.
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

        // 2. While swirling in mid-air (before docking at the lower-right foreground),
        //    softly fade the lower-right neck tail into the live 3D swirling coils behind it
        if (intro.swirlAmplitude > 0.01) {
          hctx.save()
          hctx.globalCompositeOperation = 'destination-in'
          const maskCx = HEAD_BUFFER_W * 0.44
          const maskCy = HEAD_BUFFER_H * 0.46
          const innerR = HEAD_BUFFER_W * lerp(1.35, 0.44, intro.swirlAmplitude)
          const outerR = HEAD_BUFFER_W * lerp(1.85, 0.78, intro.swirlAmplitude)
          const dockMask = hctx.createRadialGradient(maskCx, maskCy, innerR, maskCx, maskCy, outerR)
          dockMask.addColorStop(0, 'rgba(255, 255, 255, 1)')
          dockMask.addColorStop(0.75, `rgba(255, 255, 255, ${(1 - intro.swirlAmplitude * 0.35).toFixed(3)})`)
          dockMask.addColorStop(1, `rgba(255, 255, 255, ${(1 - intro.swirlAmplitude).toFixed(3)})`)
          hctx.fillStyle = dockMask
          hctx.fillRect(0, 0, HEAD_BUFFER_W, HEAD_BUFFER_H)
          hctx.restore()
        }

        // 3. During early fade-in & early swirls, cloak the dragon head in deep emerald-abyssal shadows
        //    via source-atop so ONLY the exact dragon silhouette stays shadowed (no dark box halo!)
        if (shadowMix > 0.01) {
          hctx.save()
          hctx.globalCompositeOperation = 'source-atop'
          const shadowGrad = hctx.createRadialGradient(
            HEAD_BUFFER_W * EYE_U,
            HEAD_BUFFER_H * EYE_V,
            HEAD_BUFFER_W * 0.05,
            HEAD_BUFFER_W * 0.5,
            HEAD_BUFFER_H * 0.5,
            HEAD_BUFFER_W * 0.92,
          )
          // Shadow lifts first around the eyes & snout bridge, then sweeps across horns & scales
          const innerShadow = clamp01(shadowMix * 1.06)
          const outerShadow = clamp01(shadowMix * 1.18)
          shadowGrad.addColorStop(0, `rgba(2, 16, 11, ${(innerShadow * 0.97).toFixed(3)})`)
          shadowGrad.addColorStop(0.55, `rgba(3, 19, 13, ${(outerShadow * 0.96).toFixed(3)})`)
          shadowGrad.addColorStop(1, `rgba(3, 21, 14, ${(outerShadow * 0.92).toFixed(3)})`)
          hctx.fillStyle = shadowGrad
          hctx.fillRect(0, 0, HEAD_BUFFER_W, HEAD_BUFFER_H)
          hctx.restore()
        }

        // 4. Warm flickering molten firelight reflection across the snout, fangs & scales while breathing fire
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

        // Draw composited photorealistic dragon onto the main stage canvas with 3D perspective scale & gaze rotation
        ctx.save()
        // Keep the shadowed silhouette subtle during the earliest far-away fade-in so distant scales own the scene
        const silhouetteAlpha = intro.fadeOpacity * lerp(0.55, 1, smoothstep(0.18, 0.58, intro.progress))
        ctx.globalAlpha = silhouetteAlpha
        ctx.translate(anchorX, anchorY)
        ctx.rotate(rotation)
        ctx.scale(scaleX, 1)
        ctx.drawImage(headBuffer, -PIVOT_U * drawW, -PIVOT_V * drawH, drawW, drawH)
        ctx.restore()
      }

      // 5. Precision live gaze-tracking reptilian eye inside the exact eye socket!
      //    Ignites piercingly out of the shadows as intro.eyeGlow rises, and visibly tracks every option!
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

        // Atmospheric glowing eye bloom radiating right through the clearing shadows
        ctx.save()
        ctx.globalCompositeOperation = 'screen'
        const bloomR = eyeRx * (3.1 + hot * 1.45)
        const bloom = ctx.createRadialGradient(0, 0, eyeRx * 0.12, 0, 0, bloomR)
        bloom.addColorStop(
          0,
          rgba(mixRgb([184, 248, 86], [255, 224, 96], hot), (0.64 * eyeGlow * pulse)),
        )
        bloom.addColorStop(
          0.38,
          rgba(mixRgb([62, 194, 78], [255, 146, 34], hot), (0.28 * eyeGlow * pulse)),
        )
        bloom.addColorStop(1, 'rgba(30, 140, 60, 0)')
        ctx.fillStyle = bloom
        ctx.beginPath()
        ctx.arc(0, 0, bloomR, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()

        // Almond-shaped reptilian sclera/iris clip matching the portrait's armored eyelid geometry
        ctx.save()
        ctx.globalAlpha = clamp01(eyeGlow * 1.05)
        ctx.beginPath()
        ctx.moveTo(-eyeRx * 1.08, eyeRy * 0.14)
        ctx.quadraticCurveTo(-eyeRx * 0.06, -eyeRy * 1.18, eyeRx * 1.08, -eyeRy * 0.12)
        ctx.quadraticCurveTo(eyeRx * 0.04, eyeRy * 1.12, -eyeRx * 1.08, eyeRy * 0.14)
        ctx.closePath()
        ctx.clip()

        // Transform world-space gaze offset into the slightly rotated eye socket frame
        const shiftX = pupilX * eyeRx * 0.34
        const shiftY = pupilY * eyeRy * 0.36

        const irisGrad = ctx.createRadialGradient(shiftX, shiftY, eyeRx * 0.08, shiftX, shiftY, eyeRx * 1.12)
        irisGrad.addColorStop(0, rgba(mixRgb([246, 250, 128], [255, 248, 194], hot), 0.98))
        irisGrad.addColorStop(0.42, rgba(mixRgb([154, 226, 56], [255, 196, 48], hot), 0.96))
        irisGrad.addColorStop(0.78, rgba(mixRgb([42, 146, 52], [218, 96, 18], hot), 0.95))
        irisGrad.addColorStop(1, rgba([6, 30, 16], 0.96))
        ctx.fillStyle = irisGrad
        ctx.fillRect(-eyeRx * 1.5, -eyeRy * 1.5, eyeRx * 3, eyeRy * 3)

        // Subtle radial reptilian iris fibers
        ctx.strokeStyle = rgba(mixRgb([248, 255, 168], [255, 236, 144], hot), 0.24)
        ctx.lineWidth = Math.max(0.55, eyeRx * 0.045)
        for (let f = 0; f < 12; f += 1) {
          const fa = (f / 12) * Math.PI * 2
          ctx.beginPath()
          ctx.moveTo(shiftX + Math.cos(fa) * eyeRx * 0.16, shiftY + Math.sin(fa) * eyeRy * 0.18)
          ctx.lineTo(shiftX + Math.cos(fa) * eyeRx * 0.95, shiftY + Math.sin(fa) * eyeRy * 0.95)
          ctx.stroke()
        }

        // Razor-sharp vertical dragon slit pupil visibly tracking the focused feature option!
        const slitW = eyeRx * (0.155 - hot * 0.05)
        const slitH = eyeRy * 0.88
        ctx.fillStyle = '#030805'
        ctx.beginPath()
        ctx.moveTo(shiftX, shiftY - slitH)
        ctx.quadraticCurveTo(shiftX + slitW * 1.55, shiftY, shiftX, shiftY + slitH)
        ctx.quadraticCurveTo(shiftX - slitW * 1.55, shiftY, shiftX, shiftY - slitH)
        ctx.closePath()
        ctx.fill()

        // Upper brow shadow inside eye socket so it sits organically under the armored ridge
        const lidShadow = ctx.createLinearGradient(0, -eyeRy * 1.1, 0, eyeRy * 0.3)
        lidShadow.addColorStop(0, 'rgba(3, 14, 9, 0.72)')
        lidShadow.addColorStop(0.45, 'rgba(3, 14, 9, 0.18)')
        lidShadow.addColorStop(1, 'rgba(3, 14, 9, 0)')
        ctx.fillStyle = lidShadow
        ctx.fillRect(-eyeRx * 1.4, -eyeRy * 1.4, eyeRx * 2.8, eyeRy * 2.8)

        // Wet cornea catchlight glint tucked cleanly at upper-left rim so the vertical slit stays crisp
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
      // 1. Blazing inner throat furnace + directional molten firelight cone & continuous roaring jet core
      if (fireIntensity > 0.02 || throatGlow > 0.05) {
        const angle = Math.atan2(aimY - mouth.y, aimX - mouth.x)
        const dist = Math.hypot(aimX - mouth.x, aimY - mouth.y)
        const reach = Math.max(220, dist * 1.14)
        const flicker = 0.86 + 0.14 * Math.sin(time * 28)

        ctx.save()
        ctx.globalCompositeOperation = 'screen'

        if (fireIntensity > 0.02) {
          // Broad atmospheric firelight wash sweeping toward the feature options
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

          // Continuous organic volumetric flame billows (pure soft radial gradients — zero hard geometric edges!)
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
            // Real heat buoyancy lifts outer flames gently upward as they expand toward the options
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

        // Blazing incandescent furnace glow nestled organically inside the open jaws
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

      // 2. Volumetric ember-lit smoke plumes (normal blend)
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

      // 3. Additive billowing flames, plasma cores & high-speed streaking sparks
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
          // Motion-streaked incandescent spark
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

    const drawDepthMotesAndMist = (
      intro: DragonIntroState,
      dt: number,
      time: number,
      centerX: number,
      centerY: number,
      focal: number,
    ) => {
      // 3D perspective motes rushing outward past the viewer as the dragon approaches out of the screen!
      const speedZ = intro.settled ? 0.14 : 0.55 + intro.depthRush * 4.1
      for (const mote of depthMotes) {
        const prevZ = mote.z
        if (!reduced) {
          mote.z -= speedZ * dt
          if (mote.z < 0.52) mote.z += 4.98
        }
        const curr = project3D({ x: mote.x, y: mote.y, z: mote.z }, centerX, centerY, focal)
        const depthFade = clamp01(1 - (mote.z - 0.58) / 4.8) * intro.fadeOpacity
        if (depthFade <= 0.02) continue

        const color =
          mote.hue === 'gold'
            ? `rgba(246, 208, 104, ${(depthFade * (intro.depthRush > 0.08 ? 0.68 : 0.34)).toFixed(3)})`
            : `rgba(98, 218, 150, ${(depthFade * (intro.depthRush > 0.08 ? 0.58 : 0.28)).toFixed(3)})`

        if (intro.depthRush > 0.08 && prevZ > mote.z) {
          const prev = project3D(
            { x: mote.x, y: mote.y, z: Math.min(5.5, prevZ + intro.depthRush * 0.28) },
            centerX,
            centerY,
            focal,
          )
          ctx.strokeStyle = color
          ctx.lineWidth = Math.max(0.95, mote.size * (1.25 / mote.z))
          ctx.beginPath()
          ctx.moveTo(prev.x, prev.y)
          ctx.lineTo(curr.x, curr.y)
          ctx.stroke()
        } else {
          ctx.fillStyle = color
          ctx.beginPath()
          ctx.arc(curr.x, curr.y, Math.max(0.85, mote.size * (1.12 / mote.z)), 0, Math.PI * 2)
          ctx.fill()
        }
      }

      // Swirling abyssal shadow mist that clears out completely as the dragon finishes arriving
      if (intro.hazeOpacity > 0.01) {
        const mist = ctx.createRadialGradient(
          centerX + Math.sin(time * 0.95) * width * 0.09,
          centerY + Math.cos(time * 0.75) * height * 0.06,
          width * 0.04,
          centerX,
          centerY,
          Math.max(width, height) * 0.64,
        )
        mist.addColorStop(0, `rgba(9, 44, 31, ${(intro.hazeOpacity * 0.44).toFixed(3)})`)
        mist.addColorStop(0.5, `rgba(4, 24, 17, ${(intro.hazeOpacity * 0.58).toFixed(3)})`)
        mist.addColorStop(1, 'rgba(4, 27, 19, 0)')
        ctx.fillStyle = mist
        ctx.fillRect(0, 0, width, height)
      }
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
      // Swirl in the center-right hero canvas during entrance, then glide majestically onto the right foreground perch
      const settledAnchorX = width * (narrow ? 0.85 : 0.805)
      const settledAnchorY = height * (narrow ? 0.46 : 0.49)
      const stageCenterX = lerp(settledAnchorX, width * (narrow ? 0.62 : 0.64), intro.swirlAmplitude)
      const stageCenterY = lerp(settledAnchorY, height * 0.48, intro.swirlAmplitude)
      const focal = narrow ? Math.min(width * 0.95, height * 0.58) : Math.min(width * 0.56, height * 0.9)

      const baseDrawH = narrow
        ? Math.min(height * 0.64, width * 1.12)
        : Math.min(height * 0.98, width * 0.74)
      const baseDrawW = baseDrawH * SPRITE_ASPECT

      smoothPanX = reduced ? 0 : lerp(smoothPanX, panRef.current.x, Math.min(1, dt * 4.5))
      smoothPanY = reduced ? 0 : lerp(smoothPanY, panRef.current.y, Math.min(1, dt * 4.5))
      alertPulseRef.current = reduced ? 0 : Math.max(0, alertPulseRef.current - dt * 2.1)

      const target = targetRef.current
      // Measure gaze relative to the dragon's eye & the menu's vertical center so moving top<->bottom gives a vivid head sweep
      const eyeRefNormX = (settledAnchorX + (EYE_U - PIVOT_U) * baseDrawW) / width
      const eyeRefNormY = (settledAnchorY + (EYE_V - PIVOT_V) * baseDrawH) / height
      const rawGaze = dragonGazeAngles(target.x, target.y, eyeRefNormX, eyeRefNormY)

      // Menu options typically sit slightly below viewport midpoint (~0.56); center tilt around ~0.58 for balanced up/down nod
      const menuRelY = target.y - 0.58
      // Dragon faces LEFT: clockwise rotation (+rad) lifts snout UP toward top options; counter-clockwise (-rad) dips snout DOWN
      const desiredTilt = clamp01(Math.abs(menuRelY) * 2.5) > 0
        ? Math.max(-0.22, Math.min(0.22, -menuRelY * 0.92))
        : 0

      const lockStrength = intro.settled ? 1 : clamp01((intro.progress - 0.52) / 0.44)
      const desiredYaw = lerp(0.05, rawGaze.yaw, lockStrength)
      const desiredPitch = lerp(0.0, rawGaze.pitch, lockStrength)
      const desiredPupilX = lerp(0, rawGaze.pupilX, lockStrength)
      // Center pupil vertical sweep around menuRelY so top option gazes distinctly up-left and bottom option gazes down-left
      const desiredPupilY = lerp(0, Math.max(-1, Math.min(1, menuRelY * 4.2)), lockStrength)

      const gazeRate = reduced ? 1 : Math.min(1, dt * 7.5)
      smoothYaw = lerp(smoothYaw, desiredYaw, gazeRate)
      smoothPitch = lerp(smoothPitch, desiredPitch, gazeRate)
      smoothTilt = lerp(smoothTilt, lerp(0, desiredTilt, lockStrength), gazeRate)
      smoothPupilX = lerp(smoothPupilX, desiredPupilX, gazeRate)
      smoothPupilY = lerp(smoothPupilY, desiredPupilY, gazeRate)

      // Subtle living breathing heave + inhale recoil / fire breath lunge
      const breathBob = reduced ? 0 : Math.sin(time * 1.55) * 0.016
      const inhaleRecoilZ = fire.phase === 'inhale' ? fire.throatGlow * 0.08 : -fire.flameIntensity * 0.055
      const settledHead: Vec3 = {
        x: smoothPanX * 0.0011,
        y: smoothPanY * 0.0014 + breathBob,
        z: 1.18 + inhaleRecoilZ,
      }

      // Lock the dragon head directly onto s = 0 of the 3D swirling spine so head and scaled coils move as one creature!
      const headWorld = sampleDragonSpine(0, intro, time, smoothPitch, smoothYaw, settledHead)
      const settledProj = project3D(settledHead, settledAnchorX, settledAnchorY, focal)
      const headProj = project3D(headWorld, stageCenterX, stageCenterY, focal)
      const perspectiveRatio = Math.max(0.16, Math.min(1.18, headProj.scale / Math.max(1, settledProj.scale)))

      const drawW = baseDrawW * perspectiveRatio
      const drawH = baseDrawH * perspectiveRatio
      const swirlRoll = reduced
        ? 0
        : Math.sin(time * 1.15) * 0.022 + intro.swirlAmplitude * Math.sin(intro.swirlTurns * Math.PI * 2) * 0.24
      const headRotation = smoothTilt + swirlRoll
      // Subtle foreshortening when turning slightly toward/away from the viewer
      const headScaleX = 1 - Math.abs(smoothYaw + 0.22) * 0.08 + intro.depthRush * 0.04
      const fireLight = clamp01(fire.flameIntensity * 0.95 + fire.throatGlow * 0.35)

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)

      // 0. Subtle atmospheric emerald aura (warms to fiery amber during each 5s fire breath)
      const auraR = Math.max(width, height) * 0.5
      const aura = ctx.createRadialGradient(headProj.x, headProj.y, 12, headProj.x, headProj.y, auraR)
      const auraRgb = mixRgb([32, 124, 84], [244, 124, 34], fireLight * 0.72)
      aura.addColorStop(0, rgba(auraRgb, (0.24 + fireLight * 0.2) * intro.fadeOpacity))
      aura.addColorStop(0.55, rgba([10, 56, 38], 0.14 * intro.fadeOpacity))
      aura.addColorStop(1, 'rgba(4, 27, 19, 0)')
      ctx.fillStyle = aura
      ctx.fillRect(0, 0, width, height)

      // 1. Continuous 3D swirling scaled dragon coils (first visible from far away while head stays in shadow!)
      drawSwirlingScaleBody(
        intro,
        time,
        smoothPitch,
        smoothYaw,
        settledHead,
        stageCenterX,
        stageCenterY,
        focal,
        fireLight,
      )

      // 2. Photorealistic dragon head & neck surging forward in 3D perspective with live gaze-tracking slit eye
      const { mouth, throat, nostril } = drawPhotorealDragon(
        intro,
        headProj.x,
        headProj.y,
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

      // 3. Every 5 seconds, unleash volumetric aimed fire straight toward the focused feature option!
      const aimX = Math.max(width * 0.12, Math.min(width * 0.44, target.x * width))
      // Prevent extreme upward clipping over the snout on narrow mobile layouts while still visibly aiming at the option
      const rawAimY = Math.max(height * 0.14, Math.min(height * 0.88, target.y * height))
      const maxUpDelta = Math.max(60, Math.abs(mouth.x - aimX) * 0.62)
      const aimY = Math.max(mouth.y - maxUpDelta, rawAimY)
      const sizeUnit = Math.max(0.52, drawH / 760)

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

      // 4. 3D perspective depth-rush motes & clearing abyssal mist
      drawDepthMotesAndMist(intro, dt, time, stageCenterX, stageCenterY, focal)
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
