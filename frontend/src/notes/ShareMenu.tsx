import { useEffect, useId, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { mapUserFacingMessage, useI18n } from '../i18n'
import { createShareLink, revokeShareLinks } from './notesClient'
import {
  gmailShareUrl,
  shareExpiryLabel,
  telegramShareUrl,
  whatsAppShareUrl,
  type ShareLink,
} from './notesModel'

type Props = {
  documentId: string
  name: string
  link: ShareLink | null
  reduced: boolean
  onLink: (link: ShareLink | null) => void
  onClose: () => void
  onUnauthenticated: () => void
}

export default function ShareMenu({
  documentId,
  name,
  link,
  reduced,
  onLink,
  onClose,
  onUnauthenticated,
}: Props) {
  const { t } = useI18n()
  const menuId = useId()
  const ref = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  const onUnauthenticatedRef = useRef(onUnauthenticated)
  const onLinkRef = useRef(onLink)
  const linkRef = useRef(link)
  const pending = useRef<Promise<ShareLink | null> | null>(null)
  onCloseRef.current = onClose
  onUnauthenticatedRef.current = onUnauthenticated
  onLinkRef.current = onLink
  linkRef.current = link
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  useEffect(() => {
    const node = ref.current
    node?.querySelector<HTMLElement>('a, button')?.focus()
    const onPointer = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (node?.contains(target)) return
      if (target instanceof Element && target.closest('[data-share-toggle]')) return
      onCloseRef.current()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onCloseRef.current()
      }
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  const ensureLink = (): Promise<ShareLink | null> => {
    if (linkRef.current) return Promise.resolve(linkRef.current)
    if (pending.current) return pending.current
    setBusy(true)
    setError(null)
    const request = createShareLink(documentId).then((result) => {
      pending.current = null
      setBusy(false)
      if (!result.ok) {
        if (result.kind === 'unauthenticated') onUnauthenticatedRef.current()
        setError(result.kind === 'not_found' ? t('notes.shareFailed') : result.message)
        return null
      }
      linkRef.current = result.data
      onLinkRef.current(result.data)
      return result.data
    })
    pending.current = request
    return request
  }

  const openTarget = (urlFor: (shareUrl: string) => string) => {
    const existing = linkRef.current
    if (existing) {
      window.open(urlFor(existing.url), '_blank', 'noopener,noreferrer')
      return
    }
    const popup = window.open('', '_blank')
    void ensureLink().then((current) => {
      if (!current || !popup) {
        popup?.close()
        return
      }
      popup.opener = null
      popup.location.href = urlFor(current.url)
    })
  }

  const expiry = link?.expiresAt ? shareExpiryLabel(link.expiresAt) : null

  const copyDiscord = async () => {
    const current = await ensureLink()
    if (!current) return
    try {
      await navigator.clipboard.writeText(current.url)
      setNotice(t('notes.discordCopied'))
    } catch {
      setNotice(t('notes.copyFailed'))
    }
  }

  const nativeShare = async () => {
    const current = await ensureLink()
    if (!current || !navigator.share) return
    try {
      await navigator.share({ title: name, url: current.url })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      setNotice(t('notes.shareSheetFailed'))
    }
  }

  const revoke = async () => {
    if (!linkRef.current) return
    setBusy(true)
    const result = await revokeShareLinks(documentId)
    setBusy(false)
    if (!result.ok) {
      if (result.kind === 'unauthenticated') onUnauthenticated()
      setError(result.message)
      return
    }
    linkRef.current = null
    onLink(null)
    setNotice(t('notes.linkRevoked'))
  }

  return (
    <motion.div
      ref={ref}
      id={menuId}
      className="share-menu"
      role="menu"
      aria-label={t('notes.shareNote', { name })}
      initial={reduced ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduced ? { duration: 0 } : { duration: 0.16 }}
    >
      {busy && !link ? <p className="share-status">{t('notes.creatingLink')}</p> : null}
      {error ? <p className="share-status" role="alert">{mapUserFacingMessage(error)}</p> : null}
      {expiry ? <p className="share-expiry">{expiry}</p> : null}
      <button type="button" role="menuitem" onClick={() => openTarget((url) => whatsAppShareUrl(url, name))} disabled={busy && !link}>
        WhatsApp
      </button>
      <button type="button" role="menuitem" onClick={() => openTarget((url) => gmailShareUrl(url, name))} disabled={busy && !link}>
        Gmail
      </button>
      <button type="button" role="menuitem" onClick={() => openTarget((url) => telegramShareUrl(url, name))} disabled={busy && !link}>
        Telegram
      </button>
      <button type="button" role="menuitem" onClick={() => void copyDiscord()} disabled={busy && !link}>
        Discord
      </button>
      {canNativeShare ? (
        <button type="button" role="menuitem" onClick={() => void nativeShare()} disabled={busy && !link}>
          {t('notes.shareMore')}
        </button>
      ) : null}
      {link ? (
        <button type="button" role="menuitem" onClick={() => void revoke()} disabled={busy}>
          {t('notes.revokeLink')}
        </button>
      ) : null}
      {notice ? (
        <p className="share-notice" role="status">
          {notice}
        </p>
      ) : null}
    </motion.div>
  )
}
