import { useEffect, useState } from 'react'
import TimerPrompt from '../check-in/TimerPrompt'
import { suggestedClock } from '../check-in/model'
import { useI18n } from '../i18n'
import SiteFooter from '../shell/SiteFooter'
import SiteHeader from '../shell/SiteHeader'
import { useTransitionUi } from '../transition/TransitionLayer'
import AnalogClock from './AnalogClock'
import { useFocusTimer } from './FocusTimerProvider'
import {
  PRESETS,
  describeRemaining,
  firstDurationError,
  formatClock,
  resolveDuration,
} from './duration'
import { canChooseSessionMode, loadFocusHistory, localHistory, subscribeVisitHistory, type FocusHistoryView, type HistoryRange } from './focusHistory'
import type { SaveState } from './timerRun'
import SessionTimelapse from './SessionTimelapse'
import StudyLinkPicker from '../study-link/StudyLinkPicker'
import './timer.css'
import '../check-in/checkIn.css'

const SAVE_COPY: Record<SaveState, string> = {
  idle: 'timer.saveIdle',
  saving: 'timer.saveSaving',
  'running-saved': 'timer.saveRunningSaved',
  'running-local': 'timer.saveRunningLocal',
  'stopped-saved': 'timer.saveStoppedSaved',
  'stopped-local': 'timer.saveStoppedLocal',
  'finished-saved': 'timer.saveFinishedSaved',
  'finished-local': 'timer.saveFinishedLocal',
}

function unsaved(save: SaveState) {
  return save === 'running-local' || save === 'stopped-local' || save === 'finished-local'
}

