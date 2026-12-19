import type { StudyModule } from '../../modules/module.types'
import { localDate } from '../learning-blocks/calendar'
import type { CommitmentCategory, IsoWeekday, PlanningSettings } from './types'
import type { DraftChange } from './WeeklyProfileForm'
import { FieldError, SelectField, TextField, inputId, useField } from './PlanningFields'
import { weekdayNames } from './editor'
import AvailabilityExceptionsEditor from './AvailabilityExceptionsEditor'
import { useEffect, useState } from 'react'

export const commitmentLabels: Record<CommitmentCategory, string> = {
  lecture: 'Vorlesung', 'lecture-exercise': 'Hörsaalübung', 'group-exercise': 'Gruppenübung', work: 'Arbeit', hobby: 'Hobby', other: 'Sonstiges',
}

function WeekdayPicker({ path, value, onChange }: { path: string; value: IsoWeekday[]; onChange: (value: IsoWeekday[]) => void }) {
  const a11y = useField(path)
  return <div {...a11y} role="group" aria-label="Wochentage"><div className="planning-weekdays">
    {weekdayNames.map((name, i) => <label key={name} className="planning-check"><input type="checkbox" checked={value.includes((i + 1) as IsoWeekday)}
      onChange={event => onChange(event.target.checked ? [...value, (i + 1) as IsoWeekday] : value.filter(day => day !== i + 1))} />{name}</label>)}
  </div><FieldError path={path} /></div>
}

