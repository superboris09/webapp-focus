import type { ReactNode } from 'react'

/** Shared semantics and appearance; information never triggers an intrusive alert. */
export default function FeedbackMessage({ kind = 'info', title, children }: {
  kind?: 'info' | 'success' | 'warning' | 'error'; title?: string; children: ReactNode
}) {
  return <div className={`focus-message focus-message-${kind}`} role={kind === 'error' ? 'alert' : kind === 'success' ? 'status' : undefined}>
    {title && <strong className="focus-message-title">{title}</strong>}{children}
  </div>
}