export default function TimerPage() {
  const { t } = useI18n()
  const timer = useFocusTimer()
  const { openSettings } = useTransitionUi()
  const [suggestedMinutes] = useState(() => {
    const suggested = suggestedClock(new URLSearchParams(window.location.search).get('minutes'))
    return suggested ? suggested.total / 60 : null
  })
  const [analog, setAnalog] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [range, setRange] = useState<HistoryRange>('week')
  const [historyVersion, setHistoryVersion] = useState(0)
  const [history, setHistory] = useState<FocusHistoryView>(() => localHistory('week'))

  const draft = resolveDuration(timer.hours, timer.minutes, timer.seconds)
  const message = firstDurationError(draft)
  const running = timer.phase === 'running'
  const canChoose = canChooseSessionMode(timer.phase)
  const modeName = timer.mode === 'work' ? t('timer.work') : t('timer.pause')

  useEffect(() => {
    timer.applyVisitMinutes(new URLSearchParams(window.location.search).get('minutes'))
  }, [timer.applyVisitMinutes])

  useEffect(() => subscribeVisitHistory(() => setHistoryVersion((value) => value + 1)), [])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    setHistory((current) => {
      const local = localHistory(range)
      const sameRange = current.range === range
      return {
        range,
        source: sameRange ? current.source : 'visit',
        pending: true,
        sessions: local.sessions.length > 0 ? local.sessions : sameRange ? current.sessions : [],
      }
    })
    void loadFocusHistory(range, controller.signal)
      .then((view) => {
        if (active) setHistory(view)
      })
      .catch(() => {
        /* An aborted load is replaced by the next one. */
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [range, historyVersion])

  const ratio = timer.duration > 0 ? Math.min(1, Math.max(0, timer.remaining / timer.duration)) : 0
  const spoken = `${modeName}. ${describeRemaining(timer.remaining)}`
  const showAnalog = analog

  return (
    <>
      <SiteHeader />
      <main className="timer-page" data-mode={timer.mode}>
        <div className="timer-toolbar">
          <div
            className="timer-mode"
            role="group"
            aria-label={t('timer.workOrBreak')}
            aria-describedby={canChoose ? undefined : 'timer-mode-lock'}
          >
            <button
              type="button"
              aria-pressed={timer.mode === 'work'}
              disabled={!canChoose}
              onClick={() => timer.chooseMode('work')}
            >
              {t('timer.work')}
            </button>
            <button
              type="button"
              aria-pressed={timer.mode === 'pause'}
              aria-label={t('timer.pauseAria')}
              disabled={!canChoose}
              onClick={() => timer.chooseMode('pause')}
            >
              {t('timer.pause')}
            </button>
          </div>
          <div className="transition-toolbar">
            <button
              type="button"
              className="theme-switch timer-switch"
              role="switch"
              aria-checked={showAnalog}
              aria-label={t('timer.analogClock')}
              onClick={() => setAnalog((value) => !value)}
            >
              <span className="theme-switch-track" aria-hidden="true">
                <span className="theme-switch-thumb" />
              </span>
              {showAnalog ? t('timer.analog') : t('timer.digital')}
            </button>
            <button type="button" className="button" onClick={openSettings}>
              {t('timer.headsUp')}
            </button>
          </div>
        </div>
        {canChoose ? null : (
          <p id="timer-mode-lock" className="sr-only">
            {t('timer.modeLock')}
          </p>
        )}

        <div className="timer-stage">
          <div className="timer-readout">
            <p className="timer-mode-name">{modeName}</p>
            {showAnalog ? (
              <>
                <AnalogClock remaining={timer.remaining} duration={timer.duration} mode={timer.mode} />
                <p className="sr-only" role="timer">
                  {spoken}
                </p>
              </>
            ) : (
              <p className="digital-clock" role="timer" aria-label={spoken}>
                {formatClock(timer.remaining)}
              </p>
            )}
            {showAnalog ? null : (
              <div className="digital-progress" aria-hidden="true">
                <span style={{ width: `${ratio * 100}%` }} />
              </div>
            )}
          </div>

          <div className="timer-dock">
            <p className="timer-of">{t('timer.setFor', { clock: formatClock(timer.duration) })}</p>
            {running ? <p className="timer-hint">{t('timer.stopToChange')}</p> : null}
            <fieldset className="timer-fieldset" disabled={running}>
              <legend className="sr-only">{t('timer.sessionLength')}</legend>
              <div className="timer-presets" role="group" aria-label={t('timer.durationPresets')}>
                {PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="timer-chip"
                    aria-pressed={draft.seconds === 0 && draft.total === preset * 60}
                    onClick={() => timer.choosePreset(preset)}
                  >
                    {t('timer.presetMin', { count: preset })}
                  </button>
                ))}
              </div>
              <div className="timer-entry">
                <label>
                  <span>{t('timer.hoursShort')}</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={99}
                    step={1}
                    value={timer.hours}
                    aria-invalid={draft.errors.hours ? true : undefined}
                    aria-describedby={draft.errors.hours ? 'timer-length-error' : undefined}
                    onChange={(event) => timer.setHours(event.target.value)}
                    onWheel={(event) => event.currentTarget.blur()}
                  />
                </label>
                <label>
                  <span>{t('timer.minutesShort')}</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={59}
                    step={1}
                    value={timer.minutes}
                    aria-invalid={draft.errors.minutes ? true : undefined}
                    aria-describedby={draft.errors.minutes ? 'timer-length-error' : undefined}
                    onChange={(event) => timer.setMinutes(event.target.value)}
                    onWheel={(event) => event.currentTarget.blur()}
                  />
                </label>
                <label>
                  <span>{t('timer.seconds')}</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={59}
                    step={1}
                    value={timer.seconds}
                    aria-invalid={draft.errors.seconds ? true : undefined}
                    aria-describedby={draft.errors.seconds || draft.errors.form ? 'timer-length-error' : undefined}
                    onChange={(event) => timer.setSeconds(event.target.value)}
                    onWheel={(event) => event.currentTarget.blur()}
                  />
                </label>
              </div>
              {message ? (
                <p className="timer-error" id="timer-length-error" role="alert">
                  {message}
                </p>
              ) : null}
            </fieldset>
            <TimerPrompt timerBusy={timer.phase !== 'idle'} suggestedMinutes={suggestedMinutes} />
            <StudyLinkPicker
              id="timer-study-link"
              value={timer.studyLink}
              onChange={timer.setStudyLink}
              disabled={running}
              legend={t('timer.linkSession')}
            />
            <div className="timer-actions">
              <button
                type="button"
                className={running ? 'button' : 'button button-solid'}
                disabled={running || draft.total == null}
                onClick={timer.start}
              >
                {t('timer.start')}
              </button>
              <button type="button" className={running ? 'button button-solid' : 'button'} disabled={!running} onClick={timer.stop}>
                {t('timer.stop')}
              </button>
            </div>
            <p className="timer-status" role="status" data-tone={unsaved(timer.save) ? 'warn' : undefined}>
              {t(SAVE_COPY[timer.save])}
            </p>
          </div>
        </div>
        <SessionTimelapse view={history} range={range} onRange={setRange} />
      </main>
      <SiteFooter />
    </>
  )
}
