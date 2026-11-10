import { useEffect, type RefObject } from 'react'

export function useScrollProgress(ref: RefObject<HTMLElement | null>, mode: 'pin' | 'enter') {
  useEffect(() => {
    const node = ref.current
    if (!node) return

    const reduced = () => document.documentElement.classList.contains('reduce-motion')

    const tick = () => {
      if (reduced()) {
        node.style.setProperty('--p', '1')
        return
      }

      const rect = node.getBoundingClientRect()
      const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize)
      const headerValue = getComputedStyle(document.documentElement).getPropertyValue('--header-h')
      const headerH = parseFloat(headerValue) * rootSize

      if (mode === 'pin') {
        const view = Math.max(1, window.innerHeight - headerH)
        const total = Math.max(1, node.offsetHeight - view)
        const passed = Math.min(Math.max(headerH - rect.top, 0), total)
        node.style.setProperty('--p', (passed / total).toFixed(4))
        return
      }

      const start = window.innerHeight * 0.92
      const end = window.innerHeight * 0.42
      const raw = (start - rect.top) / Math.max(1, start - end)
      const p = Math.min(1, Math.max(0, raw))
      node.style.setProperty('--p', p.toFixed(4))
    }

    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        tick()
      })
    }

    tick()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', tick)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', tick)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [mode, ref])
}
