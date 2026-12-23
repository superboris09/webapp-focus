import { useState } from 'react'
import { inspectWorkspace } from './workspace'
import type { FlashcardsRepository } from './repository'
import { useI18n } from '../i18n'

export default function WorkspaceTransfer({ repository, onImported }: { repository: FlashcardsRepository; onImported: () => void }) {
  const { t } = useI18n()
  const [candidate, setCandidate] = useState<{ source: string; digest: string; count: number } | null>(null)
  const [busy, setBusy] = useState(false), [confirmed, setConfirmed] = useState(false), [error, setError] = useState('')
  async function select(file?: File) {
    setCandidate(null); setConfirmed(false); setError(''); if (!file) return; setBusy(true)
    try { if (file.size > 512 * 1024 * 1024) throw new Error(t('flashcards.transfer.tooLarge'))
      const source = await file.text(), checked = await inspectWorkspace(source)
      setCandidate({ source, digest: checked.digest, count: checked.importCount })
    } catch (cause) { setError(cause instanceof Error ? cause.message : t('flashcards.transfer.unreadable')) } finally { setBusy(false) }
  }
  return <details><summary>{t('flashcards.transfer.summary')}</summary><p>{t('flashcards.transfer.note')}</p>
    <label className="cards-file">{t('flashcards.transfer.choose')}<input type="file" accept=".json" disabled={busy} onChange={event => { void select(event.target.files?.[0]); event.target.value = '' }} /></label>
    {busy && <p role="status">{t('flashcards.transfer.processing')}</p>}{error && <p role="alert" className="cards-error">{error}</p>}
    {candidate && <><p>{t('flashcards.transfer.checked', { count: candidate.count })}</p><label><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />{t('flashcards.transfer.confirm')}</label>
      <button type="button" disabled={busy || !confirmed} onClick={() => { setBusy(true); void repository.importWorkspace(candidate.source, candidate.digest).then(() => { setCandidate(null); onImported() }).catch(cause => setError(String(cause))).finally(() => setBusy(false)) }}>{t('flashcards.transfer.restoreNow')}</button></>}
  </details>
}
