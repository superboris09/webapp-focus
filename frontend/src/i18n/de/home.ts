import type { WidenMessages } from '../types'
import type { home as EnHome } from '../en/home'

export const home: WidenMessages<typeof EnHome> = {
  kicker: 'Studienwoche',
  title: 'Ein schweres Fach am Tag. Drei Stunden bleiben frei.',
  lede: 'Markiere die Fächer, die du lernen musst. Eine Woche wird um die Fächer gelegt, die dir schwerfallen. Sie wird erst geplant, wenn du sie annimmst.',
  openingLead: 'Der Timer ist ohne Konto nutzbar.',
  guest: 'Ohne Konto fortfahren',
  continueAsGuest: 'Als Gast fortfahren',
  createAccount: 'ein Konto erstellen',
  logIn: 'anmelden',
  openingNoteAfterGuest: ', ',
  openingNoteOr: ' oder ',
  openingNoteEnd: '.',
  stepsTitle: 'Was du mit einer Woche machst',
  step1Title: 'Du bewertest die Schwierigkeit.',
  step1Body:
    'Schwer, mittel und leicht bestimmst du. Ein Fach ist schwer, wenn es dir schwerfällt, nicht weil ein Katalog das sagt.',
  step2Title: 'Du nimmst die Woche an, bevor sie geplant wird.',
  step2Body: 'Ein Entwurf lässt sich umschreiben. Die laufende Woche ändert sich erst, wenn du sie annimmst.',
  step3Title: 'Eine Überschreitung verschiebt den Rest der Woche.',
  step3Body:
    'Abgeschlossenes Lernen bleibt stehen. Was noch nicht begonnen hat, kann umgelegt werden, und jeder Tag behält seinen Puffer und genau ein schweres Fach.',
  guideKicker: 'Der Schreibtisch',
  guideTitle: 'Was du hier tun kannst',
  guideLead:
    'Focus ist ein ruhiger Schreibtisch zum Lernen. Du stellst einen Timer, legst ablenkende Gedanken beiseite, notierst deine Energie und blickst auf die Woche zurück. Der Timer funktioniert ohne Konto. Notizen bleiben erhalten, wenn du dich anmeldest.',
  guideSoon: 'Noch nicht in der App',
  openFeature: '{label} öffnen',
  soonSummary: 'Noch nicht gebaut. Wenn du es im Menü wählst, steht dort, dass es bald kommt.',
  pomodoroSummary:
    'Ein Timer für eine Arbeitsphase oder eine kurze Pause. Wähle 15, 30, 45 oder 60 Minuten oder gib eine eigene Länge ein. Drücke Start, und die Uhr zählt herunter. Du kannst eine runde Uhr oder schlichte Zahlen nutzen.',
  pomodoroAlt:
    'Der Focus-Timer für 25 Minuten Arbeit, mit runder Uhr, Längensteuerung und Startknopf. Die Zeiten sind eine Demo, keine echte Lerneinheit.',
  performanceSummary:
    'Diagramme deiner Lernstunden, Aufgaben, Prüfungen und Check-ins. Ein neues Konto startet bei null. Die Zahlen kommen aus Pomodoro, dem Stundenplan, den Notizen und dem Check-in.',
  performanceAlt:
    'Die Leistungsseite mit Lerndiagrammen. Ein neues Konto zeigt Nullen, bis echte Lerndaten da sind.',
  notesSummary:
    'Ein Regal für die Dateien, mit denen du lernst, etwa Text, Bilder, PDFs, Word- und PowerPoint-Dateien. Melde dich an, um sie hochzuladen, nach Thema zu gruppieren und zum Lesen zu öffnen. Gäste können die Seite ansehen. Dateien bleiben beim Konto.',
  notesAlt:
    'Eine Demo-Notiz namens chemistry-review.txt, geöffnet auf der Notizenseite, mit einer kurzen erfundenen Zeile zur Photosynthese.',
  brainDumpSummary:
    'Ein Kasten für Gedanken, die beim Arbeiten auftauchen. Tippe einen ein und speichere ihn. Später kannst du ihn zur Aufgabe machen, als Notiz behalten oder wegwerfen. Ohne Konto bleiben sie in diesem Browser.',
  brainDumpAlt: 'Der Brain-Dump-Eingang mit drei erfundenen Lerngedanken. Einer wurde zur Aufgabe gemacht.',
  checkInSummary:
    'Ein paar Sekunden, bevor du startest. Wähle niedrige, okaye oder große Energie. Stimmung und Notiz sind optional. Focus schlägt eine Sitzungslänge vor, die zu deiner Energie passt, und eine Aufgabe aus dem Brain-Dump, wenn eine passt.',
  checkInAlt:
    'Ein Check-in mit Energie auf groß und dem Vorschlag, 25 Minuten zu starten. Die Notiz ist erfundener Demo-Text.',
  reflectionSummary:
    'Ein kurzer Blick auf die Woche. Du kannst sagen, was gut lief, was schwer war und eine kleine Sache fürs nächste Mal. Die Seite sammelt außerdem Fokuszeit, Brain-Dump und Check-ins aus dieser Woche.',
  reflectionAlt:
    'Ein Wochenrückblick mit kurzen Demo-Antworten: was gut lief, was schwer war und was du als Nächstes versuchen willst.',
  timetableSummary:
    'Plane deine Woche, prüfe Lernblöcke und Fortschritt und starte verknüpfte Karteikartenstapel. Dein Kalender ändert sich erst, wenn du einen Plan bestätigst.',
  studySummary:
    'Behalte Module, Credit Points und den Semesterplan an einem Ort. Der Fortschritt bleibt in diesem Browser und ist nicht mit einem Konto verknüpft.',
  flashcardsSummary:
    'Öffne Stapel, wiederhole Karten und behalte den Lernstand aus dem mobilen Backup. Karteikarten bleiben in diesem Browser.',
  termsKicker: 'Nutzungsbedingungen',
  termsTitle: 'Vorläufige Bedingungen für ein persönliches Lernkonto.',
  termsP1:
    'Jede studierende Person hat ein eigenes Konto. Das Produkt zeigt ihr die eigenen Fächer, Wochen und Sitzungen. Der rechtliche Name und die Adresse des Betreibers stehen auf dieser Seite noch nicht.',
  termsP2:
    'Eine Woche wird geplant, wenn die Person sie annimmt. Bereits abgeschlossenes Lernen bleibt erhalten, wenn ein späterer Tag umgelegt wird.',
  termsContact: 'Kontakt',
  termsP3After: ' ist der Ort, an dem die veröffentlichte Adresse ergänzt wird.',
  contactKicker: 'Kontakt',
  contactTitle: 'Die öffentliche Adresse ist noch nicht angegeben.',
  contactLead:
    'Wenn der Betreiber eine E-Mail- oder Postadresse ergänzt, erscheint sie hier. Es gibt kein Formular, das so tut, als würde es eine Nachricht senden.',
  offices: 'Büros',
  officesEmpty: 'Es wurde noch keine öffentliche Büroadresse ergänzt.',
  weekKicker: 'Bild einer angenommenen Woche',
  weekTitle: 'Algebra ist das einzige schwere Fach.',
  weekLead: 'Die anderen Tage bleiben leichter. Das offene Band ist der Dreistundenpuffer.',
  weekScroll: ' Scrolle wieder nach oben, und die Woche kehrt an den Anfang zurück.',
  sampleWeek: 'Beispielwoche',
  hoursOpen: '3 Stunden bleiben frei',
  bufferEveryDay: 'Puffer an jedem Tag',
  dayMon: 'Mo',
  dayTue: 'Di',
  dayWed: 'Mi',
  dayThu: 'Do',
  dayFri: 'Fr',
  daySat: 'Sa',
  daySun: 'So',
  subjectAlgebra: 'Algebra',
  subjectBiology: 'Biologie',
  subjectHistory: 'Geschichte',
  subjectChemistry: 'Chemie',
  subjectEssay: 'Aufsatz',
  subjectReview: 'Wiederholung',
  subjectOpen: 'Frei',
  levelHard: 'Schwer',
  levelMedium: 'Mittel',
  levelEasy: 'Leicht',
  levelBuffer: 'Puffer',
  minutes90: '90 Min.',
  minutes60: '60 Min.',
  minutes45: '45 Min.',
  minutes30: '30 Min.',
  rest: 'Ruhe',
}
