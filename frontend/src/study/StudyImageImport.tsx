import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useI18n } from '../i18n'
import type { StudyModule } from '../modules/module.types'
import { CATEGORIES, categoryLabel, moduleNameKey, type OrganizerDocument } from './organizer'
import { blankImportRow, catalogImportRows, catalogPreviewFromOcr, importDuplicates, initialImportRows, prepareCatalogImport, prepareImageImport, recognizeModuleRows, validateImageFile, type ImportResult, type ImportRow } from './imageImport'
import { recognizeStudyImage, type OcrProgress, type OcrResult } from './localOcr'
import { suggestStudyCatalog, TU_DARMSTADT_CATALOG } from './studyCatalog'

type Props = {
  document: OrganizerDocument; focusModules: readonly StudyModule[]; disabled: boolean
  onConfirm: (result: ImportResult, expected: OrganizerDocument) => boolean | Promise<boolean>; onClose: () => void
  recognize?: typeof recognizeStudyImage
}
export default function StudyImageImport({ document, focusModules, disabled, onConfirm, onClose, recognize = recognizeStudyImage }: Props) {
  const { t, formatIsoDate } = useI18n()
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
  const [progress, setProgress] = useState<OcrProgress>({ label: '', fraction: 0 })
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
      if (!window.confirm(t('study.importLeave'))) { event.preventDefault(); event.stopPropagation() }
    }
    if (!rows.length && !busy) return
    window.addEventListener('beforeunload', unload)
    window.document.addEventListener('click', leave, true)
    return () => { window.removeEventListener('beforeunload', unload); window.document.removeEventListener('click', leave, true) }
  }, [rows.length, busy, t])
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
    if (mode === 'catalog' && !window.confirm(t('study.importDiscardCatalog'))) return
    try {
      const detected = recognizeModuleRows(recognition.current?.lines ?? [])
      if (detected.length > 500) throw new Error(t('study.importTooMany'))
      setRows(initialImportRows(detected, source)); setMode('general'); setError('')
    } catch (cause) { setError(cause instanceof Error ? cause.message : t('study.importOcrFailed')) }
  }
  async function select(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (rows.length && !window.confirm(t('study.importReplaceImage'))) return
    try { validateImageFile(file) } catch (cause) { setError(String(cause instanceof Error ? cause.message : cause)); return }
    controller.current?.abort()
    const task = new AbortController()
    controller.current = task
    setRows([]); recognition.current = null; setSuggestion(null); setMode('pending'); setProgramConfirmed(false); setPoConfirmed(false)
    setRawText(''); setImage(file); setError(''); setBusy(true)
    setProgress({ label: t('study.importChecking'), fraction: 0 })
    try {
      const result = await recognize(file, { signal: task.signal, onProgress: next => {
        if (!task.signal.aborted) setProgress(previous => ({ ...next, fraction: Math.max(previous.fraction, next.fraction) }))
      } })
      if (!task.signal.aborted) { applyRecognition(result); setProgress({ label: t('study.importDoneReview'), fraction: 1 }) }
    } catch (cause) {
      if (!task.signal.aborted) setError(t('study.importFailed', { detail: cause instanceof Error ? cause.message : t('study.importUnknownError') }))
    } finally { if (!task.signal.aborted) setBusy(false) }
  }
  function cancelRecognition() {
    controller.current?.abort(); setBusy(false)
    setProgress({ label: t('study.importAborted'), fraction: 0 })
  }
  function close() {
    if ((rows.length || busy) && !window.confirm(t('study.importCloseConfirm'))) return
    controller.current?.abort(); onClose()
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || disabled || stale || mode === 'pending') return
    void (async () => {
      try {
        const result = mode === 'catalog' && suggestion
          ? prepareCatalogImport(source, rows, focusModules, () => crypto.randomUUID(), suggestion.catalog.id, programConfirmed && poConfirmed)
          : prepareImageImport(source, rows, focusModules, () => crypto.randomUUID())
        if (!result.added && !result.matched && mode !== 'catalog') throw new Error(t('study.importAllSkipped'))
        if (!(await onConfirm(result, source))) setError(t('study.importSaveFailed'))
      } catch (cause) { setError(cause instanceof Error ? cause.message : t('study.importImpossible')) }
    })()
  }
  return <section className="study-import study-card" ref={panel} tabIndex={-1} aria-labelledby="study-import-title">
    <h3 id="study-import-title">{t('study.importTitle')}</h3>
    <p>{t('study.importHelp')}</p>
    <label className="study-field"><span>{t('study.importChoose')}</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy || disabled || stale} onChange={select} /></label>
    <p role="status">{progress.label || t('study.importReady')}</p>
    {busy && <><progress aria-label={t('study.importProgress')} max={1} value={progress.fraction} /><button type="button" className="study-secondary" onClick={cancelRecognition}>{t('study.importCancelRecognition')}</button></>}
    {imageUrl && <details className="study-image-reference"><summary>{t('study.importOriginalSummary', { name: image?.name ?? '' })}</summary><a href={imageUrl} target="_blank" rel="noreferrer">{t('study.importOpenOriginal')}</a><img src={imageUrl} alt={t('study.importOriginalAlt')} /></details>}
    <p className="study-warning">{t('study.importCatalogWarning')}</p>
    {stale && <p className="study-error" role="alert">{t('study.importStale')}</p>}
    {error && <p ref={errorRef} tabIndex={-1} className="study-error" role="alert">{error}</p>}
    {suggestion ? <section className="study-catalog-suggestion" aria-label={t('study.catalogSuggestion')}>
      <h4>{t('study.catalogPossible', { university: suggestion.catalog.university, program: suggestion.catalog.program, regulations: suggestion.catalog.regulations })}</h4>
      <p>{suggestion.reason}</p>
      <p>{t('study.catalogFacts', { date: formatIsoDate(suggestion.catalog.checkedAt) })}</p>
      <details><summary>{t('study.catalogSources')}</summary><ul>{suggestion.catalog.sources.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> · {s.pages}</li>)}</ul><ul>{suggestion.catalog.differences.map(d => <li key={d}>{d}</li>)}</ul></details>
      <label className="study-check"><input type="checkbox" checked={programConfirmed} disabled={mode === 'catalog'} onChange={e => setProgramConfirmed(e.target.checked)} />{t('study.catalogConfirmProgram')}</label>
      <label className="study-check"><input type="checkbox" checked={poConfirmed} disabled={mode === 'catalog'} onChange={e => setPoConfirmed(e.target.checked)} />{t('study.catalogConfirmPo')}</label>
      <div className="study-actions"><button type="button" disabled={!programConfirmed || !poConfirmed || mode === 'catalog' || busy || disabled || stale} onClick={() => {
        setRows(catalogImportRows(suggestion.catalog, source, focusModules)); setMode('catalog'); setError('')
      }}>{t('study.catalogUse')}</button>
      <button type="button" className="study-secondary" disabled={busy || disabled || stale || mode === 'general'} onClick={useGeneralOcr}>{t('study.catalogUseOcr')}</button></div>
    </section> : <section className="study-catalog-fallback" aria-label={t('study.catalogManual')}>
      <h4>{recognition.current ? t('study.catalogNoMatch') : t('study.catalogChoose')}</h4>
      <p>{recognition.current ? t('study.catalogNoMatchHelp') : t('study.catalogChooseHelp')}</p>
      <div className="study-actions"><button type="button" disabled={busy || disabled || stale} onClick={() => {
        setSuggestion({ catalog: TU_DARMSTADT_CATALOG, matched: 0, reason: t('study.catalogManualReason') })
        setRows(catalogImportRows(TU_DARMSTADT_CATALOG, source, focusModules)); setMode('pending'); setProgramConfirmed(false); setPoConfirmed(false); setError('')
      }}>{t('study.catalogCheckTu')}</button>
      <button type="button" className="study-secondary" disabled={busy || disabled || stale || mode === 'general'} onClick={useGeneralOcr}>{t('study.catalogUseOcr')}</button></div>
    </section>}
    <details><summary>{t('study.ocrReview')}</summary>
      <label className="study-field"><span>{t('study.ocrTextLabel')}</span><textarea rows={8} value={rawText} disabled={busy} onChange={e => setRawText(e.target.value)} /></label>
      <button type="button" className="study-secondary" disabled={busy || !rawText.trim()} onClick={() => {
        if (rows.length && !window.confirm(t('study.ocrReplacePreview'))) return
        const lines = rawText.split('\n').filter(text => text.trim()).map((text, i) => ({ text, confidence: 100, bbox: { x0: 0, x1: 0, y0: i * 20, y1: i * 20 + 15 } }))
        try { setError(''); applyRecognition({ text: rawText, lines }) } catch (cause) { setError(String(cause)) }
      }}>{t('study.ocrRebuild')}</button>
      <p>{t('study.ocrNoPositions')}</p>
    </details>
    {(mode === 'general' || suggestion) && <form onSubmit={submit}>
      <fieldset disabled={busy || disabled || stale || mode === 'pending'}><legend>{t('study.previewCount', { legend: mode === 'general' ? t('study.previewGeneral') : t('study.previewCatalog'), count: rows.length })}</legend>
        {mode !== 'general' && <><p>{t('study.catalogRanges')}</p>
          <p>{t('study.catalogSemesterNote')}</p>
          <button type="button" className="study-secondary" onClick={() => setRows(current => current.map(row => {
            const matches = importDuplicates(row, source)
            return matches.length === 1 ? { ...row, action: 'match', targetId: matches[0].id, attachOriginal: true } : row
          }))}>{t('study.catalogMatchExisting')}</button>
          <p>{t('study.catalogMatchHelp')}</p></>}
        <ImportRows rows={rows} document={source} focusModules={focusModules} catalogMode={mode !== 'general'} onUpdate={update} onRemove={key => setRows(current => current.filter(row => row.key !== key))} />
        <div className="study-actions">{mode === 'general' && <button type="button" className="study-secondary" disabled={rows.length >= 500} onClick={() => setRows(current => [...current, blankImportRow(crypto.randomUUID())])}>{t('study.addRow')}</button>}
          <button type="submit" disabled={!rows.length}>{t('study.confirmImport')}</button></div>
        <p>{t('study.importSaveHelp')}</p>
      </fieldset>
    </form>}
    <button type="button" className="study-secondary" onClick={close}>{t('study.importCancel')}</button>
  </section>
}

