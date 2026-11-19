/**
 * One heads-up at a time. A newer note replaces the one on screen.
 * Closing never moves keyboard focus.
 */

import type { Notice } from './schedule'

export const TOAST_VISIBLE_MS = 12_000

export type Toast = Notice & { until: number }

export type ToastEvent =
  | { type: 'push'; notice: Notice; nowMs: number }
  | { type: 'dismiss'; id: string }
  | { type: 'escape' }
  | { type: 'expire'; nowMs: number }
  | { type: 'clear' }

export function reduceToasts(toasts: readonly Toast[], event: ToastEvent): { toasts: Toast[]; focus: null } {
  if (event.type === 'clear') return { toasts: [], focus: null }
  if (event.type === 'expire') {
    return { toasts: toasts.filter((toast) => toast.until > event.nowMs), focus: null }
  }
  if (event.type === 'dismiss') {
    return { toasts: toasts.filter((toast) => toast.id !== event.id), focus: null }
  }
  if (event.type === 'escape') {
    if (toasts.length === 0) return { toasts: [], focus: null }
    return { toasts: toasts.slice(0, -1), focus: null }
  }
  if (toasts.some((toast) => toast.id === event.notice.id)) return { toasts: [...toasts], focus: null }
  return { toasts: [{ ...event.notice, until: event.nowMs + TOAST_VISIBLE_MS }], focus: null }
}
