import { describe, expect, it } from 'vitest'
import { SessionRequestError } from './focusSession'
import {
  TimerRun,
  deadlineFromSession,
  deadlineOnClientClock,
  remainingWholeSeconds,
  type StartedSession,
  type TimerClient,
  type TimerRunSnapshot,
} from './timerRun'

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  let reject: (error: unknown) => void = () => {}
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function harness(now: { value: number }) {
  const started = deferred<StartedSession>()
  const stops: Array<{ id: string; capability: string }> = []
  const reads: string[] = []
  let startSignal: AbortSignal | null = null
  const client: TimerClient = {
    start(input, signal) {
      startSignal = signal
      return started.promise.then((session) => ({
        id: input.id,
        capability: input.capability,
        startedAt: session.startedAt,
        durationSeconds: session.durationSeconds,
      }))
    },
    async stop(handle) {
      stops.push(handle)
    },
    async read(handle) {
      reads.push(handle.id)
    },
  }
  const snapshots: TimerRunSnapshot[] = []
  const run = new TimerRun(client, () => now.value)
  return {
    run,
    stops,
    reads,
    snapshots,
    signal: () => startSignal,
    resolve(session?: Partial<StartedSession>) {
      started.resolve({
        id: 'pending',
        capability: 'pending',
        startedAt: new Date(0).toISOString(),
        durationSeconds: 1,
        ...session,
      })
    },
    hear(snapshot: TimerRunSnapshot) {
      snapshots.push(snapshot)
    },
  }
}

