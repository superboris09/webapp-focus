import { useEffect, useRef, type RefObject } from 'react'
import dragonClosedUrl from '../assets/home/dragon-eye-closed.webp'
import dragonOpenUrl from '../assets/home/dragon-eye-open.webp'
import { follow, openingFade, spotlightMask } from './spotlightMotion'

type SpotlightRevealProps = {
  openingRef: RefObject<HTMLElement | null>
  shadeRef: RefObject<HTMLDivElement | null>
  night: boolean
  still?: boolean
}

export default function SpotlightReveal({ openingRef, shadeRef, night, still = false }: SpotlightRevealProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const revealRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = hostRef.current
    const reveal = revealRef.current
    if (!host) return

    const pointer = { x: -999, y: -999 }
    const smooth = { x: -999, y: -999 }
    let frame = 0
    let stopped = false

    const onPointer = (event: PointerEvent) => {
      pointer.x = event.clientX
      pointer.y = event.clientY
    }
    const onLeave = () => {
      pointer.x = -999
      pointer.y = -999
    }

    const applyMask = (x: number, y: number) => {
      if (!reveal) return
      const mask = spotlightMask(x, y)
      reveal.style.maskImage = mask
      reveal.style.webkitMaskImage = mask
    }

    const tick = () => {
      if (stopped) return
      frame = requestAnimationFrame(tick)
      const opening = openingRef.current
      const shade = shadeRef.current
      let fade = 0
      if (opening) {
        const header = document.querySelector('.site-header')?.getBoundingClientRect().height ?? 68
        const rect = opening.getBoundingClientRect()
        fade = openingFade(rect.top, rect.height, header)
      }
      host.style.opacity = String(1 - fade)
      if (shade) shade.style.opacity = String(fade)
      if (still || !reveal || document.hidden || fade > 0.985) return

      smooth.x = follow(smooth.x, pointer.x)
      smooth.y = follow(smooth.y, pointer.y)
      applyMask(smooth.x, smooth.y)
    }

    applyMask(-999, -999)
    if (!still) {
      window.addEventListener('pointermove', onPointer)
      window.addEventListener('pointerdown', onPointer)
      window.addEventListener('pointerleave', onLeave)
    }
    frame = requestAnimationFrame(tick)

    return () => {
      stopped = true
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('pointerleave', onLeave)
    }
  }, [openingRef, shadeRef, still])

  return (
    <div
      className={still ? 'spotlight-reveal is-still' : 'spotlight-reveal'}
      data-tone={night ? 'dark' : 'day'}
      ref={hostRef}
      aria-hidden="true"
    >
      <div className="spotlight-base">
        <img
          className="spotlight-image spotlight-image-base"
          src={still ? dragonOpenUrl : dragonClosedUrl}
          alt=""
          decoding="async"
        />
      </div>
      {still ? null : (
        <div className="spotlight-layer" ref={revealRef}>
          <img
            className="spotlight-image spotlight-image-reveal"
            src={dragonOpenUrl}
            alt=""
            decoding="async"
          />
        </div>
      )}
    </div>
  )
}
