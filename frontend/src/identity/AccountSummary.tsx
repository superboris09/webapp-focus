import { useEffect, useRef } from 'react'
import { mapUserFacingMessage, useI18n } from '../i18n'
import { showsAccountAlert, type AccountResult } from './accountClient'

export default function AccountSummary({ result }: { result: AccountResult }) {
  useI18n()
  const ref = useRef<HTMLParagraphElement>(null)
  const visible = showsAccountAlert(result)

  useEffect(() => {
    if (!visible) return
    ref.current?.focus()
  }, [visible, result.state, result.message])

  if (!visible) return null

  return (
    <p className="form-alert" role="alert" tabIndex={-1} ref={ref}>
      {mapUserFacingMessage(result.message)}
    </p>
  )
}
