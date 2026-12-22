import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { session, allocation } from './fixtures'
import { sessionChanges } from './sessionChanges'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import SessionHistoryDetails from './SessionHistoryDetails'
import { resetLanguageForTests } from '../../i18n/language'

beforeEach(() => resetLanguageForTests('de'))
afterEach(() => resetLanguageForTests('en'))

describe('Lesbare Revisionsunterschiede mit unveränderten Originalen', () => {
  it('zeigt die Erstfassung kurz an', () => {
    expect(sessionChanges(undefined, session())).toEqual(['Erste Rückmeldung · Teilweise geschafft · 40 Minuten'])
  })
  it('zeigt Minuten, Ergebnis, Notiz und Verständnis als konkrete Änderungen', () => {
    const old = session(), revised = structuredClone(old), before = JSON.stringify(old)
    revised.outcome = 'completed'; revised.allocations[0].minutes = 25
    revised.feedback = { note: 'Wiederholen', understanding: 3, moduleProgressPercent: null }
    expect(sessionChanges(old, revised)).toEqual(['Ergebnis: Teilweise geschafft → Abgeschlossen', 'Lernzeit: 40 → 25 Minuten', 'Notiz geändert', 'Verständnisbewertung geändert'])
    expect(JSON.stringify(old)).toBe(before)
  })
  it('meldet bei einer reinen Notiz keine erfundene Verständnisänderung', () => {
    const old = session(), revised = structuredClone(old)
    revised.feedback = { note: 'Notiz', understanding: null, moduleProgressPercent: null }
    expect(sessionChanges(old, revised)).toEqual(['Notiz geändert'])
  })
  it('unterscheidet Metadaten einer Revision von inhaltlichen Änderungen und zeigt geänderte Lernanteile', () => {
    const old = session(), revised = structuredClone(old)
    revised.revision++; revised.updatedAt = '2026-11-11T12:01:00.000Z'
    expect(sessionChanges(old, revised)).toEqual(['Keine inhaltliche Änderung'])
    revised.allocations = [allocation(1, { taskId: 'new-task' })]
    expect(sessionChanges(old, revised)).toEqual(['Lernanteile oder Zeitangaben geändert'])
  })
  it('bewahrt vollständige Originaldaten und Auditinformationen hinter einer gezielten Auswahl', () => {
    const first = session(), second = structuredClone(first)
    second.revision = 2; second.allocations[0].minutes = 15
    const history = [{ documentRevision: 1, session: first }, { documentRevision: 2, session: second }], before = JSON.stringify(history)
    const html = renderToStaticMarkup(createElement(SessionHistoryDetails, { session: second, history, modules: [], onClose() {} }))
    expect(html).toContain('Lernzeit: 40 → 15 Minuten')
    expect(html).toContain('Vollständige Originaldaten dieser Fassung')
    expect(html).toContain('&quot;documentRevision&quot;: 1')
    expect(html).toContain(first.commandId)
    expect(JSON.stringify(history)).toBe(before)
  })
})