async function flush() {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

describe('remainingWholeSeconds', () => {
  it('keeps the last partial second instead of finishing half a second early', () => {
    const deadline = 10_000
    expect(remainingWholeSeconds(deadline, deadline - 1_500)).toBe(2)
    expect(remainingWholeSeconds(deadline, deadline - 1_000)).toBe(1)
    expect(remainingWholeSeconds(deadline, deadline - 400)).toBe(1)
    expect(remainingWholeSeconds(deadline, deadline)).toBe(0)
    expect(deadlineFromSession('2026-01-01T00:00:00.000Z', 1)).toBe(Date.parse('2026-01-01T00:00:00.000Z') + 1000)
  })

  it('ignores a server timestamp that sits outside the round trip', () => {
    const sentAt = 60_000
    const receivedAt = 60_040
    const ahead = deadlineOnClientClock({
      sentAt,
      receivedAt,
      startedAt: new Date(40).toISOString(),
      durationSeconds: 1,
    })
    expect(ahead).toBe(receivedAt + 1000)

    const behind = deadlineOnClientClock({
      sentAt: 0,
      receivedAt: 40,
      startedAt: new Date(60_000).toISOString(),
      durationSeconds: 30,
    })
    expect(behind).toBe(40 + 30_000)

    const matched = deadlineOnClientClock({
      sentAt: 0,
      receivedAt: 600,
      startedAt: new Date(600).toISOString(),
      durationSeconds: 1,
    })
    expect(matched).toBe(1_600)
  })
})

describe('TimerRun', () => {
  it('does not finish while 400ms remain, then finishes on the server deadline', () => {
    const now = { value: 0 }
    const { run, hear } = harness(now)
    run.begin(1, hear)
    now.value = 600
    expect(run.sampleRemaining(now.value)).toBe(1)
    expect(run.shouldFinish(now.value)).toBe(false)
    now.value = 1_000
    expect(run.shouldFinish(now.value)).toBe(false)
    expect(run.sampleRemaining(now.value)).toBe(0)
  })

  it('aligns the deadline to the server and does not stop a one-second session early', async () => {
    const now = { value: 0 }
    const { run, stops, reads, snapshots, hear, resolve } = harness(now)
    run.begin(1, hear)
    now.value = 600
    resolve({
      startedAt: new Date(600).toISOString(),
      durationSeconds: 1,
    })
    await flush()
    expect(stops).toHaveLength(0)
    expect(reads).toHaveLength(1)
    expect(run.sampleRemaining(now.value)).toBe(1)
    expect(run.shouldFinish(now.value)).toBe(false)
    now.value = 1_599
    expect(run.shouldFinish(now.value)).toBe(false)
    now.value = 1_600
    expect(run.shouldFinish(now.value)).toBe(true)
    run.end('finished', hear)
    expect(stops).toHaveLength(1)
    expect(snapshots.at(-1)?.phase).toBe('finished')
  })

  it('stops a create that is still in flight when the run is cancelled', async () => {
    const now = { value: 0 }
    const { run, stops, snapshots, hear, resolve, signal } = harness(now)
    run.begin(30, hear)
    const started = snapshots[0]
    expect(started?.save).toBe('saving')
    run.end('stopped', hear)
    expect(signal()?.aborted).toBe(true)
    expect(stops).toHaveLength(1)
    expect(stops[0]?.id).toMatch(/^[0-9a-f-]{36}$/)
    resolve({
      id: stops[0]?.id,
      capability: stops[0]?.capability,
      startedAt: new Date(0).toISOString(),
      durationSeconds: 30,
    })
    await flush()
    expect(stops).toHaveLength(1)
    expect(snapshots.some((snapshot) => snapshot.save === 'running-saved')).toBe(false)
    expect(snapshots.some((snapshot) => snapshot.save === 'stopped-saved')).toBe(true)
  })

  it('stops a create that lands after Stop was refused', async () => {
    const now = { value: 0 }
    const started = deferred<StartedSession>()
    const stops: string[] = []
    let attempts = 0
    const client: TimerClient = {
      start: () => started.promise,
      async stop(handle) {
        attempts += 1
        if (attempts === 1) throw new Error('Session request failed (429)')
        stops.push(handle.id)
      },
      async read() {},
    }
    const snapshots: TimerRunSnapshot[] = []
    const run = new TimerRun(client, () => now.value)
    const hear = (snapshot: TimerRunSnapshot) => {
      snapshots.push(snapshot)
    }
    run.begin(30, hear)
    run.end('stopped', hear)
    await flush()
    expect(snapshots.some((snapshot) => snapshot.save === 'stopped-local')).toBe(true)
    expect(stops).toHaveLength(0)
    started.resolve({
      id: 'created',
      capability: 'created',
      startedAt: new Date(0).toISOString(),
      durationSeconds: 30,
    })
    await flush()
    expect(stops).toHaveLength(1)
    expect(snapshots.some((snapshot) => snapshot.save === 'running-saved')).toBe(false)
    expect(snapshots.at(-1)?.save).toBe('stopped-saved')
  })

  it('recovers every refused stop when later runs are also refused', async () => {
    const pending: Array<{ id: string; resolve: (session: StartedSession) => void }> = []
    const stopped: string[] = []
    const refused = new Set<string>()
    const client: TimerClient = {
      start(input) {
        return new Promise((resolve) => {
          pending.push({
            id: input.id,
            resolve: () =>
              resolve({
                id: input.id,
                capability: input.capability,
                startedAt: new Date(0).toISOString(),
                durationSeconds: input.durationSeconds,
              }),
          })
        })
      },
      async stop(handle) {
        if (!refused.has(handle.id)) {
          refused.add(handle.id)
          throw new Error('Session request failed (429)')
        }
        stopped.push(handle.id)
      },
      async read() {},
    }
    const run = new TimerRun(client, () => 0)
    const hear = () => {}
    for (const duration of [30, 20, 10]) {
      run.begin(duration, hear)
      run.end('stopped', hear)
      await flush()
    }
    expect(pending).toHaveLength(3)
    expect(stopped).toHaveLength(0)
    for (const item of pending) item.resolve({} as StartedSession)
    await flush()
    expect(new Set(stopped)).toEqual(new Set(pending.map((item) => item.id)))
  })

  it('resumes a saved session without starting another one', async () => {
    const now = { value: 1_000 }
    const { run, stops, snapshots, hear } = harness(now)
    const handle = { id: '11111111-1111-4111-8111-111111111111', capability: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ' }
    expect(run.adopt({ handle, deadlineMs: 61_000, remaining: 60 }, hear)).toBe(true)
    expect(snapshots.at(-1)?.phase).toBe('running')
    expect(snapshots.at(-1)?.save).toBe('running-saved')
    expect(stops).toHaveLength(0)
    now.value = 61_000
    expect(run.shouldFinish(now.value)).toBe(true)
    run.abandon(hear)
    expect(snapshots.at(-1)?.phase).toBe('idle')
    expect(stops).toHaveLength(0)
  })

  it('keeps the countdown when start fails with 401 or the network', async () => {
    for (const error of [new SessionRequestError(401), new SessionRequestError(null)]) {
      const snapshots: TimerRunSnapshot[] = []
      const run = new TimerRun({
        start() {
          return Promise.reject(error)
        },
        async stop() {},
        async read() {},
      }, () => 0)
      run.begin(30, (snapshot) => snapshots.push(snapshot))
      await flush()
      expect(snapshots.at(-1)?.phase).toBe('running')
      expect(snapshots.at(-1)?.save).toBe('running-local')
      expect(snapshots.at(-1)?.remaining).toBe(30)
    }
  })

  it('stops an in-flight session when the page releases it', async () => {
    const now = { value: 0 }
    const { run, stops, hear, resolve } = harness(now)
    run.begin(30, hear)
    run.release()
    expect(stops).toHaveLength(1)
    resolve()
    await flush()
    expect(stops).toHaveLength(1)
    expect(run.isRunning()).toBe(false)
    run.arm()
    run.begin(15, hear)
    expect(run.isRunning()).toBe(true)
  })

  it('finishes from the server clock when the response arrives after the local deadline', async () => {
    const now = { value: 0 }
    const { run, stops, reads, snapshots, hear, resolve } = harness(now)
    run.begin(1, hear)
    now.value = 1_500
    expect(run.shouldFinish(now.value)).toBe(false)
    expect(stops).toHaveLength(0)
    resolve({ startedAt: new Date(0).toISOString(), durationSeconds: 1 })
    await flush()
    expect(reads).toHaveLength(0)
    expect(stops).toHaveLength(1)
    expect(snapshots.at(-1)?.phase).toBe('finished')
    expect(snapshots.at(-1)?.remaining).toBe(0)
  })

  it('does not finish a short session early when the client clock is ahead of the server', async () => {
    const now = { value: 60_000 }
    const { run, stops, snapshots, hear, resolve } = harness(now)
    run.begin(1, hear)
    now.value = 60_050
    resolve({ startedAt: new Date(50).toISOString(), durationSeconds: 1 })
    await flush()
    expect(stops).toHaveLength(0)
    expect(snapshots.some((snapshot) => snapshot.save === 'finished-saved')).toBe(false)
    expect(run.shouldFinish(now.value)).toBe(false)
    expect(run.sampleRemaining(now.value)).toBe(1)
    expect(snapshots.at(-1)?.deadlineMs).toBe(60_050 + 1000)
    now.value = 61_049
    expect(run.shouldFinish(now.value)).toBe(false)
    now.value = 61_050
    expect(run.shouldFinish(now.value)).toBe(true)
  })

  it('does not stretch a session when the client clock is behind the server', async () => {
    const now = { value: 0 }
    const { run, stops, snapshots, hear, resolve } = harness(now)
    run.begin(30, hear)
    now.value = 40
    resolve({ startedAt: new Date(60_000).toISOString(), durationSeconds: 30 })
    await flush()
    expect(stops).toHaveLength(0)
    expect(snapshots.at(-1)?.deadlineMs).toBe(40 + 30_000)
    expect(run.shouldFinish(now.value)).toBe(false)
    now.value = 30_039
    expect(run.shouldFinish(now.value)).toBe(false)
    now.value = 30_040
    expect(run.shouldFinish(now.value)).toBe(true)
  })

  it('extends only after the server has accepted the session', async () => {
    const now = { value: 0 }
    const { run, snapshots, hear, resolve } = harness(now)
    run.begin(60, hear)
    expect(run.extend(300, hear)).toBe(false)
    expect(snapshots.at(-1)?.deadlineMs).toBe(60_000)
    now.value = 1_000
    resolve({ startedAt: new Date(1_000).toISOString(), durationSeconds: 60 })
    await flush()
    const accepted = snapshots.at(-1)?.deadlineMs
    expect(accepted).toBe(61_000)
    expect(run.extend(300, hear)).toBe(true)
    expect(snapshots.at(-1)?.deadlineMs).toBe(61_000 + 300_000)
    expect(run.sampleRemaining(now.value)).toBe(360)
    expect(run.extend(0, hear)).toBe(false)
    expect(run.extend(1.5, hear)).toBe(false)
    run.end('stopped', hear)
    expect(run.extend(300, hear)).toBe(false)
  })
})
