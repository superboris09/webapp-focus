import type { MutableRefObject } from 'react'
import type { StudyLinkValue } from '../study-link/options'
import { attachVisitServerId } from './focusHistory'
import { readFocusSession, startFocusSession, stopFocusSession, type SessionMode } from './focusSession'
import {
  currentPageId,
  holdRunLock,
  tabId,
  writeTabRun,
  type PersistedRun,
} from './runResume'
import { TimerRun } from './timerRun'

export type RunMeta = {
  localKey: string
  mode: SessionMode
  startedAt: string
  durationSeconds: number
}

export type FocusEngineRefs = {
  runMetaRef: MutableRefObject<RunMeta | null>
  persistedRef: MutableRefObject<PersistedRun | null>
  lockFailedRef: MutableRefObject<boolean>
  serverIdRef: MutableRefObject<string | null>
  studyLinkRef: MutableRefObject<StudyLinkValue>
}

/** Builds the countdown engine that talks to the saved session and the account. */
export function createFocusEngine(refs: FocusEngineRefs): TimerRun {
  return new TimerRun({
    async start(input, signal) {
      const meta = refs.runMetaRef.current
      const record: PersistedRun = {
        tabId: tabId(sessionStorage),
        id: input.id,
        capability: input.capability,
        mode: input.mode,
        durationSeconds: input.durationSeconds,
        pageId: currentPageId(sessionStorage),
        localKey: meta?.localKey ?? input.id,
        startedAt: new Date().toISOString(),
        deadlineMs: Date.now() + input.durationSeconds * 1000,
        updatedAt: Date.now(),
      }
      refs.persistedRef.current = record
      writeTabRun(sessionStorage, localStorage, record)
      try {
        await holdRunLock(record.id)
        refs.lockFailedRef.current = false
      } catch {
        refs.lockFailedRef.current = true
      }
      const session = await startFocusSession(
        input.durationSeconds,
        signal,
        input.mode,
        input,
        refs.studyLinkRef.current,
      )
      refs.serverIdRef.current = session.id
      if (meta) attachVisitServerId(meta.localKey, session.id)
      if (session.startedAt) {
        refs.persistedRef.current = { ...record, startedAt: session.startedAt, updatedAt: Date.now() }
        writeTabRun(sessionStorage, localStorage, refs.persistedRef.current)
      }
      return {
        id: session.id,
        capability: input.capability,
        startedAt: session.startedAt ?? new Date().toISOString(),
        durationSeconds: session.durationSeconds ?? input.durationSeconds,
      }
    },
    async stop(handle) {
      const duration = refs.persistedRef.current?.durationSeconds ?? refs.runMetaRef.current?.durationSeconds
      await stopFocusSession(handle.id, undefined, handle.capability, duration)
    },
    async read(handle, signal) {
      await readFocusSession(handle.id, signal, handle.capability)
    },
  })
}
