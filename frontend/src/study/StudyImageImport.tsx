import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import type { StudyModule } from '../modules/module.types'
import { CATEGORIES, moduleNameKey, type OrganizerDocument } from './organizer'
import { blankImportRow, catalogImportRows, catalogPreviewFromOcr, importDuplicates, initialImportRows, prepareCatalogImport, prepareImageImport, recognizeModuleRows, validateImageFile, type ImportResult, type ImportRow } from './imageImport'
import { recognizeStudyImage, type OcrProgress, type OcrResult } from './localOcr'
import { suggestStudyCatalog, TU_DARMSTADT_CATALOG } from './studyCatalog'

type Props = {
  document: OrganizerDocument; focusModules: readonly StudyModule[]; disabled: boolean
  onConfirm: (result: ImportResult, expected: OrganizerDocument) => boolean; onClose: () => void
  recognize?: typeof recognizeStudyImage
}
export default function StudyImageImport({ document, focusModules, disabled, onConfirm, onClose, recognize = recognizeStudyImage }: Props) {
  const [source] = useState(document)
  const [rows, setRows] = useState<ImportRow[]>([])
  const [image, setImage] = useState<File | null>(null)
  const [imageUrl, setImageUrl] = useState('')
  const [rawText, setRawText] = useState('')
  const [error, setError] = useState('')
  const [suggestion, setSuggestion] = useState<ReturnType<typeof suggestStudyCatalog>>(null)
  const [mode, setMode] = useState<'general' | 'pending' | 'catalog'>('pending')
  const recognition = useRef<OcrResult | null>(null)
  const [programConfirmed, setProgramConfirmed] = useState(false)
  const [poConfirmed, setPoConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<OcrProgress>({ label: 'Bereit für ein Bild', fraction: 0 })
  const controller = useRef<AbortController | null>(null)
  const panel = useRef<HTMLElement>(null)
  const errorRef = useRef<HTMLParagraphElement>(null)
  const stale = JSON.stringify(source) !== JSON.stringify(document)
  useEffect(() => {
    panel.current?.focus()
    return () => { controller.current?.abort() }
  }, [])
  useEffect(() => {
    if (!image) return
    const url = URL.createObjectURL(image)
    setImageUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [image])
  useEffect(() => { if (error) errorRef.current?.focus() }, [error])
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    const leave = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const anchor = event.target.closest('a[href]')
      if (!anchor || anchor.getAttribute('href')?.startsWith('#') || anchor.getAttribute('target') === '_blank') return
      if (!window.confirm('Ungespeicherte Importvorschau verwerfen und die Seite verlassen?')) { event.preventDefault(); event.stopPropagation() }
    }
    if (!rows.length && !busy) return
    window.addEventListener('beforeunload', unload)
    window.document.addEventListener('click', leave, true)
    return () => { window.removeEventListener('beforeunload', unload); window.document.removeEventListener('click', leave, true) }
  }, [rows.length, busy])
  function update(key: string, patch: Partial<ImportRow>) {
    setRows(current => current.map(row => row.key === key ? { ...row, ...patch } : row))
    setError('')
  }
  function applyRecognition(result: OcrResult) {
    recognition.current = result
    setRawText(result.text)
    const identified = catalogPreviewFromOcr(`${result.text}\n${result.lines.map(line => line.text).join('\n')}`, source, focusModules, result.lines)
    setSuggestion(identified?.suggestion ?? null); setRows(identified?.rows ?? [])
    setMode('pending'); setProgramConfirmed(false); setPoConfirmed(false)
  }
  function useGeneralOcr() {
    if (mode === 'catalog' && !window.confirm('Katalogvorschau verwerfen und allgemeine OCR verwenden?')) return
    try {
      const detected = recognizeModuleRows(recognition.current?.lines ?? [])
      if (detected.length > 500) throw new Error('Mehr als 500 mögliche Einträge erkannt. Bitte einen kleineren Bildausschnitt verwenden.')
      setRows(initialImportRows(detected, source)); setMode('general'); setError('')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Allgemeine OCR konnte nicht ausgewertet werden.') }
  }
  async function select(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (rows.length && !window.confirm('Bisherige Importvorschau verwerfen und ein anderes Bild erkennen?')) return
    try { validateImageFile(file) } catch (cause) { setError(String(cause instanceof Error ? cause.message : cause)); return }
    controller.current?.abort()
    const task = new AbortController()
    controller.current = task
    setRows([]); recognition.current = null; setSuggestion(null); setMode('pending'); setProgramConfirmed(false); setPoConfirmed(false)
    setRawText(''); setImage(file); setError(''); setBusy(true)
    setProgress({ label: 'Bild wird geprüft', fraction: 0 })
    try {
      const result = await recognize(file, { signal: task.signal, onProgress: next => {
        if (!task.signal.aborted) setProgress(previous => ({ ...next, fraction: Math.max(previous.fraction, next.fraction) }))
      } })
      if (!task.signal.aborted) { applyRecognition(result); setProgress({ label: 'Erkennung abgeschlossen. Bitte alle Einträge prüfen.', fraction: 1 }) }
    } catch (cause) {
      if (!task.signal.aborted) setError(`Bilderkennung fehlgeschlagen: ${cause instanceof Error ? cause.message : 'Unbekannter Fehler'}. Einträge können manuell ergänzt werden.`)
    } finally { if (!task.signal.aborted) setBusy(false) }
  }
  function cancelRecognition() {
    controller.current?.abort(); setBusy(false)
    setProgress({ label: 'Erkennung abgebrochen. Es wurde nichts gespeichert.', fraction: 0 })
  }
  function close() {
    if ((rows.length || busy) && !window.confirm('Import abbrechen? Die ungespeicherte Vorschau wird verworfen.')) return
    controller.current?.abort(); onClose()
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || disabled || stale || mode === 'pending') return
    try {
      const result = mode === 'catalog' && suggestion
        ? prepareCatalogImport(source, rows, focusModules, () => crypto.randomUUID(), suggestion.catalog.id, programConfirmed && poConfirmed)
        : prepareImageImport(source, rows, focusModules, () => crypto.randomUUID())
      if (!result.added && !result.matched && mode !== 'catalog') throw new Error('Alle Einträge werden übersprungen. Bitte einen Eintrag hinzufügen oder bewusst zuordnen, oder den Import abbrechen.')
      if (!onConfirm(result, source)) setError('Import konnte nicht gespeichert werden. Die Vorschau bleibt erhalten. Bitte den Fehler beim Organizer prüfen.')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Import nicht möglich. Die Vorschau bleibt erhalten.') }
  }
  return <section className="study-import study-card" ref={panel} tabIndex={-1} aria-labelledby="study-import-title">
    <h3 id="study-import-title">Studienplan als Bild importieren</h3>
    <p>PNG, JPG/JPEG oder WebP, bis 15 MB und 20 Megapixel. Die Erkennung läuft lokal. Das Bild wird weder hochgeladen noch dauerhaft gespeichert. OCR- und Sprachdateien werden von dieser Website geladen.</p>
    <label className="study-field"><span>Studienplanbild auswählen</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy || disabled || stale} onChange={select} /></label>
    <p role="status">{progress.label}</p>
    {busy && <><progress aria-label="Fortschritt der lokalen Bilderkennung" max={1} value={progress.fraction} /><button type="button" className="study-secondary" onClick={cancelRecognition}>Erkennung abbrechen</button></>}
    {imageUrl && <details className="study-image-reference"><summary>Originalbild zum Vergleichen: {image?.name}</summary><a href={imageUrl} target="_blank" rel="noreferrer">Originalbild groß öffnen</a><img src={imageUrl} alt="Hochgeladener Studienverlaufsplan als Referenz für die manuelle Prüfung" /></details>}
    <p className="study-warning">Bei erkanntem Katalog stammen alle Modulnamen, CP und Ursprungssemester aus dem geprüften Katalog. Die OCR identifiziert nur die Vorlage. Kreuze und Häkchen werden niemals als „Bestanden“ übernommen; neue Module starten mit „Offen“.</p>
    {stale && <p className="study-error" role="alert">Der Organizer wurde seit dem Öffnen dieser Vorschau geändert. Bitte Import schließen und neu starten. Gespeicherte Daten werden nicht überschrieben.</p>}
    {error && <p ref={errorRef} tabIndex={-1} className="study-error" role="alert">{error}</p>}
    {suggestion ? <section className="study-catalog-suggestion" aria-label="Katalogvorschlag">
      <h4>Mögliche Vorlage: {suggestion.catalog.university} · {suggestion.catalog.program} · {suggestion.catalog.regulations}</h4>
      <p>{suggestion.reason}</p>
      <p>Geprüfter Katalog: 32 konkrete Module · 158 CP + 2 Anforderungsgruppen · Abschlussziel 180 CP. Katalogstand 04.02.2021, geprüft am {suggestion.catalog.checkedAt}. Dein Studienprofil wird nicht verändert.</p>
      <details><summary>Quellen und Unterschiede zur Grafik</summary><ul>{suggestion.catalog.sources.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> · {s.pages}</li>)}</ul><ul>{suggestion.catalog.differences.map(d => <li key={d}>{d}</li>)}</ul></details>
      <label className="study-check"><input type="checkbox" checked={programConfirmed} disabled={mode === 'catalog'} onChange={e => setProgramConfirmed(e.target.checked)} />Ich bestätige TU Darmstadt, Bachelor Maschinenbau – Sustainable Engineering als meinen Studiengang.</label>
      <label className="study-check"><input type="checkbox" checked={poConfirmed} disabled={mode === 'catalog'} onChange={e => setPoConfirmed(e.target.checked)} />Ich habe geprüft, dass PO 2021 (Katalogstand 2021-IV) für mich gilt.</label>
      <div className="study-actions"><button type="button" disabled={!programConfirmed || !poConfirmed || mode === 'catalog' || busy || disabled || stale} onClick={() => {
        setRows(catalogImportRows(suggestion.catalog, source, focusModules)); setMode('catalog'); setError('')
      }}>Bestätigten Katalog verwenden</button>
      <button type="button" className="study-secondary" disabled={busy || disabled || stale || mode === 'general'} onClick={useGeneralOcr}>Allgemeine OCR verwenden</button></div>
    </section> : <section className="study-catalog-fallback" aria-label="Manuelle Katalogauswahl">
      <h4>{recognition.current ? 'Keine eindeutige Katalogübereinstimmung erkannt' : 'Unterstützten Katalog auswählen'}</h4>
      <p>{recognition.current ? 'Der erkannte Text reicht nicht zur sicheren Zuordnung. Es werden keine OCR-Fragmente als Module vorbelegt. Wähle den Katalog manuell, wenn Studiengang und PO zu dir gehören.' : 'Du kannst einen unterstützten Katalog manuell auswählen oder zunächst dein Bild erkennen lassen.'}</p>
      <div className="study-actions"><button type="button" disabled={busy || disabled || stale} onClick={() => {
        setSuggestion({ catalog: TU_DARMSTADT_CATALOG, matched: 0, reason: 'Manuell ausgewählt. Keine eindeutige Bildübereinstimmung; Studiengang und PO müssen ausdrücklich bestätigt werden.' })
        setRows(catalogImportRows(TU_DARMSTADT_CATALOG, source, focusModules)); setMode('pending'); setProgramConfirmed(false); setPoConfirmed(false); setError('')
      }}>TU Darmstadt · Maschinenbau · PO 2021 prüfen</button>
      <button type="button" className="study-secondary" disabled={busy || disabled || stale || mode === 'general'} onClick={useGeneralOcr}>Allgemeine OCR verwenden</button></div>
    </section>}
    <details><summary>Erkannten Text prüfen oder manuell eingeben</summary>
      <label className="study-field"><span>Text (eine Modulzeile je Zeile; CP mit Einheit, z. B. „Mechanik 5 CP“)</span><textarea rows={8} value={rawText} disabled={busy} onChange={e => setRawText(e.target.value)} /></label>
      <button type="button" className="study-secondary" disabled={busy || !rawText.trim()} onClick={() => {
        if (rows.length && !window.confirm('Vorschau durch die korrigierten Textzeilen ersetzen?')) return
        const lines = rawText.split('\n').filter(text => text.trim()).map((text, i) => ({ text, confidence: 100, bbox: { x0: 0, x1: 0, y0: i * 20, y1: i * 20 + 15 } }))
        try { setError(''); applyRecognition({ text: rawText, lines }) } catch (cause) { setError(String(cause)) }
      }}>Vorschau aus Text neu erstellen</button>
      <p>Ohne Positionsdaten bleiben Semester leer. Kategorien bitte ergänzen. Diese Aktion ersetzt nur die ungespeicherte Vorschau.</p>
    </details>
    {(mode === 'general' || suggestion) && <form onSubmit={submit}>
      <fieldset disabled={busy || disabled || stale || mode === 'pending'}><legend>{mode === 'general' ? 'Bearbeitbare Importvorschau' : 'Geprüfte Katalogvorschau'} · {rows.length} Einträge</legend>
        {mode !== 'general' && <><p>Wahlpflichtbereich: 16–19 CP · Studium Generale: 3–6 CP. Zusammen werden 22 CP benötigt. Beide werden als Anforderungen gespeichert und nicht als Module oder bestandene CP gezählt.</p>
          <p>Katalogsemester werden als ursprüngliche Empfehlungen für die Grafik gespeichert. Deine tatsächliche Semesterplanung wird nicht vorbelegt.</p>
          <button type="button" className="study-secondary" onClick={() => setRows(current => current.map(row => {
            const matches = importDuplicates(row, source)
            return matches.length === 1 ? { ...row, action: 'match', targetId: matches[0].id, attachOriginal: true } : row
          }))}>Eindeutige vorhandene Organizer-Module zuordnen und fehlende Ursprungssemester ergänzen</button>
          <p>Diese ausdrückliche Zuordnung ergänzt nur fehlende Katalogreferenzen und Ursprungssemester. Vorhandene Namen, CP, Status, Semesterplanung und bekannte Ursprungssemester bleiben erhalten.</p></>}
        <ImportRows rows={rows} document={source} focusModules={focusModules} catalogMode={mode !== 'general'} onUpdate={update} onRemove={key => setRows(current => current.filter(row => row.key !== key))} />
        <div className="study-actions">{mode === 'general' && <button type="button" className="study-secondary" disabled={rows.length >= 500} onClick={() => setRows(current => [...current, blankImportRow(crypto.randomUUID())])}>Eintrag manuell ergänzen</button>}
          <button type="submit" disabled={!rows.length}>Geprüften Import bestätigen und speichern</button></div>
        <p>Bestätigte neue Einträge werden gemeinsam gespeichert. „Zuordnen“ erkennt einen vorhandenen Organizer-Eintrag als denselben an und behält dessen Name, CP, Status und Semester unverändert.</p>
      </fieldset>
    </form>}
    <button type="button" className="study-secondary" onClick={close}>Import abbrechen</button>
  </section>
}

