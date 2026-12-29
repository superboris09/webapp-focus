import type { RefObject } from 'react'
import { Link } from 'react-router-dom'

import { mapUserFacingMessage, useI18n } from '../i18n'
import StudyLinkPicker from '../study-link/StudyLinkPicker'
import type { StudyLinkValue } from '../study-link/options'
import {
  ENERGIES,
  MOODS,
  energyLabel,
  moodLabel,
  taskFitCopy,
  type CheckIn,
  type Energy,
  type Mood,
  type Suggestion,
} from './model'

type CheckInFormProps = {
  firstEnergyRef: RefObject<HTMLInputElement | null>
  energy: Energy | null
  mood: Mood | null
  note: string
  studyLink: StudyLinkValue
  suggestion: Suggestion | null
  tasksNote: string
  saving: boolean
  error: string
  held: CheckIn | null
  status: string
  promptOn: boolean
  promptProblem: string
  onEnergy: (energy: Energy) => void
  onMood: (mood: Mood) => void
  onNote: (note: string) => void
  onStudyLink: (link: StudyLinkValue) => void
  onSkip: () => void
  onStart: () => void
  onRetrySave: () => void
  onTogglePrompt: () => void
}

export default function CheckInForm({
  firstEnergyRef,
  energy,
  mood,
  note,
  studyLink,
  suggestion,
  tasksNote,
  saving,
  error,
  held,
  status,
  promptOn,
  promptProblem,
  onEnergy,
  onMood,
  onNote,
  onStudyLink,
  onSkip,
  onStart,
  onRetrySave,
  onTogglePrompt,
}: CheckInFormProps) {
  const { t } = useI18n()

  return (
    <>
      <div className="check-in-actions">
        <button type="button" className="button" onClick={onSkip}>
          {t('checkIn.skip')}
        </button>
      </div>

      <form
        className="check-in-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (suggestion) onStart()
        }}
      >
        <fieldset className="check-in-choices" aria-describedby="check-in-energy-hint">
          <legend>{t('checkIn.energyLegend')}</legend>
          {ENERGIES.map((option, index) => (
            <label key={option.id} className="check-in-choice">
              <input
                ref={index === 0 ? firstEnergyRef : undefined}
                type="radio"
                name="energy"
                value={option.id}
                checked={energy === option.id}
                onChange={() => onEnergy(option.id)}
              />
              <span>{energyLabel(option.id)}</span>
            </label>
          ))}
        </fieldset>
        <p className="check-in-hint" id="check-in-energy-hint">
          {t('checkIn.energyHint')}
        </p>

        <fieldset className="check-in-choices is-mood">
          <legend>{t('checkIn.moodLegend')}</legend>
          {MOODS.map((option) => (
            <label key={option.id} className="check-in-choice">
              <input
                type="radio"
                name="mood"
                value={option.id}
                checked={mood === option.id}
                onChange={() => onMood(option.id)}
              />
              <span>{moodLabel(option.id)}</span>
            </label>
          ))}
        </fieldset>
        {mood ? (
          <button type="button" className="button" onClick={() => onMood(mood)}>
            {t('checkIn.clearMood')}
          </button>
        ) : null}

        <label htmlFor="check-in-note">{t('checkIn.noteLabel')}</label>
        <input
          id="check-in-note"
          className="check-in-note-field"
          type="text"
          maxLength={280}
          value={note}
          placeholder={t('checkIn.notePlaceholder')}
          aria-describedby="check-in-note-hint"
          onChange={(event) => onNote(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault()
          }}
        />
        <p id="check-in-note-hint" className="check-in-hint">
          {t('checkIn.noteHint')}
        </p>

        <StudyLinkPicker
          id="check-in-study-link"
          legend={t('checkIn.linkCheckIn')}
          value={studyLink}
          onChange={onStudyLink}
        />

        {suggestion ? (
          <section className="check-in-suggestion" aria-labelledby="check-in-suggestion-heading">
            <p className="check-in-kicker">{suggestion.sizeLabel}</p>
            <h2 id="check-in-suggestion-heading">{t('checkIn.minutes', { count: suggestion.minutes })}</h2>
            <p role="status">{suggestion.summary}</p>
            <p className="check-in-fit">{taskFitCopy(suggestion)}</p>
            {tasksNote ? <p className="check-in-hint">{tasksNote}</p> : null}
            {suggestion.tasks.length > 0 ? (
              <ul className="check-in-tasks">
                {suggestion.tasks.map((task) => (
                  <li key={task.id}>
                    <p>{task.text}</p>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="check-in-actions">
              <button type="button" className="button button-solid" disabled={saving} onClick={onStart}>
                {saving ? t('checkIn.saving') : t('checkIn.startMinutes', { count: suggestion.minutes })}
              </button>
              <Link className="button" to="/brain-dump">
                {t('checkIn.brainDumpTasks')}
              </Link>
            </div>
          </section>
        ) : null}
      </form>

      {error ? (
        <div className="check-in-held" role="alert">
          <p>{mapUserFacingMessage(error)}</p>
          {held ? (
            <p>
              {t('checkIn.stillOnPage', { energy: energyLabel(held.energy) })}
              {held.note ? `: ${held.note}` : ''}.
            </p>
          ) : null}
          {held ? (
            <button type="button" className="button" onClick={onRetrySave}>
              {t('checkIn.tryAgain')}
            </button>
          ) : null}
        </div>
      ) : null}
      {status ? (
        <p className="check-in-note" role="status">
          {mapUserFacingMessage(status)}
        </p>
      ) : null}

      <div className="check-in-setting">
        <button
          type="button"
          className="theme-switch"
          role="switch"
          aria-checked={promptOn}
          onClick={onTogglePrompt}
        >
          <span className="theme-switch-track" aria-hidden="true">
            <span className="theme-switch-thumb" />
          </span>
          {t('checkIn.reminderOnTimer')}
        </button>
        {promptProblem ? (
          <p className="check-in-alert" role="alert">
            {promptProblem}
          </p>
        ) : (
          <p className="check-in-hint">{t('checkIn.reminderHint')}</p>
        )}
      </div>

      <p className="check-in-actions">
        <Link className="button" to="/check-in/insights">
          {t('checkIn.seePattern')}
        </Link>
      </p>
    </>
  )
}
