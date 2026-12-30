import { readPresence } from '../device/presence'

export type LearningSource = { kind: 'local' } | { kind: 'account'; userId: string }

let current: LearningSource = { kind: 'local' }

export function learningSource(): LearningSource {
  return current
}

export function setLearningSource(source: LearningSource): void {
  current = source
}

/** Signed-in and guest accounts use the server copy. Signed-out use stays in this browser. */
export async function resolveLearningSource(): Promise<LearningSource> {
  const presence = await readPresence(localStorage)
  const source: LearningSource =
    (presence.mode === 'student' || presence.mode === 'offline') && presence.userId
      ? { kind: 'account', userId: presence.userId }
      : { kind: 'local' }
  setLearningSource(source)
  return source
}

export type AcceptanceGuards = { moduleRevision: number; planningRevision: number }

let guards: AcceptanceGuards | null = null

export function rememberAcceptanceGuards(next: AcceptanceGuards): void {
  guards = next
}

export function takeAcceptanceGuards(): AcceptanceGuards | null {
  const currentGuards = guards
  guards = null
  return currentGuards
}

export function clearAcceptanceGuards(): void {
  guards = null
}