export function ImportRows({ rows, document, focusModules, onUpdate, onRemove, catalogMode = false }: {
  rows: readonly ImportRow[]; document: OrganizerDocument; focusModules: readonly StudyModule[]
  onUpdate: (key: string, patch: Partial<ImportRow>) => void; onRemove: (key: string) => void
  catalogMode?: boolean
}) {
  return <ol className="study-import-rows">{rows.map((row, i) => {
    const duplicates = importDuplicates(row, document)
    const withinPreview = rows.some(other => other.key !== row.key && other.action === 'add' && row.name.trim() && moduleNameKey(other.name) === moduleNameKey(row.name))
    return <li className="study-import-row" key={row.key}>
      <div className="study-import-summary"><strong>{row.name || 'Unklarer Textblock'}</strong><span>{row.credits ? `${row.credits} CP` : 'CP ungeklärt'}</span><span>{row.semester ? `Semester ${row.semester}` : 'Semester unbekannt'}</span><span>{duplicates.length ? 'Bereits vorhanden' : row.focusModuleId ? 'Focus-Zuordnung vorgeschlagen' : row.action === 'skip' ? 'Unklar / übersprungen' : 'Neu'}</span></div>
      <label className="study-field"><span>Aktion für Eintrag {i + 1}</span><select value={row.action} onChange={e => onUpdate(row.key, { action: e.target.value as ImportRow['action'], ...(e.target.value === 'match' && duplicates.length === 1 ? { targetId: duplicates[0].id } : {}), attachOriginal: false })}><option value="add">Als neues Modul hinzufügen</option><option value="skip">Überspringen</option><option value="match">Bestehendem Organizer-Eintrag bewusst zuordnen</option></select></label>
      <details open={row.evidence === 'Manuell ergänzt' || (row.action === 'match' && !row.targetId) || undefined}><summary>{catalogMode ? 'Zuordnung und Quellenangaben' : 'Textblock prüfen / korrigieren'}</summary><p className="study-ocr-evidence">Erkannt: {row.evidence}</p>
      {row.warnings.length > 0 && <ul>{row.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>}
      {!!duplicates.length && <p className="study-warning">Mögliches Duplikat: {duplicates.map(m => m.name).join(', ')}. Bitte überspringen oder bewusst zuordnen.</p>}
      {withinPreview && <p className="study-warning">Der Name erscheint mehrfach in der Vorschau. Bitte nur einmal hinzufügen oder Namen korrigieren.</p>}
      {row.action === 'match' && <label className="study-field"><span>Bestehenden Organizer-Eintrag auswählen</span><select required value={row.targetId} onChange={e => onUpdate(row.key, { targetId: e.target.value })}><option value="">Bitte ausdrücklich auswählen</option>{document.modules.map(m => <option key={m.id} value={m.id}>{m.name} · {m.credits} CP</option>)}</select></label>}
      <div className="study-grid">
        <label className="study-field"><span>Modulname</span><input readOnly={catalogMode} maxLength={160} value={row.name} onChange={e => onUpdate(row.key, { name: e.target.value })} /></label>
        <label className="study-field"><span>CP</span><input readOnly={catalogMode} type="text" inputMode="decimal" placeholder="Bitte prüfen" value={row.credits} onChange={e => onUpdate(row.key, { credits: e.target.value })} /></label>
        <label className="study-field"><span>Ursprünglich empfohlenes Fachsemester</span><input readOnly={catalogMode} type="text" inputMode="numeric" placeholder="Unbekannt, optional" value={row.semester} onChange={e => onUpdate(row.key, { semester: e.target.value })} /></label>
        <label className="study-field"><span>Kategorie</span><select disabled={catalogMode} value={row.category} onChange={e => onUpdate(row.key, { category: e.target.value as ImportRow['category'] })}><option value="">Unbekannt – bitte auswählen</option>{Object.entries(CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      </div>
      {row.action === 'add' && <label className="study-field"><span>Focus-Modul optional zuordnen (ändert dessen Daten nicht)</span><select value={row.focusModuleId} onChange={e => onUpdate(row.key, { focusModuleId: e.target.value })}><option value="">Keine Focus-Zuordnung</option>{focusModules.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
      {row.action === 'match' && catalogMode && <label className="study-check"><input type="checkbox" checked={row.attachOriginal ?? false} onChange={e => onUpdate(row.key, { attachOriginal: e.target.checked })} />Fehlendes Ursprungssemester und Katalogreferenz ergänzen (bekannte Werte bleiben erhalten).</label>}
      <button type="button" className="study-secondary" onClick={() => onRemove(row.key)}>Eintrag {i + 1} aus Vorschau entfernen</button>
      </details>
    </li>
  })}</ol>
}
