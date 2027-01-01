import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

function hashElement(hash: string) {
  if (!hash || hash === '#') return null
  try {
    return document.getElementById(decodeURIComponent(hash.slice(1)))
  } catch {
    return null
  }
}

function alignHash(hash: string) {
  const target = hashElement(hash)
  if (!target) return false
  const header = document.querySelector('.site-header')?.getBoundingClientRect().height ?? 0
  const top = target.getBoundingClientRect().top + window.scrollY - header - 12
  window.scrollTo(0, Math.max(0, top))
  return true
}

export function useScrollRestoration() {
  const location = useLocation()
  const navigationType = useNavigationType()
  const positions = useRef(new Map<string, number>())
  const keyRef = useRef(location.key)
  keyRef.current = location.key

  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
  }, [])

  useEffect(() => {
    const onScroll = () => {
      positions.current.set(keyRef.current, window.scrollY)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useLayoutEffect(() => {
    if (navigationType === 'POP' && positions.current.has(location.key)) {
      window.scrollTo(0, positions.current.get(location.key) ?? 0)
      return
    }
    if (!alignHash(location.hash)) window.scrollTo(0, 0)
    positions.current.set(location.key, window.scrollY)
  }, [location, navigationType])

  useEffect(() => {
    if (!location.hash) return
    if (navigationType === 'POP' && positions.current.has(location.key)) return
    let cancelled = false
    let aligning = false
    let userMoved = false
    let lastAligned = window.scrollY
    const run = () => {
      if (cancelled || userMoved) return
      aligning = true
      const aligned = alignHash(location.hash)
      aligning = false
      if (!aligned) return
      lastAligned = window.scrollY
      positions.current.set(location.key, window.scrollY)
    }
    const onScroll = () => {
      if (aligning) return
      if (Math.abs(window.scrollY - lastAligned) > 2) userMoved = true
    }
    run()
    void document.fonts?.ready.then(run)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(run)
    observer?.observe(document.documentElement)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelled = true
      observer?.disconnect()
      window.removeEventListener('scroll', onScroll)
    }
  }, [location, navigationType])
}
