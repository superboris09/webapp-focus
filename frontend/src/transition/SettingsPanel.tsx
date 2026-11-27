import { useEffect, useRef } from 'react'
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
        <h2 id="transition-settings-title">Heads-up</h2>
        <button type="button" className="transition-close" aria-label="Close heads-up settings" onClick={onClose}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <p className="transition-panel-copy">A quiet note before a focus session or a break ends. It can show on any page.</p>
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
        Warnings
      </button>
      <fieldset className="transition-leads">
        <legend>How early</legend>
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
                {lead} min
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
        Soft sound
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
        Background notification
      </button>
      <p className="transition-panel-note">Asked only when you turn this on. Nothing is requested when a page opens.</p>
      {onImport ? (
        <div className="transition-panel-note">
          <p>There are heads-up settings saved only on this device.</p>
          <button type="button" className="button button-solid" onClick={onImport}>
            Bring them into my account
          </button>
        </div>
      ) : null}
      <p className="transition-storage">{label}</p>
      {notice ? <p className="transition-notice">{notice}</p> : null}
    </div>
  )
}