export function ImportRows({ rows, document, focusModules, onUpdate, onRemove, catalogMode = false }: {
  rows: readonly ImportRow[]; document: OrganizerDocument; focusModules: readonly StudyModule[]
  onUpdate: (key: string, patch: Partial<ImportRow>) => void; onRemove: (key: string) => void
  catalogMode?: boolean
}) {
  const { t, formatNumber } = useI18n()
  return <ol className="study-import-rows">{rows.map((row, i) => {
    const duplicates = importDuplicates(row, document)
    const withinPreview = rows.some(other => other.key !== row.key && other.action === 'add' && row.name.trim() && moduleNameKey(other.name) === moduleNameKey(row.name))
    const creditsLabel = row.credits && Number.isFinite(Number(row.credits.replace(',', '.'))) ? formatNumber(Number(row.credits.replace(',', '.')), { maximumFractionDigits: 1 }) : row.credits
    return <li className="study-import-row" key={row.key}>
      <div className="study-import-summary"><strong>{row.name || t('study.unclearBlock')}</strong><span>{row.credits ? t('study.creditsValue', { value: creditsLabel }) : t('study.creditsUnclear')}</span><span>{row.semester ? t('study.semesterN', { n: row.semester }) : t('study.semesterUnknown')}</span><span>{duplicates.length ? t('study.alreadyPresent') : row.focusModuleId ? t('study.focusSuggested') : row.action === 'skip' ? t('study.unclearSkipped') : t('study.newEntry')}</span></div>
      <label className="study-field"><span>{t('study.actionFor', { n: i + 1 })}</span><select value={row.action} onChange={e => onUpdate(row.key, { action: e.target.value as ImportRow['action'], ...(e.target.value === 'match' && duplicates.length === 1 ? { targetId: duplicates[0].id } : {}), attachOriginal: false })}><option value="add">{t('study.actionAdd')}</option><option value="skip">{t('study.actionSkip')}</option><option value="match">{t('study.actionMatch')}</option></select></label>
      <details open={row.evidence === t('study.evidenceManual') || (row.action === 'match' && !row.targetId) || undefined}><summary>{catalogMode ? t('study.catalogMatchSummary') : t('study.reviewBlock')}</summary><p className="study-ocr-evidence">{t('study.recognized', { evidence: row.evidence })}</p>
      {row.warnings.length > 0 && <ul>{row.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>}
      {!!duplicates.length && <p className="study-warning">{t('study.possibleDuplicate', { names: duplicates.map(m => m.name).join(', ') })}</p>}
      {withinPreview && <p className="study-warning">{t('study.duplicateInPreview')}</p>}
      {row.action === 'match' && <label className="study-field"><span>{t('study.chooseExisting')}</span><select required value={row.targetId} onChange={e => onUpdate(row.key, { targetId: e.target.value })}><option value="">{t('study.chooseExplicit')}</option>{document.modules.map(m => <option key={m.id} value={m.id}>{t('study.moduleCredits', { name: m.name, credits: formatNumber(m.credits, { maximumFractionDigits: 1 }) })}</option>)}</select></label>}
      <div className="study-grid">
        <label className="study-field"><span>{t('study.moduleName')}</span><input readOnly={catalogMode} maxLength={160} value={row.name} onChange={e => onUpdate(row.key, { name: e.target.value })} /></label>
        <label className="study-field"><span>{t('study.credits')}</span><input readOnly={catalogMode} type="text" inputMode="decimal" placeholder={t('study.checkPlease')} value={row.credits} onChange={e => onUpdate(row.key, { credits: e.target.value })} /></label>
        <label className="study-field"><span>{t('study.originalSemesterImport')}</span><input readOnly={catalogMode} type="text" inputMode="numeric" placeholder={t('study.unknownOptional')} value={row.semester} onChange={e => onUpdate(row.key, { semester: e.target.value })} /></label>
        <label className="study-field"><span>{t('study.category')}</span><select disabled={catalogMode} value={row.category} onChange={e => onUpdate(row.key, { category: e.target.value as ImportRow['category'] })}><option value="">{t('study.categoryUnknown')}</option>{(Object.keys(CATEGORIES) as Array<keyof typeof CATEGORIES>).map(key => <option key={key} value={key}>{categoryLabel(key)}</option>)}</select></label>
      </div>
      {row.action === 'add' && <label className="study-field"><span>{t('study.matchFocusOptional')}</span><select value={row.focusModuleId} onChange={e => onUpdate(row.key, { focusModuleId: e.target.value })}><option value="">{t('study.noFocusMatch')}</option>{focusModules.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
      {row.action === 'match' && catalogMode && <label className="study-check"><input type="checkbox" checked={row.attachOriginal ?? false} onChange={e => onUpdate(row.key, { attachOriginal: e.target.checked })} />{t('study.attachOriginal')}</label>}
      <button type="button" className="study-secondary" onClick={() => onRemove(row.key)}>{t('study.removeRow', { n: i + 1 })}</button>
      </details>
    </li>
  })}</ol>
}
