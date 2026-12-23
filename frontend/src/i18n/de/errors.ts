import type { WidenMessages } from '../types'
import type { errors as EnErrors } from '../en/errors'

export const errors: WidenMessages<typeof EnErrors> = {
  signIn: 'Bitte melde dich an, um fortzufahren.',
  rateLimitedLater: 'Zu viele Versuche. Bitte versuche es später erneut.',
  rateLimited: {
    one: 'Zu viele Versuche. Bitte versuche es in {count} Minute erneut.',
    other: 'Zu viele Versuche. Bitte versuche es in {count} Minuten erneut.',
  },
  loginRejected: 'Benutzername oder Passwort passen zu keinem Konto.',
  signupRejected: 'Das Konto konnte nicht erstellt werden.',
  checkFields: 'Bitte prüfe die markierten Felder.',
  notFound: 'Nicht gefunden.',
  notesUnavailable: 'Notizen sind gerade nicht verfügbar.',
  requestRejected: 'Diese Anfrage wurde nicht angenommen.',
  nothingUploaded: 'Es wurde nichts hochgeladen.',
  topicName: 'Bitte einen Themennamen eingeben.',
  topicNameLength: 'Der Themenname darf höchstens 80 Zeichen haben.',
  noteName: 'Bitte einen Notiznamen eingeben.',
  noteNameLength: 'Der Notizname darf höchstens 255 Zeichen haben.',
  chooseWeek: 'Bitte eine Woche wählen.',
  timezone: 'Diese Zeitzone wird nicht erkannt.',
  weekCurrent: 'Die Woche muss die aktuelle Woche sein.',
  unreachable: 'Der Server war nicht erreichbar.',
}
