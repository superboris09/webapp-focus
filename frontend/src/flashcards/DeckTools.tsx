import { cloneElement, isValidElement, useId, useState, type FormEvent, type ReactNode, type ReactElement } from 'react'
import type { LearningDeck } from './learning'
import type { StoredImport, FlashcardsRepository } from './repository'
import type { BackupCard } from './mobile/model'
import { activeCards, activeDeck, activeSettings, duplicateReport, learningPlan } from './catalog'
import type { CatalogCommand } from './management'
import { cardIdentityData } from './management'
import { formatGermanDate } from './mobile/port/planning/dates'
import { WEEKDAYS, formatPercent } from './mobile/port/planning/plan'
import { validateDeckPlanForm, type DeckPlanForm } from './mobile/port/planning/form'
import { readDelimitedTable, defaultColumnMapping, type DelimitedTable } from './mobile/port/import/delimited'
import { analyzeImport } from './mobile/port/import/analyze'
import { rememberCard } from './mobile/port/import/duplicates'
import { withoutDeckDuplicates, type AnkiPackagePreview } from './mobile/port/anki/package'
import { imageFingerprint } from './mobile/port/import/duplicates'
import CardContent from './CardContent'
import { fsrsStateLabel, hasLearningProgress } from './mobile/port/import/duplicate-report'
import { previewCardText } from './mobile/port/import/preview'
import { useI18n } from '../i18n'
import { t } from '../i18n/translate'

