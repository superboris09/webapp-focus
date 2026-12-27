import { useEffect, useRef } from 'react'
import {
  advanceDropPulses,
  beamGeometry,
  beamHeadY,
  beamSpread,
  decayDropEnergy,
  flickerFactor,
  isScrollableContainer,
  scrollDropImpulse,
  scrollRatio,
  spawnDropPulse,
  virtualScrollProgress,
  type DropPulse,
} from './fireBeamMotion'
import { follow } from './spotlightMotion'

type ScrollFireBeamProps = {
  night: boolean
  still?: boolean
  routeKey?: string
}

type Ember = {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  life: number
  maxLife: number
  phase: number
}

const MAX_EMBERS = 64

function hasVerticalScrollableAncestor(target: EventTarget | null) {
  let node = target instanceof Element ? target : null
  while (node && node !== document.body && node !== document.documentElement) {
    if (node instanceof HTMLElement && isScrollableContainer(node.scrollHeight, node.clientHeight)) {
      const overflowY = window.getComputedStyle(node).overflowY
      if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') return true
    }
    node = node.parentElement
  }
  return false
}

export default function ScrollFireBeam({ night, still = false, routeKey = '' }: ScrollFireBeamProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const nightRef = useRef(night)
  const routeSyncRef = useRef<(() => void) | null>(null)
  nightRef.current = night

  useEffect(() => {
    routeSyncRef.current?.()
  }, [routeKey])

  useEffect(() => {
    if (still) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = window.innerWidth
    let height = window.innerHeight
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    let headerHeight = 68

    const measureHeader = () => {
      const header = document.querySelector('.site-header, .focus-demo-header')
      const rect = header?.getBoundingClientRect()
      if (rect && rect.height > 0) {
        headerHeight = Math.max(48, Math.min(140, rect.height))
        return
      }
      const cssVar = Number.parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue('--header-h'))
      headerHeight = Number.isFinite(cssVar) && cssVar > 0 ? Math.max(48, Math.min(140, cssVar)) : 68
    }

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      measureHeader()
    }

    resize()

    const readWindowProgress = () =>
      scrollRatio(window.scrollY, document.documentElement.scrollHeight, window.innerHeight)

    let targetProgress = readWindowProgress()
    let smoothProgress = targetProgress
    let lastScrollY = window.scrollY
    let dropEnergy = 0.28
    let lastPulseTime = 0
    let pulseCounter = 1
    let pulses: DropPulse[] = []
    let innerScrollTops = new WeakMap<Element, number>()
    let routeMeasureFrame = 0
    let routeMeasureTimer = 0
    const embers: Ember[] = []

    const spawnEmber = (originX: number, originY: number, downwardBoost: number, narrow: boolean) => {
      if (embers.length >= MAX_EMBERS) return
      const driftLeft = -(narrow ? 8 + Math.random() * 22 : 18 + Math.random() * 58 + downwardBoost * 42)
      const vertical = downwardBoost > 0.24 ? 32 + Math.random() * 115 : -(20 + Math.random() * 44)
      embers.push({
        x: originX + (Math.random() - 0.5) * (narrow ? 6 : 14),
        y: originY + (Math.random() - 0.5) * 24,
        vx: driftLeft,
        vy: vertical,
        size: (narrow ? 0.85 : 1.15) + Math.random() * (narrow ? 1.1 : 1.9),
        life: 0,
        maxLife: 0.72 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2,
      })
    }

    const triggerDownwardDrop = (deltaY: number) => {
      if (deltaY <= 0) return
      const clampedDelta = Math.min(deltaY, 320)
      dropEnergy = scrollDropImpulse(clampedDelta, dropEnergy)
      const now = performance.now()
      const { railX, narrow } = beamGeometry(width)
      const currentHead = beamHeadY(smoothProgress, height, headerHeight)
      if (now - lastPulseTime > 65) {
        lastPulseTime = now
        pulseCounter += 1
        pulses.push(spawnDropPulse(currentHead, headerHeight, clampedDelta, pulseCounter * 1.73))
        if (pulses.length > 6) pulses.shift()
      }
      const burst = Math.min(narrow ? 2 : 5, Math.max(1, Math.ceil(clampedDelta / 50)))
      for (let i = 0; i < burst; i += 1) {
        spawnEmber(railX, currentHead - Math.random() * 75, dropEnergy, narrow)
      }
    }

    const onWindowScroll = () => {
      const currentY = window.scrollY
      const deltaY = currentY - lastScrollY
      lastScrollY = currentY
      targetProgress = readWindowProgress()
      if (deltaY > 0) triggerDownwardDrop(deltaY)
    }

    const onCapturedScroll = (event: Event) => {
      const target = event.target
      if (
        !(target instanceof HTMLElement) ||
        target === document.documentElement ||
        target === document.body
      ) {
        return
      }
      if (!isScrollableContainer(target.scrollHeight, target.clientHeight)) return
      const prevTop = innerScrollTops.get(target)
      const currentTop = target.scrollTop
      innerScrollTops.set(target, currentTop)
      const deltaY = prevTop === undefined ? Math.min(currentTop, 120) : currentTop - prevTop
      if (Math.abs(deltaY) < 0.5) return
      targetProgress = scrollRatio(currentTop, target.scrollHeight, target.clientHeight)
      if (deltaY > 0) triggerDownwardDrop(deltaY)
    }

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || event.deltaY === 0) return
      if (isScrollableContainer(document.documentElement.scrollHeight, window.innerHeight)) return
      if (hasVerticalScrollableAncestor(event.target)) return
      targetProgress = virtualScrollProgress(targetProgress, event.deltaY, height)
      if (event.deltaY > 0) triggerDownwardDrop(event.deltaY)
    }

    routeSyncRef.current = () => {
      measureHeader()
      lastScrollY = window.scrollY
      targetProgress = readWindowProgress()
      innerScrollTops = new WeakMap<Element, number>()
      dropEnergy = Math.max(dropEnergy, 0.24)
      cancelAnimationFrame(routeMeasureFrame)
      window.clearTimeout(routeMeasureTimer)
      routeMeasureFrame = requestAnimationFrame(() => {
        measureHeader()
        lastScrollY = window.scrollY
        targetProgress = readWindowProgress()
      })
      routeMeasureTimer = window.setTimeout(() => {
        measureHeader()
      }, 250)
    }

    window.addEventListener('scroll', onWindowScroll, { passive: true })
    document.addEventListener('scroll', onCapturedScroll, { capture: true, passive: true })
    window.addEventListener('wheel', onWheel, { passive: true })
    window.addEventListener('resize', resize, { passive: true })

    let frame = 0
    let stopped = false
    let prevTime = performance.now()
    let ambientSparkTimer = 0

    const drawDirectionalCone = (
      x: number,
      y: number,
      angleRad: number,
      reach: number,
      spreadRatio: number,
      innerColor: string,
      midColor: string,
      outerColor: string,
    ) => {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(angleRad)
      ctx.scale(1, spreadRatio)
      const grad = ctx.createRadialGradient(reach * 0.14, 0, 0, reach * 0.34, 0, reach)
      grad.addColorStop(0, innerColor)
      grad.addColorStop(0.35, midColor)
      grad.addColorStop(0.72, outerColor)
      grad.addColorStop(1, 'rgba(255, 160, 48, 0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(reach * 0.34, 0, reach, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    const drawOrganicFlameStream = (
      x: number,
      topY: number,
      bottomY: number,
      halfWidth: number,
      time: number,
      energy: number,
      dark: boolean,
      seed = 0,
      alphaScale = 1,
    ) => {
      const span = Math.max(26, bottomY - topY)
      const steps = Math.max(14, Math.min(44, Math.round(span / 14)))

      const renderBand = (widthFactor: number, fill: CanvasGradient, swayAmp: number, freq: number, phaseOffset: number) => {
        ctx.beginPath()
        for (let i = 0; i <= steps; i += 1) {
          const u = i / steps
          const y = topY + span * u
          // Soft teardrop/stream envelope: gentle taper at top, fullest near the falling flame head, smooth rounded tip
          const env = Math.pow(Math.sin(u * Math.PI), 0.72) * (0.45 + 0.65 * u)
          const wave =
            Math.sin(y * freq - time * (7.2 + energy * 4.8) + seed + phaseOffset) * swayAmp * (0.35 + 0.65 * u) +
            Math.cos(y * (freq * 1.9) - time * 11.4 + seed) * (swayAmp * 0.32)
          const half = Math.max(0.8, halfWidth * widthFactor * env)
          const px = x + wave + half
          if (i === 0) ctx.moveTo(px, y)
          else ctx.lineTo(px, y)
        }
        for (let i = steps; i >= 0; i -= 1) {
          const u = i / steps
          const y = topY + span * u
          const env = Math.pow(Math.sin(u * Math.PI), 0.72) * (0.45 + 0.65 * u)
          const wave =
            Math.sin(y * freq - time * (7.2 + energy * 4.8) + seed + phaseOffset + 0.75) *
              swayAmp *
              (0.35 + 0.65 * u) -
            Math.cos(y * (freq * 1.7) - time * 10.2 + seed) * (swayAmp * 0.28)
          const half = Math.max(0.8, halfWidth * widthFactor * env)
          ctx.lineTo(x + wave - half, y)
        }
        ctx.closePath()
        ctx.fillStyle = fill
        ctx.fill()
      }

      const outerGrad = ctx.createLinearGradient(0, topY, 0, bottomY)
      if (dark) {
        outerGrad.addColorStop(0, 'rgba(226, 78, 18, 0)')
        outerGrad.addColorStop(0.3, `rgba(240, 112, 26, ${(0.34 * alphaScale).toFixed(3)})`)
        outerGrad.addColorStop(0.76, `rgba(255, 168, 50, ${(0.62 * alphaScale).toFixed(3)})`)
        outerGrad.addColorStop(1, 'rgba(255, 128, 28, 0)')
      } else {
        outerGrad.addColorStop(0, 'rgba(18, 140, 96, 0)')
        outerGrad.addColorStop(0.3, `rgba(28, 168, 112, ${(0.38 * alphaScale).toFixed(3)})`)
        outerGrad.addColorStop(0.76, `rgba(72, 214, 148, ${(0.66 * alphaScale).toFixed(3)})`)
        outerGrad.addColorStop(1, 'rgba(34, 156, 108, 0)')
      }
      renderBand(1.0, outerGrad, 3.8 + energy * 2.8, 0.036, 0)

      const midGrad = ctx.createLinearGradient(0, topY, 0, bottomY)
      if (dark) {
        midGrad.addColorStop(0, 'rgba(255, 168, 48, 0)')
        midGrad.addColorStop(0.35, `rgba(255, 198, 76, ${(0.62 * alphaScale).toFixed(3)})`)
        midGrad.addColorStop(0.8, `rgba(255, 232, 138, ${(0.88 * alphaScale).toFixed(3)})`)
        midGrad.addColorStop(1, 'rgba(255, 180, 62, 0)')
      } else {
        midGrad.addColorStop(0, 'rgba(72, 214, 148, 0)')
        midGrad.addColorStop(0.35, `rgba(105, 230, 172, ${(0.62 * alphaScale).toFixed(3)})`)
        midGrad.addColorStop(0.8, `rgba(176, 250, 210, ${(0.88 * alphaScale).toFixed(3)})`)
        midGrad.addColorStop(1, 'rgba(92, 220, 160, 0)')
      }
      renderBand(0.56, midGrad, 2.3 + energy * 1.7, 0.048, 0.5)

      const coreGrad = ctx.createLinearGradient(0, topY, 0, bottomY)
      if (dark) {
        coreGrad.addColorStop(0, 'rgba(255, 244, 200, 0)')
        coreGrad.addColorStop(0.45, `rgba(255, 248, 214, ${(0.76 * alphaScale).toFixed(3)})`)
        coreGrad.addColorStop(0.84, `rgba(255, 253, 238, ${(0.96 * alphaScale).toFixed(3)})`)
        coreGrad.addColorStop(1, 'rgba(255, 234, 154, 0)')
      } else {
        coreGrad.addColorStop(0, 'rgba(214, 255, 232, 0)')
        coreGrad.addColorStop(0.45, `rgba(226, 255, 238, ${(0.76 * alphaScale).toFixed(3)})`)
        coreGrad.addColorStop(0.84, `rgba(244, 255, 248, ${(0.96 * alphaScale).toFixed(3)})`)
        coreGrad.addColorStop(1, 'rgba(186, 250, 214, 0)')
      }
      renderBand(0.24, coreGrad, 1.1 + energy * 0.9, 0.064, 1.1)
    }

    const drawTorchHead = (
      x: number,
      y: number,
      scale: number,
      time: number,
      energy: number,
      flicker: number,
      dark: boolean,
    ) => {
      const r = (22 + energy * 13) * scale * flicker
      const halo = ctx.createRadialGradient(x, y, 2 * scale, x, y, r * 3.1)
      if (dark) {
        halo.addColorStop(0, `rgba(255, 244, 198, ${(0.78 + energy * 0.18).toFixed(3)})`)
        halo.addColorStop(0.28, `rgba(255, 178, 62, ${(0.48 + energy * 0.2).toFixed(3)})`)
        halo.addColorStop(0.62, `rgba(232, 102, 26, ${(0.18 + energy * 0.12).toFixed(3)})`)
        halo.addColorStop(1, 'rgba(232, 90, 20, 0)')
      } else {
        halo.addColorStop(0, `rgba(226, 255, 238, ${(0.82 + energy * 0.14).toFixed(3)})`)
        halo.addColorStop(0.32, `rgba(92, 224, 158, ${(0.44 + energy * 0.18).toFixed(3)})`)
        halo.addColorStop(0.66, `rgba(28, 168, 112, ${(0.15 + energy * 0.1).toFixed(3)})`)
        halo.addColorStop(1, 'rgba(28, 168, 112, 0)')
      }
      ctx.fillStyle = halo
      ctx.beginPath()
      ctx.arc(x, y, r * 3.1, 0, Math.PI * 2)
      ctx.fill()

      // Layered licking torch flames (3 organic tongues)
      const tongues = [
        { dx: -4 * scale, h: (32 + energy * 16) * scale, w: (11 + energy * 4) * scale, speed: 8.6, phase: 0.4, alpha: 0.72 },
        { dx: 3.5 * scale, h: (26 + energy * 12) * scale, w: (9 + energy * 3.5) * scale, speed: 10.4, phase: 2.1, alpha: 0.68 },
        { dx: 0, h: (40 + energy * 22) * scale, w: (13 + energy * 5) * scale, speed: 7.4, phase: 0, alpha: 0.96 },
      ]

      for (const tongue of tongues) {
        const sway = Math.sin(time * tongue.speed + tongue.phase) * (3.2 + energy * 2.5) * scale
        const tailDown = (20 + energy * 30) * scale
        const tx = x + tongue.dx
        ctx.save()
        ctx.beginPath()
        ctx.moveTo(tx + sway, y - tongue.h)
        ctx.bezierCurveTo(
          tx + tongue.w,
          y - tongue.h * 0.35,
          tx + tongue.w * 0.95,
          y + tailDown * 0.55,
          tx - sway * 0.35,
          y + tailDown,
        )
        ctx.bezierCurveTo(
          tx - tongue.w * 0.95,
          y + tailDown * 0.55,
          tx - tongue.w,
          y - tongue.h * 0.35,
          tx + sway,
          y - tongue.h,
        )
        ctx.closePath()
        const flameGrad = ctx.createLinearGradient(tx, y - tongue.h, tx, y + tailDown)
        if (dark) {
          flameGrad.addColorStop(0, 'rgba(255, 196, 72, 0.14)')
          flameGrad.addColorStop(0.38, `rgba(255, 186, 62, ${tongue.alpha})`)
          flameGrad.addColorStop(0.7, `rgba(255, 246, 206, ${tongue.alpha})`)
          flameGrad.addColorStop(1, 'rgba(235, 92, 22, 0.08)')
        } else {
          flameGrad.addColorStop(0, 'rgba(120, 236, 176, 0.14)')
          flameGrad.addColorStop(0.38, `rgba(52, 196, 132, ${tongue.alpha})`)
          flameGrad.addColorStop(0.7, `rgba(226, 255, 238, ${tongue.alpha})`)
          flameGrad.addColorStop(1, 'rgba(28, 156, 108, 0.08)')
        }
        ctx.fillStyle = flameGrad
        ctx.fill()
        ctx.restore()
      }
    }

    const tick = (now: number) => {
      if (stopped) return
      frame = requestAnimationFrame(tick)
      if (document.hidden) {
        prevTime = now
        return
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000))
      prevTime = now
      const time = now / 1000
      const dark = nightRef.current

      smoothProgress = follow(smoothProgress, targetProgress, 0.12)
      dropEnergy = decayDropEnergy(dropEnergy, dt)
      pulses = advanceDropPulses(pulses, dt, height)

      const { narrow, railX: headX, flameScale } = beamGeometry(width)
      const headY = beamHeadY(smoothProgress, height, headerHeight)
      const flicker = flickerFactor(time)
      const { coneReach, coneSpread, ambientGlow } = beamSpread(dropEnergy, width)

      ambientSparkTimer += dt
      if (ambientSparkTimer > (dropEnergy > 0.12 ? (narrow ? 0.14 : 0.06) : narrow ? 0.45 : 0.24)) {
        ambientSparkTimer = 0
        spawnEmber(headX, headY, dropEnergy, narrow)
      }

      for (let i = embers.length - 1; i >= 0; i -= 1) {
        const e = embers[i]
        e.life += dt
        if (e.life >= e.maxLife) {
          embers.splice(i, 1)
          continue
        }
        e.x += (e.vx + Math.sin(time * 5 + e.phase) * (narrow ? 8 : 18)) * dt
        e.y += e.vy * dt
        e.vx *= 1 - dt * 0.72
        e.vy -= 14 * dt
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)

      // 1. Pointed castle wall firelights: cross-lit warm cones illuminating both initial hero & scrolled sections
      const leftTorchX = Math.max(16, width * 0.03)
      const leftTorchY = Math.min(height * 0.36, headerHeight + 80 + smoothProgress * 150)
      if (dark) {
        // Gentle opposite-wall castle sconce fill so left copy & cards stay bright and readable
        drawDirectionalCone(
          leftTorchX,
          leftTorchY,
          0.32,
          Math.max(380, width * 0.6),
          0.54,
          `rgba(255, 202, 118, ${(0.125 * flicker).toFixed(3)})`,
          `rgba(242, 170, 74, ${(0.065 * flicker).toFixed(3)})`,
          `rgba(105, 198, 156, ${(0.032 * flicker).toFixed(3)})`,
        )

        // Broad warm castle hall illumination sweeping across the viewport from the dropping torch
        drawDirectionalCone(
          headX,
          headY,
          Math.PI - 0.14,
          coneReach * 1.22,
          coneSpread * 1.25,
          `rgba(255, 208, 118, ${(0.23 * ambientGlow * flicker).toFixed(3)})`,
          `rgba(244, 158, 58, ${(0.125 * ambientGlow * flicker).toFixed(3)})`,
          `rgba(208, 114, 42, ${(0.045 * ambientGlow * flicker).toFixed(3)})`,
        )
        // Focused pointed firelight shaft angled diagonally down-left like a wall-mounted castle torch
        drawDirectionalCone(
          headX,
          headY,
          Math.PI - 0.36,
          coneReach * 0.96,
          coneSpread * 0.52,
          `rgba(255, 232, 166, ${(0.21 * ambientGlow * flicker).toFixed(3)})`,
          `rgba(248, 178, 72, ${(0.105 * ambientGlow * flicker).toFixed(3)})`,
          `rgba(218, 116, 38, ${(0.03 * ambientGlow * flicker).toFixed(3)})`,
        )
        // Upward-angled companion wall-sconce light cone
        drawDirectionalCone(
          headX,
          headY,
          Math.PI + 0.24,
          coneReach * 0.78,
          coneSpread * 0.58,
          `rgba(255, 222, 148, ${(0.15 * ambientGlow * flicker).toFixed(3)})`,
          `rgba(242, 168, 66, ${(0.068 * ambientGlow * flicker).toFixed(3)})`,
          'rgba(210, 120, 42, 0)',
        )
      } else {
        // Day mode: glowing green castle light over the greenish-white background
        drawDirectionalCone(
          leftTorchX,
          leftTorchY,
          0.3,
          Math.max(320, width * 0.45),
          0.5,
          `rgba(120, 236, 176, ${(0.072 * flicker).toFixed(3)})`,
          `rgba(52, 196, 132, ${(0.032 * flicker).toFixed(3)})`,
          'rgba(52, 196, 132, 0)',
        )
        drawDirectionalCone(
          headX,
          headY,
          Math.PI - 0.26,
          coneReach,
          coneSpread,
          `rgba(92, 224, 158, ${(0.135 * ambientGlow * flicker).toFixed(3)})`,
          `rgba(72, 214, 148, ${(0.062 * ambientGlow * flicker).toFixed(3)})`,
          `rgba(72, 214, 148, ${(0.018 * ambientGlow * flicker).toFixed(3)})`,
        )
        drawDirectionalCone(
          headX,
          headY,
          Math.PI + 0.16,
          coneReach * 0.76,
          coneSpread * 0.65,
          `rgba(140, 242, 188, ${(0.1 * ambientGlow * flicker).toFixed(3)})`,
          `rgba(64, 206, 142, ${(0.042 * ambientGlow * flicker).toFixed(3)})`,
          'rgba(64, 206, 142, 0)',
        )
      }

      // 2. Continuous organic falling fire beam descending from top header to current scroll headY
      const beamTop = headerHeight + 8
      const baseHalf = ((dark ? 11.5 : 10.5) + dropEnergy * 7.5) * flameScale
      drawOrganicFlameStream(headX, beamTop, headY + 14 * flameScale, baseHalf, time, dropEnergy, dark, 0, 1)

      // 3. Active dropping flame cascades spawned on every downward scroll (organic billowing firebolts, never straight lines)
      for (const pulse of pulses) {
        const pTop = Math.max(beamTop, pulse.y - pulse.length)
        const pBot = Math.min(height - 8, pulse.y)
        if (pBot - pTop < 18) continue
        drawOrganicFlameStream(
          headX,
          pTop,
          pBot,
          pulse.width * flameScale,
          time * 1.15,
          Math.max(dropEnergy, pulse.intensity),
          dark,
          pulse.seed,
          pulse.intensity * 0.92,
        )
        const tipR = (16 + pulse.intensity * 16) * flameScale
        const tipGlow = ctx.createRadialGradient(headX, pBot - 6 * flameScale, 0, headX, pBot - 6 * flameScale, tipR)
        if (dark) {
          tipGlow.addColorStop(0, `rgba(255, 248, 214, ${(0.85 * pulse.intensity).toFixed(3)})`)
          tipGlow.addColorStop(0.42, `rgba(255, 162, 46, ${(0.42 * pulse.intensity).toFixed(3)})`)
          tipGlow.addColorStop(1, 'rgba(255, 120, 24, 0)')
        } else {
          tipGlow.addColorStop(0, `rgba(226, 255, 238, ${(0.85 * pulse.intensity).toFixed(3)})`)
          tipGlow.addColorStop(0.42, `rgba(72, 214, 148, ${(0.42 * pulse.intensity).toFixed(3)})`)
          tipGlow.addColorStop(1, 'rgba(28, 168, 112, 0)')
        }
        ctx.fillStyle = tipGlow
        ctx.beginPath()
        ctx.arc(headX, pBot - 6 * flameScale, tipR, 0, Math.PI * 2)
        ctx.fill()
      }

      // 4. Burning castle torch head at current scroll depth
      drawTorchHead(headX, headY, flameScale, time, dropEnergy, flicker, dark)

      // 5. Drifting golden embers & sparks
      for (const e of embers) {
        const progress = e.life / e.maxLife
        const alpha = Math.sin(progress * Math.PI) * (dark ? 0.9 : 0.82)
        if (alpha <= 0.01) continue
        const glow = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.size * 3.1)
        if (dark) {
          glow.addColorStop(0, `rgba(255, 246, 208, ${alpha.toFixed(3)})`)
          glow.addColorStop(0.45, `rgba(255, 168, 48, ${(alpha * 0.65).toFixed(3)})`)
          glow.addColorStop(1, 'rgba(236, 98, 20, 0)')
        } else {
          glow.addColorStop(0, `rgba(226, 255, 238, ${alpha.toFixed(3)})`)
          glow.addColorStop(0.45, `rgba(52, 196, 132, ${(alpha * 0.65).toFixed(3)})`)
          glow.addColorStop(1, 'rgba(28, 156, 108, 0)')
        }
        ctx.fillStyle = glow
        ctx.beginPath()
        ctx.arc(e.x, e.y, e.size * 3.1, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    frame = requestAnimationFrame(tick)

    return () => {
      stopped = true
      routeSyncRef.current = null
      cancelAnimationFrame(frame)
      cancelAnimationFrame(routeMeasureFrame)
      window.clearTimeout(routeMeasureTimer)
      window.removeEventListener('scroll', onWindowScroll)
      document.removeEventListener('scroll', onCapturedScroll, true)
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('resize', resize)
    }
  }, [still])

  return (
    <div
      className={still ? 'fire-beam-overlay is-still' : 'fire-beam-overlay'}
      data-tone={night ? 'dark' : 'day'}
      aria-hidden="true"
    >
      {still ? <div className="fire-beam-static" /> : <canvas className="fire-beam-canvas" ref={canvasRef} />}
    </div>
  )
}
