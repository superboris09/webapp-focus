import { createContext, useContext, type ReactNode } from 'react'
import type { TimeWindow } from './types'
import { inputNumber, hoursToMinutes, optionalHours, optionalNumber, preferenceOf, preferredWindowsFor, type Preference } from './editor'

export const PlanningErrors = createContext<Record<string, string>>({})
export function inputId(path: string) { return `planning-${path}` }
export function FieldError({ path, descendants = false }: { path: string; descendants?: boolean }) {
  const fields = useContext(PlanningErrors)
  const messages = Object.entries(fields).filter(([key]) => key === path || (descendants && key.startsWith(`${path}.`)))
  return messages.length ? <span id={`${inputId(path)}-error`} className="module-field-error">{[...new Set(messages.map(([, value]) => value))].join(' ')}</span> : null
}

export function Field({ path, label, children, hint }: { path: string; label: string; children: ReactNode; hint?: string }) {
  return <div className="planning-field"><label htmlFor={inputId(path)}>{label}</label>{children}
    {hint && <small id={`${inputId(path)}-hint`}>{hint}</small>}<FieldError path={path} /></div>
}
export function useField(path: string, hint = false) {
  const fields = useContext(PlanningErrors)
  return { id: inputId(path), 'aria-invalid': fields[path] ? true as const : undefined,
    'aria-describedby': [fields[path] ? `${inputId(path)}-error` : '', hint ? `${inputId(path)}-hint` : ''].filter(Boolean).join(' ') || undefined }
}

export function TextField({ path, label, value, onChange, type = 'text', hint, list }: {
  path: string; label: string; value: string; onChange: (value: string) => void; type?: 'text' | 'date' | 'time'; hint?: string; list?: string
}) {
  const a11y = useField(path, !!hint)
  return <Field path={path} label={label} hint={hint}><input {...a11y} type={type} value={value} list={list}
    onChange={event => onChange(event.target.value)} /></Field>
}

export function NumberField({ path, label, value, onChange, hours = false, optional = false, hint }: {
  path: string; label: string; value: number | null; onChange: (value: number | null) => void; hours?: boolean; optional?: boolean; hint?: string
}) {
  const a11y = useField(path, !!hint)
  const shown = value === null || !Number.isFinite(value) ? '' : hours ? Number((value / 60).toFixed(8)) : value
  return <Field path={path} label={label} hint={hint}><input {...a11y} type="number" min="0" step={hours ? '0.25' : 'any'}
    placeholder={optional ? 'Unbekannt / keine Angabe' : undefined} value={shown}
    onChange={event => {
      const raw = event.target.value
      onChange(hours ? optional ? optionalHours(raw) : hoursToMinutes(raw) : optional ? optionalNumber(raw) : inputNumber(raw))
    }} /></Field>
}

export function SelectField({ path, label, value, onChange, children }: {
  path: string; label: string; value: string; onChange: (value: string) => void; children: ReactNode
}) {
  const a11y = useField(path)
  return <Field path={path} label={label}><select {...a11y} value={value} onChange={event => onChange(event.target.value)}>{children}</select></Field>
}

export function WindowEditor({ path, value, onChange, label = 'Erlaubte Lernzeitfenster', showGroupError = true }: {
  path: string; value: TimeWindow[]; onChange: (windows: TimeWindow[]) => void; label?: string; showGroupError?: boolean
}) {
  return <div className="planning-windows"><p>{label}</p>{showGroupError && <FieldError path={path} />}
    {value.map((window, i) => <div className="planning-window" key={i}>
      <TextField path={`${path}.${i}.startTime`} label={`Beginn ${i + 1}`} type="time" value={window.startTime}
        onChange={startTime => onChange(value.map((entry, index) => index === i ? { ...entry, startTime } : entry))} />
      <TextField path={`${path}.${i}.endTime`} label={`Ende ${i + 1}`} type="time" value={window.endTime}
        onChange={endTime => onChange(value.map((entry, index) => index === i ? { ...entry, endTime } : entry))} />
      <button type="button" className="planning-secondary" aria-label={`Zeitfenster ${i + 1} entfernen`} onClick={() => onChange(value.filter((_, index) => index !== i))}>Entfernen</button>
    </div>)}
    <button type="button" className="planning-secondary" onClick={() => onChange([...value, { startTime: '14:00', endTime: '17:00' }])}>Zeitfenster ergänzen</button>
  </div>
}

export function PreferenceField({ path, allowed, preferred, onChange }: {
  path: string; allowed: TimeWindow[]; preferred: TimeWindow[]; onChange: (windows: TimeWindow[]) => void
}) {
  const choice = preferenceOf(allowed, preferred)
  return <><SelectField path={path} label="Bevorzugte Lernzeit (weiche Präferenz)" value={choice}
    onChange={value => { if (value !== 'custom') onChange(preferredWindowsFor(allowed, value as Exclude<Preference, 'custom'>)) }}>
    <option value="flexible">Flexibel – keine Präferenz</option><option value="morning">Vormittag (06–12 Uhr)</option>
    <option value="afternoon">Nachmittag (12–18 Uhr)</option><option value="evening">Abend (ab 18 Uhr)</option>
    {choice === 'custom' && <option value="custom">Individuell gespeicherte Zeiten</option>}
  </SelectField>
    {choice === 'custom' && <WindowEditor path={path} label="Individuelle bevorzugte Zeiten" value={preferred} onChange={onChange} showGroupError={false} />}
    <small>{preferred.length ? `Bevorzugt: ${preferred.map(w => `${w.startTime}–${w.endTime}`).join(', ')} Uhr.` : 'Keine bevorzugte Zeit innerhalb deiner erlaubten Fenster.'} Erlaubte Zeiten bleiben unverändert.</small>
  </>
}