export function Field({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  return <div className="cards-file"><label htmlFor={id}>{label}</label>{isValidElement(children) ? cloneElement(children as ReactElement<{id?:string}>, {id}) : children}</div>
}
const errorText = (cause: unknown) => cause instanceof Error ? cause.message : t('flashcards.editor.saveFailed')
type CommandInput<T> = T extends unknown ? Omit<T, 'expectedRevision' | 'actionId'> : never
type Props = { state: LearningDeck; archive: StoredImport; repository: FlashcardsRepository; onChanged: () => void }

export function CardEditor({ state, archive, repository, onChanged, card, onClose }: Props & { card?: BackupCard; onClose: () => void }) {
  const { t } = useI18n()
  const [front, setFront] = useState(card?.front ?? ''), [back, setBack] = useState(card?.back ?? '')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function save(event: FormEvent) {
    event.preventDefault(); if (busy) return; setBusy(true); setError('')
    try { await repository.catalogCommand(state.importId, state.deckId, { kind: 'save-card', expectedRevision: state.revision, actionId: crypto.randomUUID(), cardId: card?.id, front, back }); onChanged(); onClose() }
    catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  return <form className="cards-form" onSubmit={event => { void save(event) }}><h3>{card ? t('flashcards.editor.edit') : t('flashcards.editor.add')}</h3>
    <Field label={t('flashcards.editor.front')}><textarea required maxLength={10000} rows={5} value={front} onChange={event => setFront(event.target.value)} /></Field>
    <Field label={t('flashcards.editor.back')}><textarea required maxLength={10000} rows={5} value={back} onChange={event => setBack(event.target.value)} /></Field>
    <details><summary>{t('flashcards.editor.preview')}</summary><CardContent html={front} backup={archive.backup} cardId={card?.id ?? -1} side="front" /><CardContent html={back} backup={archive.backup} cardId={card?.id ?? -1} side="back" /></details>
    <p className="cards-muted">{t('flashcards.editor.keepImages')}</p>
    {error && <p role="alert" className="cards-error">{error}</p>}<button disabled={busy} type="submit">{t('flashcards.editor.save')}</button><button disabled={busy} type="button" onClick={onClose}>{t('flashcards.editor.cancel')}</button>
  </form>
}

export function ProgressPanel({ state, now }: { state: LearningDeck; now: number }) {
  const { t } = useI18n()
  const plan = learningPlan(state, now)
  return <details className="cards-progress"><summary>{t('flashcards.progress.summary')}</summary>
    <p>{t('flashcards.progress.introduced', { introduced: plan.introduced, total: plan.total, mastered: plan.masteredCount, percent: formatPercent(plan.knowledgeRatio) })}</p>
    <progress max={1} value={plan.knowledgeRatio ?? 0} aria-label={t('flashcards.progress.knowledgeAria')} />
    <progress max={1} value={plan.introductionRatio ?? 0} aria-label={t('flashcards.progress.introductionAria')} />
    <p>{t('flashcards.plan.knowledgeCaption')}</p><p>{plan.scheduleLabel}</p><p>{plan.recommendationDetail}</p><p>{plan.overrideDetail}</p>
    <p>{plan.requiredMinutes === null ? '' : t('flashcards.progress.dailyEffort', { minutes: plan.requiredMinutes })}</p>
    {plan.notices.map(notice => <p key={notice.code} className="cards-warning">{notice.message}</p>)}
    <details><summary>{t('flashcards.progress.howCalculated')}</summary><p>{t('flashcards.plan.planCaption')}</p><p>{t('flashcards.plan.priorityCaption')}</p></details>
  </details>
}

function SettingsEditor({ state, submit, busy }: { state: LearningDeck; submit: (command: CommandInput<CatalogCommand>) => void; busy: boolean }) {
  const { t } = useI18n()
  const s = activeSettings(state), today = new Date(), midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  const [form, setForm] = useState<DeckPlanForm>(() => ({ newCardsPerDay: String(s.newCardsPerDay), extraNewToday: String(s.extraDayStart === midnight ? s.extraNewToday : 0),
    uniEnabled: s.uniEnabled, examName: s.examName, examDate: s.examAt === null ? '' : formatGermanDate(s.examAt), creditPoints: s.creditPoints,
    examAttempt: s.examAttempt, personalDifficulty: s.personalDifficulty, introduceBy: s.introduceBy === null ? '' : formatGermanDate(s.introduceBy),
    weekdays: s.studyWeekdays, minutes: s.minutesPerStudyDay === null ? '' : String(s.minutesPerStudyDay), goalOverride: s.dailyGoalOverride === null ? '' : String(s.dailyGoalOverride) }))
  const set = <K extends keyof DeckPlanForm>(key: K, value: DeckPlanForm[K]) => setForm(old => ({ ...old, [key]: value }))
  const validation = validateDeckPlanForm(state.deckId, form, new Date())
  const preview = validation.ok ? learningPlan({ ...state, settings: validation.settings }, Date.now()) : null
  const difficultyLabel = { leicht: t('flashcards.settings.easy'), mittel: t('flashcards.settings.medium'), schwer: t('flashcards.settings.hard') }
  return <form className="cards-form" onSubmit={event => { event.preventDefault(); submit({ kind: 'settings', form }) }}><h3>{t('flashcards.settings.title')}</h3>
    <div className="cards-form-grid"><Field label={t('flashcards.settings.newCardsPerDay')}><input required inputMode="numeric" value={form.newCardsPerDay} onChange={e => set('newCardsPerDay', e.target.value)} /></Field>
      <Field label={t('flashcards.settings.extraNewToday')}><input inputMode="numeric" value={form.extraNewToday} onChange={e => set('extraNewToday', e.target.value)} /></Field></div>
    <label className="cards-confirm"><input type="checkbox" checked={form.uniEnabled} onChange={e => set('uniEnabled', e.target.checked)} />{t('flashcards.settings.enableExam')}</label>
    <details open={form.uniEnabled}><summary>{t('flashcards.settings.examBudget')}</summary><div className="cards-form-grid">
      <Field label={t('flashcards.settings.examName')}><input maxLength={120} value={form.examName} onChange={e => set('examName', e.target.value)} /></Field>
      <Field label={t('flashcards.settings.examDate')}><input value={form.examDate} onChange={e => set('examDate', e.target.value)} /></Field>
      <Field label={t('flashcards.settings.introduceBy')}><input value={form.introduceBy} onChange={e => set('introduceBy', e.target.value)} /></Field>
      <Field label={t('flashcards.settings.creditPoints')}><select value={form.creditPoints ?? ''} onChange={e => set('creditPoints', e.target.value ? Number(e.target.value) : null)}><option value="">{t('flashcards.settings.none')}</option>{[2,3,4,5,6,7,8].map(n => <option key={n}>{n}</option>)}</select></Field>
      <Field label={t('flashcards.settings.examAttempt')}><select value={form.examAttempt ?? ''} onChange={e => set('examAttempt', e.target.value ? Number(e.target.value) as 1|2|3 : null)}><option value="">{t('flashcards.settings.none')}</option>{[1,2,3].map(n => <option key={n}>{n}</option>)}</select></Field>
      <Field label={t('flashcards.settings.personalDifficulty')}><select value={form.personalDifficulty ?? ''} onChange={e => set('personalDifficulty', e.target.value ? e.target.value as 'leicht'|'mittel'|'schwer' : null)}><option value="">{t('flashcards.settings.none')}</option>{(['leicht','mittel','schwer'] as const).map(n => <option key={n} value={n}>{difficultyLabel[n]}</option>)}</select></Field>
      <Field label={t('flashcards.settings.minutes')}><input inputMode="numeric" value={form.minutes} onChange={e => set('minutes', e.target.value)} /></Field>
      <Field label={t('flashcards.settings.goalOverride')}><input inputMode="numeric" value={form.goalOverride} onChange={e => set('goalOverride', e.target.value)} /></Field>
    </div><fieldset><legend>{t('flashcards.settings.studyDays')}</legend>{WEEKDAYS.map(day => <label key={day.day}><input type="checkbox" checked={form.weekdays.includes(day.day)} onChange={e => set('weekdays', e.target.checked ? [...form.weekdays, day.day] : form.weekdays.filter(d => d !== day.day))} />{t(`flashcards.plan.weekdayShort${day.day}`)} </label>)}</fieldset></details>
    {validation.ok ? <p>{preview?.recommendationDetail} {preview?.overrideDetail}</p> : <p role="status">{validation.message}</p>}
    <button disabled={busy || !validation.ok} type="submit">{t('flashcards.settings.save')}</button>
  </form>
}

function CardImport({ state, archive, submit, busy }: Props & { submit: (command: CommandInput<CatalogCommand>) => void; busy: boolean }) {
  const { t } = useI18n()
  const [table, setTable] = useState<DelimitedTable | null>(null), [anki, setAnki] = useState<AnkiPackagePreview | null>(null)
  const [front, setFront] = useState(0), [back, setBack] = useState(1), [error, setError] = useState(''), [loading, setLoading] = useState(false)
  const [confirmed, setConfirmed] = useState(false), [media, setMedia] = useState<import('./mobile/model').BackupMedia[]>([])
  const keys = new Set<string>(); for (const card of activeCards(state)) rememberCard(cardIdentityData(card, archive.backup), keys)
  const preview = table ? analyzeImport(table, front, back, keys) : null
  const apkg = anki ? withoutDeckDuplicates(anki.cards, keys, anki.media) : null
  async function select(file?: File) {
    setError(''); setTable(null); setAnki(null); setConfirmed(false); if (!file) return
    setLoading(true)
    try {
      if (file.size > 40 * 1024 * 1024) throw new Error(t('flashcards.cardImport.fileTooLarge'))
      if (!/\.(csv|tsv|apkg)$/i.test(file.name)) throw new Error(t('flashcards.cardImport.chooseFile'))
      if (/\.apkg$/i.test(file.name)) {
        const { inspectAnkiFile, ankiMedia } = await import('./importFiles')
        const result = await inspectAnkiFile(new Uint8Array(await file.arrayBuffer())); setAnki(result); setMedia(ankiMedia(result))
      } else {
        const result = readDelimitedTable(await file.text(), file.name)
        if (!result.table) throw new Error(result.error ?? t('flashcards.cardImport.unreadable'))
        const mapping = defaultColumnMapping(result.table.columns)
        setTable(result.table); setFront(mapping.front); setBack(mapping.back)
      }
    } catch (cause) { setError(errorText(cause)) } finally { setLoading(false) }
  }
  const count = preview?.valid ?? apkg?.cards.length ?? 0
  return <div className="cards-form"><h3>{t('flashcards.cardImport.title')}</h3><Field label={t('flashcards.cardImport.fileLabel')}><input type="file" accept=".csv,.tsv,.apkg" disabled={busy || loading} onChange={e => { void select(e.target.files?.[0]); e.target.value = '' }} /></Field>
    {loading && <p role="status">{t('flashcards.cardImport.reading')}</p>}{error && <p role="alert">{error}</p>}
    {table && <div className="cards-form-grid"><Field label={t('flashcards.cardImport.frontColumn')}><select value={front} onChange={e => { setFront(Number(e.target.value)); setConfirmed(false) }}>{table.columns.map((name,i) => <option value={i} key={i}>{name}</option>)}</select></Field>
      <Field label={t('flashcards.cardImport.backColumn')}><select value={back} onChange={e => { setBack(Number(e.target.value)); setConfirmed(false) }}>{table.columns.map((name,i) => <option value={i} key={i}>{name}</option>)}</select></Field></div>}
    {(preview || anki) && <><p>{t('flashcards.cardImport.summary', { name: activeDeck(state).name, count, duplicates: preview ? preview.duplicatesInDeck + preview.duplicatesInFile : (apkg?.duplicatesInDeck ?? 0) + (anki?.duplicatesInFile ?? 0), invalid: preview?.invalid ?? anki?.invalid ?? 0 })}</p>
      {anki && <><p>{t('flashcards.cardImport.ankiSummary', { images: anki.imageFiles, imageCards: anki.imageCards, topics: anki.topics.length })}</p><details><summary>{t('flashcards.cardImport.viewTopics')}</summary>{anki.topics.map(topic => <p key={topic.name}>{t('flashcards.cardImport.topicCards', { name: topic.name, cards: topic.cards })}</p>)}</details></>}
      <details><summary>{t('flashcards.cardImport.examples')}</summary><pre>{JSON.stringify({ examples: preview?.examples ?? anki?.examples, issues: preview?.issues ?? anki?.issues }, null, 2)}</pre></details>
      <label className="cards-confirm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />{t('flashcards.cardImport.confirm', { count })}</label>
      <button type="button" disabled={!confirmed || !count || busy || front === back && !!table} onClick={() => submit({ kind: 'import-cards', cards: preview?.cardsToInsert ?? (apkg?.cards ?? []).map(card => ({ ...card, images: card.images.map(image => ({ ...image, fingerprint: imageFingerprint(anki!.media.get(image.name)?.bytes) })) })), media: anki ? media : [] })}>{t('flashcards.cardImport.importNow')}</button></>}
  </div>
}

export default function DeckTools(props: Props) {
  const { t, formatDateTime } = useI18n()
  const { state, archive, repository, onChanged } = props
  const [tab, setTab] = useState<string | null>(null), [name, setName] = useState(activeDeck(state).name)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  async function submit(command: CommandInput<CatalogCommand>) {
    if (busy) return; setBusy(true); setError('')
    try { const result = await repository.catalogCommand(state.importId, state.deckId, { ...command, expectedRevision: state.revision, actionId: crypto.randomUUID() } as CatalogCommand)
      setNotice(command.kind === 'import-cards' ? t('flashcards.tools.imported', { count: result.inserted }) : t('flashcards.tools.saved')); setTab(null); onChanged()
    } catch (cause) { setError(errorText(cause)) } finally { setBusy(false) }
  }
  const report = tab === 'duplicates' ? duplicateReport(state, archive.backup) : null
  return <div className="cards-tools"><nav aria-label={t('flashcards.tools.manage')}>{[['settings', t('flashcards.tools.settings')],['new', t('flashcards.tools.addCard')],['import', t('flashcards.tools.importCards')],['duplicates', t('flashcards.tools.checkDuplicates')],['rename', t('flashcards.tools.rename')]].map(([key,label]) => <button key={key} type="button" disabled={busy} aria-pressed={tab === key} onClick={() => setTab(tab === key ? null : key)}>{label}</button>)}</nav>
    {error && <p role="alert" className="cards-error">{error}</p>}<p role="status">{notice}</p>
    {tab === 'settings' && <SettingsEditor state={state} submit={c => { void submit(c) }} busy={busy} />}
    {tab === 'new' && <CardEditor {...props} onClose={() => setTab(null)} />}
    {tab === 'import' && <CardImport {...props} submit={c => { void submit(c) }} busy={busy} />}
    {tab === 'rename' && <form onSubmit={e => { e.preventDefault(); void submit({ kind: 'rename', name }) }}><Field label={t('flashcards.tools.newDeckName')}><input required maxLength={500} value={name} onChange={e => setName(e.target.value)} /></Field><button disabled={busy}>{t('flashcards.tools.renameDeck')}</button></form>}
    {report && <div><h3>{t('flashcards.tools.duplicateReport')}</h3><p>{t('flashcards.tools.duplicateCounts', { groups: report.groups, extra: report.extraCards })}</p>
      {(['exact','sameFront','content'] as const).map(kind => <details key={kind}><summary>{kind === 'exact' ? t('flashcards.tools.exact') : kind === 'sameFront' ? t('flashcards.tools.sameFront') : t('flashcards.tools.sameContent')} ({report[kind].length})</summary>
        {report[kind].map((group,i) => <div key={i}>{group.cards.map(card => <p key={card.id}>{t('flashcards.tools.duplicateCard', { id: card.id, front: previewCardText(card.front), reviews: card.reviewCount, state: fsrsStateLabel(card.state), progress: hasLearningProgress(card) ? t('flashcards.tools.hasProgress') : t('flashcards.tools.noProgress'), due: card.dueAt === null ? t('flashcards.tools.noDue') : formatDateTime(card.dueAt) })}</p>)}</div>)}</details>)}</div>}
    <details><summary>{t('flashcards.tools.removeRestore')}</summary><p>{t('flashcards.tools.removeNote')}</p>
      <button type="button" disabled={busy} onClick={() => { if (window.confirm(t('flashcards.tools.confirmRemoveDeck', { name: activeDeck(state).name }))) void submit({ kind: 'delete-deck' }) }}>{t('flashcards.tools.removeDeck')}</button>
      {(state.deletedCardIds ?? []).map(id => <button key={id} type="button" disabled={busy} onClick={() => { void submit({ kind: 'restore-card', cardId: id }) }}>{t('flashcards.tools.restoreCard', { id })}</button>)}
    </details>
  </div>
}
