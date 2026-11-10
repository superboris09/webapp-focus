import { useEffect, useRef } from 'react'
import type { AccountResult } from './accountClient'

export default function AccountSummary({ result }: { result: AccountResult }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const visible = result.state === 'invalid' || result.state === 'unavailable'

  useEffect(() => {
    if (!visible) return
    ref.current?.focus()
  }, [visible, result.state, result.message])

  if (!visible) return null

  return (
    <p className="form-alert" role="alert" tabIndex={-1} ref={ref}>
      {result.message}
    </p>
  )
}
