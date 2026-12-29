import { useEffect, useRef, useState } from 'react'

import dragonClosedSrc from '../assets/dashboard/dragon-closed.webp'
import dragonRoarSrc from '../assets/dashboard/dragon-roar.webp'
import {
  buildBlackRedScaleBackdrop,
  drawBlackRedScaleBackdrop,
  drawDragonAura,
  drawRightShadowVeil,
  lerp,
} from './dragonBackdrop'
import {
  drawFireStreamAndParticles,
  spawnFireBurst,
  spawnNostrilSmoke,
  stepFireParticles,
  type FireParticle,
} from './dragonFire'
import {
  DRAGON_INTRO_DURATION,
  clamp01,
  dragonFireState,
  dragonGazeAngles,
  dragonIntroState,
  smoothstep,
  type DragonFirePhase,
} from './dragonMotion'
import {
  EYE_U,
  EYE_V,
  HEAD_BUFFER_H,
  HEAD_BUFFER_W,
  PIVOT_U,
  PIVOT_V,
  SPRITE_ASPECT,
  drawPhotorealDragon,
} from './dragonPortrait'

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

      drawBlackRedScaleBackdrop(ctx, scaleBackdrop, width, height, intro, anchorX, anchorY, fireLight, time, reduced)
      drawDragonAura(ctx, width, height, intro, anchorX, anchorY, fireLight)

      const { mouth, throat, nostril } = drawPhotorealDragon({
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
        rotation: headRotation,
        scaleX: headScaleX,
        pupilX: smoothPupilX,
        pupilY: smoothPupilY,
        jawOpen: fire.jawOpen,
        throatGlow: fire.throatGlow,
        fireLight,
        eyeFlare: alertPulseRef.current,
        time,
      })

      const aimX = Math.max(width * 0.12, Math.min(width * 0.44, target.x * width))
      const rawAimY = Math.max(height * 0.14, Math.min(height * 0.88, target.y * height))
      const maxUpDelta = Math.max(60, Math.abs(mouth.x - aimX) * 0.62)
      const aimY = Math.max(mouth.y - maxUpDelta, rawAimY)
      const sizeUnit = Math.max(0.38, (drawH / 760) * (narrow ? 0.62 : 1))

      if (!reduced) {
        if (fire.flameIntensity > 0.04) {
          spawnFireBurst(fireParticles, mouth.x, mouth.y, aimX, aimY, fire.flameIntensity, time, sizeUnit)
        }

        nostrilSmokeTimer += dt
        const smokeCadence = fire.phase === 'inhale' ? 0.055 : fire.phase === 'exhale' ? 0.075 : 0.45
        if (intro.headReveal > 0.75 && nostrilSmokeTimer >= smokeCadence) {
          nostrilSmokeTimer = 0
          spawnNostrilSmoke(fireParticles, nostril.x, nostril.y, sizeUnit, fire.phase === 'inhale')
        }

        stepFireParticles(fireParticles, dt, time)
      }

      drawFireStreamAndParticles(
        ctx,
        fireParticles,
        mouth,
        throat,
        aimX,
        aimY,
        fire.flameIntensity,
        fire.throatGlow,
        time,
        sizeUnit,
      )
      drawRightShadowVeil(ctx, width, height, intro, time)
    }

    let frame = 0
    let stopped = false
    let prevNow = performance.now()

    if (reduced) {
      const drawStatic = () => {
        try {
          renderFrame(0.016, 0)
        } catch (error) {
          console.error(error)
        }
      }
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
      try {
        renderFrame(dt, now / 1000)
      } catch (error) {
        stopped = true
        console.error(error)
      }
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
