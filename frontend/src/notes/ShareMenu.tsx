import { useEffect, useId, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { createShareLink, revokeShareLinks } from './notesClient'
import {
  DISCORD_COPIED,
  gmailShareUrl,
  shareExpiryLabel,
  telegramShareUrl,
  whatsAppShareUrl,
  type ShareLink,
} from './notesModel'

const cache = new Map<string, ShareLink>()

type Props = {
  documentId: string
  name: string
  reduced: boolean
  onClose: () => void
  onUnauthenticated: () => void
}

export default function ShareMenu({ documentId, name, reduced, onClose, onUnauthenticated }: Props) {
  const menuId = useId()
  const ref = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  const onUnauthenticatedRef = useRef(onUnauthenticated)
  onCloseRef.current = onClose
  onUnauthenticatedRef.current = onUnauthenticated
  const [link, setLink] = useState<ShareLink | null>(() => cache.get(documentId) ?? null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(!cache.has(documentId))
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  useEffect(() => {
    if (cache.has(documentId)) return
    let active = true
    void createShareLink(documentId).then((result) => {
      if (!active) return
      setBusy(false)
      if (!result.ok) {
        if (result.kind === 'unauthenticated') onUnauthenticatedRef.current()
        setError(result.kind === 'not_found' ? 'This note could not be shared.' : result.message)
        return
      }
      cache.set(documentId, result.data)
      setLink(result.data)
    })
    return () => {
      active = false
    }
  }, [documentId])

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

  const expiry = link?.expiresAt ? shareExpiryLabel(link.expiresAt) : null

  const copyDiscord = async () => {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link.url)
      setNotice(DISCORD_COPIED)
    } catch {
      setNotice('Could not copy the link.')
    }
  }

  const nativeShare = async () => {
    if (!link || !navigator.share) return
    try {
      await navigator.share({ title: name, url: link.url })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      setNotice('Could not open the share sheet.')
    }
  }

  const revoke = async () => {
    setBusy(true)
    const result = await revokeShareLinks(documentId)
    setBusy(false)
    if (!result.ok) {
      if (result.kind === 'unauthenticated') onUnauthenticated()
      setError(result.message)
      return
    }
    cache.delete(documentId)
    setLink(null)
    setNotice('Link revoked.')
  }

  return (
    <motion.div
      ref={ref}
      id={menuId}
      className="share-menu"
      role="menu"
      aria-label={`Share ${name}`}
      initial={reduced ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduced ? { duration: 0 } : { duration: 0.16 }}
    >
      {busy && !link ? <p className="share-status">Creating a link…</p> : null}
      {error ? <p className="share-status" role="alert">{error}</p> : null}
      {link ? (
        <>
          {expiry ? <p className="share-expiry">{expiry}</p> : null}
          <a role="menuitem" href={whatsAppShareUrl(link.url, name)} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
          <a role="menuitem" href={gmailShareUrl(link.url, name)} target="_blank" rel="noopener noreferrer">
            Gmail
          </a>
          <a role="menuitem" href={telegramShareUrl(link.url, name)} target="_blank" rel="noopener noreferrer">
            Telegram
          </a>
          <button type="button" role="menuitem" onClick={() => void copyDiscord()}>
            Discord
          </button>
          {canNativeShare ? (
            <button type="button" role="menuitem" onClick={() => void nativeShare()}>
              Share…
            </button>
          ) : null}
          <button type="button" role="menuitem" onClick={() => void revoke()} disabled={busy}>
            Revoke link
          </button>
        </>
      ) : null}
      {notice ? (
        <p className="share-notice" role="status">
          {notice}
        </p>
      ) : null}
    </motion.div>
  )
}

export function clearShareCache(documentId?: string) {
  if (documentId) cache.delete(documentId)
  else cache.clear()
}
