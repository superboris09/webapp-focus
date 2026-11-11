import { useCallback, useEffect, useRef } from 'react'
import {
  HEARTBEAT_INTERVAL_MS,
  PROGRESS_DEBOUNCE_MS,
  creditedSeconds,
  studyRecordingActive,
  type HeartbeatWrite,
  type ProgressWrite,
  type ReadingProgress,
} from './notesModel'
import { saveProgress, saveProgressKeepalive, sendHeartbeat, sendHeartbeatKeepalive } from './notesClient'

/**
 * Debounced progress writes. The latest payload is flushed on a timer and
 * again when the tab hides or the page is discarded.
 */
export function useReadingProgress(
  documentId: string,
  enabled: boolean,
  onSaved: (progress: ReadingProgress) => void,
) {
  const pending = useRef<ProgressWrite | null>(null)
  const timer = useRef<number | null>(null)
  const onSavedRef = useRef(onSaved)
  onSavedRef.current = onSaved

  const flush = useCallback(
    (keepalive: boolean) => {
      const write = pending.current
      if (!write || !enabled) return
      pending.current = null
      if (timer.current !== null) {
        window.clearTimeout(timer.current)
        timer.current = null
      }
      if (keepalive) {
        saveProgressKeepalive(documentId, write)
        return
      }
      void saveProgress(documentId, write).then((result) => {
        if (result.ok) onSavedRef.current(result.data)
      })
    },
    [documentId, enabled],
  )

  const schedule = useCallback(
    (write: ProgressWrite) => {
      if (!enabled) return
      pending.current = write
      if (timer.current !== null) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => flush(false), PROGRESS_DEBOUNCE_MS)
    },
    [enabled, flush],
  )

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush(true)
    }
    const onPageHide = () => flush(true)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
      flush(false)
    }
  }, [flush])

  return schedule
}

/**
 * One heartbeat slice per visible, active viewing. `sliceId` is reused until
 * the tab hides, the reader goes idle, or this viewer closes. The next open
 * slice gets a new id. `seconds` is the total for that slice so a retry
 * upserts the same row.
 */
export function useStudyHeartbeat(documentId: string | null, enabled: boolean) {
  useEffect(() => {
    if (!enabled || !documentId) return

    let slice: { id: string; startedAt: string; startedMs: number } | null = null
    let lastInput = Date.now()
    let visible = document.visibilityState === 'visible'

    const startSlice = () => {
      const now = Date.now()
      lastInput = now
      slice = {
        id: crypto.randomUUID(),
        startedAt: new Date(now).toISOString(),
        startedMs: now,
      }
    }

    const publish = (end: boolean, keepalive = false) => {
      if (!slice) return
      const body: HeartbeatWrite = {
        documentId,
        sliceId: slice.id,
        clientStartedAt: slice.startedAt,
        seconds: creditedSeconds(slice.startedMs, lastInput, Date.now()),
      }
      if (body.seconds > 0) {
        if (keepalive) sendHeartbeatKeepalive(body)
        else void sendHeartbeat(body)
      }
      if (end) slice = null
    }

    if (visible) startSlice()

    const timer = window.setInterval(() => {
      const now = Date.now()
      if (!studyRecordingActive(visible, lastInput, now)) {
        if (slice) publish(true)
        return
      }
      if (!slice) startSlice()
      publish(false)
    }, HEARTBEAT_INTERVAL_MS)

    const mark = () => {
      lastInput = Date.now()
      if (visible && !slice) startSlice()
    }

    const onVisibility = () => {
      const next = document.visibilityState === 'visible'
      if (!next) {
        visible = false
        publish(true, true)
        return
      }
      visible = true
      startSlice()
    }

    const onPageHide = () => {
      visible = false
      publish(true, true)
    }

    const options: AddEventListenerOptions = { capture: true }
    window.addEventListener('pointerdown', mark, options)
    window.addEventListener('keydown', mark, options)
    window.addEventListener('mousemove', mark, options)
    window.addEventListener('wheel', mark, options)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onPageHide)

    return () => {
      window.clearInterval(timer)
      publish(true)
      window.removeEventListener('pointerdown', mark, options)
      window.removeEventListener('keydown', mark, options)
      window.removeEventListener('mousemove', mark, options)
      window.removeEventListener('wheel', mark, options)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [documentId, enabled])
}
