import { useState } from 'react'
import { inspectWorkspace } from './workspace'
import type { FlashcardsRepository } from './repository'

export default function WorkspaceTransfer({ repository, onImported }: { repository: FlashcardsRepository; onImported: () => void }) {
  const [candidate, setCandidate] = useState<{ source: string; digest: string; count: number } | null>(null)
  const [busy, setBusy] = useState(false), [confirmed, setConfirmed] = useState(false), [error, setError] = useState('')
  async function select(file?: File) {
    setCandidate(null); setConfirmed(false); setError(''); if (!file) return; setBusy(true)
    try { if (file.size > 512 * 1024 * 1024) throw new Error('Die Gesamtsicherung ist größer als 512 MiB.')
      const source = await file.text(), checked = await inspectWorkspace(source)
      setCandidate({ source, digest: checked.digest, count: checked.importCount })
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Sicherung nicht lesbar.') } finally { setBusy(false) }
  }
  return <details><summary>Focus-Gesamtsicherung wiederherstellen</summary><p>Enthält auch Änderungen, entfernte Daten, Modulzuordnungen und laufende Sitzungen. Wiederherstellung ausschließlich in einem leeren Karteikartenbereich; Focus-Module und Kalender werden nicht verändert.</p>
    <label className="cards-file">Focus-Gesamtsicherung auswählen<input type="file" accept=".json" disabled={busy} onChange={event => { void select(event.target.files?.[0]); event.target.value = '' }} /></label>
    {busy && <p role="status">Sicherung wird verarbeitet …</p>}{error && <p role="alert" className="cards-error">{error}</p>}
    {candidate && <><p>Prüfsumme, Originalarchive, Lernstände und Medien geprüft: {candidate.count} Datenbestände.</p><label><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />Gesamtsicherung in diesen leeren Karteikartenbereich übernehmen</label>
      <button type="button" disabled={busy || !confirmed} onClick={() => { setBusy(true); void repository.importWorkspace(candidate.source, candidate.digest).then(() => { setCandidate(null); onImported() }).catch(cause => setError(String(cause))).finally(() => setBusy(false)) }}>Gesamtsicherung jetzt wiederherstellen</button></>}
  </details>
}
