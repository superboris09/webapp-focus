import { useEffect, useRef, useState } from 'react'
import type { LearningDeck } from './learning'
import type { FlashcardsRepository } from './repository'
import type { MobileBackup } from './preview'
import { activeCards, activeDeck, studyHistory } from './catalog'
import { historyEntryTitle } from './mobile/port/study/history'
import { EXAM_COUNTS, EXAM_MINUTES, examGradeLabel, selectExamQuestions, summarizeExam, formatExamClock, type ExamCount, type ExamGrade } from './mobile/port/exam/session'
import CardContent from './CardContent'
import { canUseVocabularyMode, gradeAnswer, vocabGradeLabel } from './mobile/port/vocab/answer'
import { useI18n } from '../i18n'

type Props = { state: LearningDeck; backup: MobileBackup; repository: FlashcardsRepository; onExit: () => void }
export function Practice({ state, backup, ids, onExit }: Omit<Props, 'repository'> & { ids: number[] }) {
  const { t } = useI18n()
  const cards = ids.flatMap(id => activeCards(state).filter(card => card.id === id))
  const [index, setIndex] = useState(0), [revealed, setRevealed] = useState(false), [answer, setAnswer] = useState('')
  const card = cards[index]
  const vocab = card && canUseVocabularyMode(activeDeck(state).category, { ...card, images: backup.cardMedia.filter(link => link.cardId === card.id) })
  const check = card && vocab && revealed ? gradeAnswer(answer, card.back) : null
  return <section aria-label={t('flashcards.practice.region')}><h1>{t('flashcards.practice.title')}</h1><p>{t('flashcards.practice.note')}</p>
    {card ? <><p>{t('flashcards.practice.cardOf', { index: index + 1, total: cards.length })}</p><CardContent html={card.front} backup={backup} cardId={card.id} side="front" />
      {!revealed ? <><label className="cards-file">{t('flashcards.practice.yourAnswer')} {vocab ? '' : t('flashcards.practice.optional')}<textarea value={answer} maxLength={10000} onChange={e => setAnswer(e.target.value)} /></label><button type="button" disabled={!!vocab && !answer.trim()} onClick={() => setRevealed(true)}>{t('flashcards.practice.showAnswer')}</button></>
        : <><CardContent html={card.back} backup={backup} cardId={card.id} side="back" />{check?.status === 'graded' && <p role="status">{vocabGradeLabel(check.grade)}</p>}
          <button type="button" onClick={() => { setIndex(index + 1); setRevealed(false); setAnswer('') }}>{t('flashcards.practice.continue')}</button></>}</>
      : <h2>{t('flashcards.practice.done')}</h2>}<button type="button" onClick={onExit}>{t('flashcards.practice.leave')}</button>
  </section>
}
export function HistoryPanel(props: Props) {
  const { t } = useI18n()
  const [ids, setIds] = useState<number[] | null>(null)
  const history = studyHistory(props.state)
  if (ids) return <Practice {...props} ids={ids} onExit={() => setIds(null)} />
  return <section><h1>{t('flashcards.history.title')}</h1><p>{t('flashcards.history.note')}</p>{!history.length && <p>{t('flashcards.history.empty')}</p>}
    {history.map(entry => <button key={entry.dayStart} type="button" onClick={() => setIds(entry.cardIds)}>{t('flashcards.history.dayCards', { title: historyEntryTitle(entry), count: entry.cardIds.length })}</button>)}
    <button type="button" onClick={props.onExit}>{t('flashcards.history.backToDecks')}</button></section>
}

