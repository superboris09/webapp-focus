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
import { drawFireBeamFrame, spawnEmber, stepEmbers, type Ember } from './fireBeamRenderer'
import { follow } from './spotlightMotion'

type ScrollFireBeamProps = {
  night: boolean
  still?: boolean
  routeKey?: string
}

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
        spawnEmber(embers, railX, currentHead - Math.random() * 75, dropEnergy, narrow)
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
        spawnEmber(embers, headX, headY, dropEnergy, narrow)
      }

      stepEmbers(embers, dt, time, narrow)

      drawFireBeamFrame({
        ctx,
        dpr,
        width,
        height,
        headerHeight,
        smoothProgress,
        headX,
        headY,
        flameScale,
        dropEnergy,
        flicker,
        coneReach,
        coneSpread,
        ambientGlow,
        time,
        dark,
        pulses,
        embers,
      })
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
