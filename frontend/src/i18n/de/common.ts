import type { WidenMessages } from '../types'
import type { common as EnCommon } from '../en/common'

export const common: WidenMessages<typeof EnCommon> = {
  save: 'Speichern',
  cancel: 'Abbrechen',
  close: 'Schließen',
  delete: 'Löschen',
  edit: 'Bearbeiten',
  loading: 'Wird geladen …',
  retry: 'Erneut versuchen',
  back: 'Zurück',
  next: 'Weiter',
  previous: 'Zurück',
  yes: 'Ja',
  no: 'Nein',
  optional: 'optional',
  required: 'erforderlich',
  search: 'Suchen',
  open: 'Öffnen',
  showMore: 'Mehr anzeigen',
  showAll: 'Alle anzeigen',
  comingSoon: 'demnächst',
  minutes: { one: '{count} Minute', other: '{count} Minuten' },
  hours: { one: '{count} Stunde', other: '{count} Stunden' },
  days: { one: '{count} Tag', other: '{count} Tage' },
}