type ExamDraft = { phase: 'question' | 'review'; ids: number[]; index: number; responses: { text: string; grade: ExamGrade | null }[]; endsAt: number | null }
export function ExamPanel({ state, backup, repository, onExit }: Props) {
  const { t } = useI18n()
  const [count, setCount] = useState<ExamCount>(10), [minutes, setMinutes] = useState<number | null>(null)
  const [draft, setDraft] = useState<ExamDraft | null>(null), [loaded, setLoaded] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)
  const queue = useRef<Promise<unknown>>(Promise.resolve()), latest = useRef(draft), version = useRef(0); latest.current = draft
  const cards = activeCards(state), card = cards.find(card => card.id === draft?.ids[draft.index])
  useEffect(() => { let active = true
    void repository.readWorkspaceRecord<ExamDraft | null>(state.importId, state.deckId, 'exam').then(saved => { if (active) { version.current = saved.version; setDraft(saved.value ?? null); setLoaded(true) } }).catch(cause => setError(String(cause)))
    return () => { active = false }
  }, [repository, state.importId, state.deckId])
  function save(next: ExamDraft | null) {
    latest.current = next; setDraft(next); setBusy(true); setError('')
    const operation = queue.current.catch(() => undefined).then(async () => { version.current = await repository.saveWorkspace(state.importId, state.deckId, 'exam', next, version.current) })
    queue.current = operation
    void operation.catch(cause => setError(t('flashcards.exam.draftFailed', { detail: String(cause) }))).finally(() => { if (queue.current === operation) setBusy(false) })
  }
  useEffect(() => { if (draft?.phase !== 'question' || draft.endsAt === null) return
    const tick = () => setNow(Date.now()); const timer = setInterval(tick, 1000); window.addEventListener('focus', tick)
    return () => { clearInterval(timer); window.removeEventListener('focus', tick) }
  }, [draft?.phase, draft?.endsAt])
  useEffect(() => { const current = latest.current; if (current?.phase === 'question' && current.endsAt !== null && now >= current.endsAt) save({ ...current, phase: 'review', endsAt: null }) }, [now])
  const summary = summarizeExam(draft?.phase === 'review' ? draft.responses : [])
  return <section aria-label={t('flashcards.exam.region')}><h1>{t('flashcards.exam.title')}</h1><p>{t('flashcards.exam.note')}</p>
    {error && <div role="alert" className="cards-error"><p>{error}</p><button type="button" disabled={busy} onClick={() => { void repository.readWorkspaceRecord<ExamDraft|null>(state.importId,state.deckId,'exam').then(saved => { version.current=saved.version; setDraft(saved.value??null); setError('') }) }}>{t('flashcards.exam.loadDraft')}</button></div>}
    {!draft && loaded && <><label className="cards-file">{t('flashcards.exam.questionCount')}<select value={count} onChange={e => setCount(e.target.value === 'all' ? 'all' : Number(e.target.value) as ExamCount)}>{EXAM_COUNTS.map(n => <option key={n}>{n}</option>)}<option value="all">{t('flashcards.exam.all')}</option></select></label>
      <label className="cards-file">{t('flashcards.exam.timeLimit')}<select value={minutes ?? ''} onChange={e => setMinutes(e.target.value ? Number(e.target.value) : null)}><option value="">{t('flashcards.exam.none')}</option>{EXAM_MINUTES.map(n => <option key={n} value={n}>{t('flashcards.exam.minutes', { count: n })}</option>)}</select></label>
      <button disabled={!cards.length || busy} type="button" onClick={() => { const questions = selectExamQuestions(cards, count); setNow(Date.now()); save({ phase: 'question', ids: questions.map(card => card.id), index: 0, responses: questions.map(() => ({ text: '', grade: null })), endsAt: minutes === null ? null : Date.now() + minutes * 60000 }) }}>{t('flashcards.exam.start')}</button></>}
    {draft?.phase === 'question' && card && <><p>{t('flashcards.exam.questionOf', { index: draft.index + 1, total: draft.ids.length })}{draft.endsAt !== null ? t('flashcards.exam.remaining', { clock: formatExamClock(draft.endsAt - now) }) : ''}</p>
      <CardContent html={card.front} backup={backup} cardId={card.id} side="front" /><label className="cards-file">{t('flashcards.exam.answer')}<textarea maxLength={10000} rows={8} value={draft.responses[draft.index].text} onChange={e => save({ ...draft, responses: draft.responses.map((row,i) => i === draft.index ? { ...row, text: e.target.value } : row) })} /></label>
      <button disabled={busy || draft.index === 0} type="button" onClick={() => save({ ...draft, index: draft.index - 1 })}>{t('flashcards.exam.previous')}</button><button disabled={busy || draft.index === draft.ids.length - 1} type="button" onClick={() => save({ ...draft, index: draft.index + 1 })}>{t('flashcards.exam.next')}</button>
      <button disabled={busy} type="button" onClick={() => save({ ...draft, phase: 'review', endsAt: null })}>{t('flashcards.exam.finish')}</button></>}
    {draft?.phase === 'review' && <><h2>{t('flashcards.exam.results')}</h2><p>{t('flashcards.exam.summary', { correct: summary.correct, partial: summary.partial, wrong: summary.wrong, unanswered: summary.unanswered, ungraded: summary.ungraded })}</p>
      {draft.ids.map((id,i) => { const row = cards.find(card => card.id === id); return row && <details key={id}><summary>{t('flashcards.exam.questionGrade', { index: i + 1, grade: draft.responses[i].grade ? examGradeLabel(draft.responses[i].grade!) : t('flashcards.exam.ungraded') })}</summary><CardContent html={row.front} backup={backup} cardId={id} side="front" /><p>{t('flashcards.exam.yourAnswer', { answer: draft.responses[i].text || t('flashcards.exam.unanswered') })}</p><CardContent html={row.back} backup={backup} cardId={id} side="back" />
        <label className="cards-file">{t('flashcards.exam.selfGrade')}<select disabled={!draft.responses[i].text.trim()} value={draft.responses[i].grade ?? ''} onChange={e => save({ ...draft, responses: draft.responses.map((response,index) => index === i ? { ...response, grade: e.target.value ? e.target.value as ExamGrade : null } : response) })}><option value="">{t('flashcards.exam.ungraded')}</option>{(['correct','partial','wrong'] as const).map(key => <option key={key} value={key}>{examGradeLabel(key)}</option>)}</select></label></details> })}
      <button disabled={busy} type="button" onClick={() => save(null)}>{t('flashcards.exam.newExam')}</button></>}
    <p role="status">{busy ? t('flashcards.exam.saving') : ''}</p>
    {draft?.phase === 'question' && <button disabled={busy} type="button" onClick={() => {
      if (!window.confirm(t('flashcards.exam.confirmDiscard'))) return
      setBusy(true); void repository.saveWorkspace(state.importId,state.deckId,'exam',null,version.current).then(onExit).catch(cause => setError(String(cause))).finally(() => setBusy(false))
    }}>{t('flashcards.exam.cancel')}</button>}
    <button disabled={busy} type="button" onClick={onExit}>{draft?.phase === 'question' ? t('flashcards.exam.pause') : t('flashcards.exam.backToDecks')}</button>
  </section>
}