export default function CommitmentEditor({ draft, change, modules }: { draft: PlanningSettings; change: DraftChange; modules: readonly StudyModule[] }) {
  const [newId, setNewId] = useState('')
  useEffect(() => { if (newId) document.getElementById(`commitment-${newId}`)?.querySelector('summary')?.focus() }, [newId])
  return <>
    <h2>Feste Termine und Abwesenheiten</h2><p>Öffne einen Termin zum Bearbeiten. Alle Änderungen werden erst mit „Verpflichtungen speichern“ übernommen.</p>
    <FieldError path="commitments" />
    {!draft.commitments.length && <p>Noch keine festen Verpflichtungen eingetragen.</p>}
    {draft.commitments.map((commitment, i) => {
      const path = `commitments.${i}`
      const orphan = commitment.moduleId && !modules.some(module => module.id === commitment.moduleId)
      const exceptions = draft.commitmentExceptions.filter(exception => exception.commitmentId === commitment.id)
      return <details className="planning-card" id={`commitment-${commitment.id}`} key={commitment.id} open={newId === commitment.id || undefined}>
        <summary>{commitment.title || 'Neuer Termin'} · {commitment.startTime}–{commitment.endTime} · {commitment.schedule.kind === 'once' ? commitment.schedule.date.split('-').reverse().join('.') : commitment.schedule.weekdays.map(day => weekdayNames[day - 1].slice(0, 2)).join(', ')}</summary>
        <div className="planning-grid">
          <TextField path={`${path}.title`} label="Bezeichnung" value={commitment.title} onChange={value => change(settings => { settings.commitments[i].title = value })} />
          <SelectField path={`${path}.category`} label="Art des Termins" value={commitment.category} onChange={value => change(settings => {
            const current = settings.commitments[i]
            if (current.title === commitmentLabels[current.category]) current.title = commitmentLabels[value as CommitmentCategory]
            current.category = value as CommitmentCategory
          })}>{Object.entries(commitmentLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</SelectField>
          <SelectField path={`${path}.moduleId`} label="Zugehöriges Modul (optional)" value={commitment.moduleId ?? ''}
            onChange={value => change(settings => { settings.commitments[i].moduleId = value || null })}>
            <option value="">Kein Modul</option>{orphan && <option value={commitment.moduleId!}>Gelöschtes Modul (Zuordnung bleibt erhalten)</option>}
            {modules.map(module => <option key={module.id} value={module.id}>{module.name}</option>)}
          </SelectField>
          <SelectField path={`${path}.schedule.kind`} label="Wiederholung" value={commitment.schedule.kind} onChange={value => {
            if (value === 'once' && exceptions.length && !window.confirm('Beim Wechsel zum Einzeltermin werden die zugehörigen Serienausnahmen aus der Bearbeitung entfernt. Fortfahren?')) return
            change(settings => {
              settings.commitments[i].schedule = value === 'once' ? { kind: 'once', date: localDate() } : { kind: 'weekly', weekdays: [1], validFrom: null, validUntil: null }
              if (value === 'once') settings.commitmentExceptions = settings.commitmentExceptions.filter(exception => exception.commitmentId !== commitment.id)
            })
          }}><option value="weekly">Wöchentlich</option><option value="once">Einmalig</option></SelectField>
        </div>
        {commitment.schedule.kind === 'once'
          ? <TextField path={`${path}.schedule.date`} label="Datum" type="date" value={commitment.schedule.date}
            onChange={value => change(settings => { const schedule = settings.commitments[i].schedule; if (schedule.kind === 'once') schedule.date = value })} />
          : <WeekdayPicker path={`${path}.schedule.weekdays`} value={commitment.schedule.weekdays}
            onChange={value => change(settings => { const schedule = settings.commitments[i].schedule; if (schedule.kind === 'weekly') schedule.weekdays = value })} />}
        <div className="planning-grid">
          <TextField path={`${path}.startTime`} label="Startzeit" type="time" value={commitment.startTime} onChange={value => change(settings => { settings.commitments[i].startTime = value })} />
          <TextField path={`${path}.endTime`} label="Endzeit" type="time" value={commitment.endTime} onChange={value => change(settings => { settings.commitments[i].endTime = value })} />
        </div>
        {commitment.schedule.kind === 'weekly' && <details className="planning-advanced"><summary>Gültigkeitszeitraum (optional)</summary>
          <div className="planning-grid">
            <TextField path={`${path}.schedule.validFrom`} label="Gültig ab" type="date" value={commitment.schedule.validFrom ?? ''}
              onChange={value => change(settings => { const schedule = settings.commitments[i].schedule; if (schedule.kind === 'weekly') schedule.validFrom = value || null })} />
            <TextField path={`${path}.schedule.validUntil`} label="Gültig bis einschließlich" type="date" value={commitment.schedule.validUntil ?? ''}
              onChange={value => change(settings => { const schedule = settings.commitments[i].schedule; if (schedule.kind === 'weekly') schedule.validUntil = value || null })} />
          </div>
        </details>}
        <button type="button" className="planning-secondary" onClick={() => change(settings => {
          settings.commitments.splice(i, 1)
          settings.commitmentExceptions = settings.commitmentExceptions.filter(exception => exception.commitmentId !== commitment.id)
        })}>Termin und zugehörige Ausnahmen entfernen</button>
      </details>
    })}
    <button type="button" onClick={() => {
      const id = crypto.randomUUID(); setNewId(id)
      change(settings => { settings.commitments.push({ id, title: 'Vorlesung', category: 'lecture', moduleId: null,
        startTime: '09:00', endTime: '10:00', schedule: { kind: 'weekly', weekdays: [1], validFrom: null, validUntil: null } }) })
    }}>Festen Termin ergänzen</button>

    <details className="planning-card"><summary>Ausgefallene oder verschobene Serientermine ({draft.commitmentExceptions.length})</summary>
      <FieldError path="commitmentExceptions" />
      <p>Wähle das ursprüngliche Datum des Termins. Die Änderung betrifft nur dieses Vorkommen.</p>
      {draft.commitmentExceptions.map((exception, i) => {
        const path = `commitmentExceptions.${i}`
        return <fieldset key={exception.id}><legend>Serienausnahme {i + 1}</legend>
          <SelectField path={`${path}.commitmentId`} label="Wöchentlicher Termin" value={exception.commitmentId}
            onChange={value => change(settings => { settings.commitmentExceptions[i].commitmentId = value })}>
            <option value="">Bitte auswählen</option>{draft.commitments.filter(entry => entry.schedule.kind === 'weekly').map(entry => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
          </SelectField>
          <TextField path={`${path}.occurrenceDate`} label="Ursprüngliches Termindatum" type="date" value={exception.occurrenceDate}
            onChange={value => change(settings => { settings.commitmentExceptions[i].occurrenceDate = value })} />
          <SelectField path={`${path}.kind`} label="Änderung" value={exception.kind} onChange={value => change(settings => {
            const current = settings.commitmentExceptions[i]
            const base = { id: current.id, commitmentId: current.commitmentId, occurrenceDate: current.occurrenceDate }
            settings.commitmentExceptions[i] = value === 'cancel' ? { ...base, kind: 'cancel' }
              : { ...base, kind: 'replace', date: current.occurrenceDate, startTime: '09:00', endTime: '10:00' }
          })}><option value="cancel">Fällt aus</option><option value="replace">Andere Zeit / verschoben</option></SelectField>
          {exception.kind === 'replace' && <div className="planning-grid">
            {(['date', 'startTime', 'endTime'] as const).map(key => <TextField key={key} path={`${path}.${key}`} label={{ date: 'Neues Datum', startTime: 'Neuer Beginn', endTime: 'Neues Ende' }[key]}
              type={key === 'date' ? 'date' : 'time'} value={exception[key]} onChange={value => change(settings => { const current = settings.commitmentExceptions[i]; if (current.kind === 'replace') current[key] = value })} />)}
          </div>}
          <button type="button" className="planning-secondary" onClick={() => change(settings => { settings.commitmentExceptions.splice(i, 1) })}>Ausnahme entfernen</button>
        </fieldset>
      })}
      <button type="button" className="planning-secondary" disabled={!draft.commitments.some(entry => entry.schedule.kind === 'weekly')}
        onClick={() => change(settings => {
          const series = settings.commitments.find(entry => entry.schedule.kind === 'weekly')!
          settings.commitmentExceptions.push({ id: crypto.randomUUID(), commitmentId: series.id, occurrenceDate: '', kind: 'cancel' })
        })}>Serienausnahme ergänzen</button>
      {!draft.commitments.some(entry => entry.schedule.kind === 'weekly') && <p>Lege zuerst einen wöchentlichen Termin an.</p>}
    </details>
    <AvailabilityExceptionsEditor draft={draft} change={change} />
    <span id={inputId('moduleId')}><FieldError path="moduleId" /></span>
  </>
}
