import { useEffect, useRef } from 'react'
import { useI18n } from '../i18n'
import { LEAD_MINUTES, sortLeads, type LeadMinute, type Settings } from './model'

export function SettingsPanel({
  settings,
  label,
  notice,
  onClose,
  onEnabled,
  onLead,
  onSound,
  onBackground,
  onImport,
}: {
  settings: Settings
  label: string
  notice: string
  onClose: () => void
  onEnabled: (enabled: boolean) => void
  onLead: (lead: LeadMinute, on: boolean) => void
  onSound: (sound: boolean) => void
  onBackground: (on: boolean) => void
  onImport?: () => void
}) {
  const { t } = useI18n()
  const frame = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previous = document.activeElement
    frame.current?.focus()
    return () => {
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [])

  return (
    <div
      ref={frame}
      className="transition-panel"
      role="dialog"
      aria-modal="false"
      aria-labelledby="transition-settings-title"
      tabIndex={-1}
    >
      <div className="transition-panel-head">
        <h2 id="transition-settings-title">{t('transition.title')}</h2>
        <button type="button" className="transition-close" aria-label={t('transition.closeSettings')} onClick={onClose}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <p className="transition-panel-copy">{t('transition.copy')}</p>
      <button
        type="button"
        className="theme-switch"
        role="switch"
        aria-checked={settings.enabled}
        onClick={() => onEnabled(!settings.enabled)}
      >
        <span className="theme-switch-track" aria-hidden="true">
          <span className="theme-switch-thumb" />
        </span>
        {t('transition.warnings')}
      </button>
      <fieldset className="transition-leads">
        <legend>{t('transition.howEarly')}</legend>
        <div className="transition-lead-row">
          {sortLeads([...LEAD_MINUTES]).map((lead) => {
            const on = settings.leadMinutes.includes(lead)
            return (
              <button
                key={lead}
                type="button"
                className="button transition-choice"
                aria-pressed={on}
                onClick={() => onLead(lead, !on)}
              >
                {t('transition.leadMin', { count: lead })}
              </button>
            )
          })}
        </div>
      </fieldset>
      <button
        type="button"
        className="theme-switch"
        role="switch"
        aria-checked={settings.sound}
        onClick={() => onSound(!settings.sound)}
      >
        <span className="theme-switch-track" aria-hidden="true">
          <span className="theme-switch-thumb" />
        </span>
        {t('transition.softSound')}
      </button>
      <button
        type="button"
        className="theme-switch"
        role="switch"
        aria-checked={settings.backgroundNotifications}
        onClick={() => onBackground(!settings.backgroundNotifications)}
      >
        <span className="theme-switch-track" aria-hidden="true">
          <span className="theme-switch-thumb" />
        </span>
        {t('transition.background')}
      </button>
      <p className="transition-panel-note">{t('transition.permissionNote')}</p>
      {onImport ? (
        <div className="transition-panel-note">
          <p>{t('transition.importLead')}</p>
          <button type="button" className="button button-solid" onClick={onImport}>
            {t('transition.importAction')}
          </button>
        </div>
      ) : null}
      <p className="transition-storage">{label}</p>
      {notice ? <p className="transition-notice">{notice}</p> : null}
    </div>
  )
}
