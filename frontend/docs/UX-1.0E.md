# UX 1.0E – kompakter Lernbereich

Ausgangspunkt: Branch `batu`, Commit `ed9859f`, sauberer Arbeitsbaum. A–D und Phase 2B waren bereits vorhanden. Hauptprobleme aus den Browsertests: hoher gemeinsamer Kopf, Planung vor dem Kalender und lange Rückmeldungs-/Historienlisten.

## Änderungen
- Der gemeinsame Titel bleibt für Screenreader erhalten, beansprucht aber keine sichtbare Höhe mehr. Die vier Tabs und alle Rückwege bleiben vorhanden. Speicherhinweis und Modul-Neuladen liegen unter „Info und Daten“. Fehler von Modulen, Lernaktivitäten und Planungseinstellungen bleiben außerhalb davon sichtbar.
- Kalender zuerst; die Steuerung bietet situationsabhängig Planerstellung, normale Vorschau oder adaptive Prüfung. Details stehen unter dem Kalender und öffnen bei angeforderter Vorschau bzw. Fehlern. Ungespeicherte Vorschläge und veraltete Daten sind auch an der Kalendersteuerung gekennzeichnet. Normale/adaptive Übernahme bleibt ausdrücklich erforderlich.
- Der Kalender nutzt den verbleibenden Bildschirmplatz besser. Der bestehende 24-Stunden-Inhalt, Maßstab, Wochenwechsel und Scrollpositionsspeicher bleiben erhalten. „Alle Stunden auf der Seite anzeigen“ bietet auf Desktop eine Alternative ohne inneren Scrollbereich; mobil bleibt die Tagesliste. Vollständige Terminnamen bleiben in zugänglichen Namen und Eintragsdetails erreichbar.
- Fortschritt beginnt mit Lernminuten, dokumentiertem Wochenziel und offenen Rückmeldungen der ausgewählten Woche. Ohne bekanntes Ziel erscheint „Kein Wochenziel festgelegt“; ein explizites Nullziel bleibt ein Nullziel. Teilweise bekannte Ziele werden als Teilzielsumme gekennzeichnet. Keine neue Quote oder Fortschrittsberechnung.
- Rückmeldungen dieser Woche und insgesamt sind klar getrennt. Die Übersicht über alle Wochen verwendet ausschließlich den bestehenden `weeklyReport`, einschließlich seiner Zeitzonen- und Archivregeln. Rückmeldungen anderer Wochen sind separat erreichbar. Jede Einheit wird weiterhin einzeln geprüft und gespeichert, mit dem bestehenden SessionForm und sichtbarer Bestätigung.
- Rückmeldungen, Lernhistorie, heutige Aufgaben und kommende Prüfungen zeigen zunächst bis zu fünf Einträge. „Weitere … anzeigen“ und „Alle anzeigen“ erhalten den vollständigen Zugriff. Nach dem Erweitern geht der Fokus zum ersten neuen Eintrag; Einklappen führt zum Listenzähler zurück. Während einer Bearbeitung sind Listen-Erweiterungsaktionen gesperrt.
- Historieneinträge beginnen mit Modul, Datum, Status und tatsächlichen Minuten; Details, Korrektur und alle Fassungen sind eingeklappt verfügbar. Modulwerte und kommende Prüfungen bleiben unverändert. Zusätzliche Timer-Erklärungen auf Heute sind nachrangig.

## Betroffene Dateien
Neu: `ui/CompactList.tsx`, `sessions/MissingFeedbackList.tsx`, `review/ProgressSummary.tsx`, `review/progressPresentation.ts` sowie Tests `ui/compactViews.test.ts`, `ui/dataErrors.test.ts`, `review/progressPresentation.test.ts`, `review/compactProgress.test.ts` (unter `frontend/src/timetable`).

Angepasst: `components/modules/ModuleDataStatus.tsx`; im Timetable `TimetableLayout.tsx`, `TodayPage.tsx`, `ProgressPage.tsx`, `UpcomingExams.tsx`, `learning-blocks/WeekCalendar.tsx`, `planning/TimetableWorkspace.tsx`, `planning/PlanPreviewPanel.tsx`, `review/WeeklyReview.tsx`, `review/WeeklyReviewPanel.tsx`, `sessions/SessionHistory.tsx` und die zugehörigen Styles/Tests.

Unverändert: öffentliche Seiten, Dashboard, Pomodoro, Backend, Authentifizierung, Datenbank, Planungs-Engine/Priorisierung, Session-Berechnungen, Wochenrückblick-Regeln, Repositories, V3-Formate und Migrationen. Keine neuen Pakete, kein Commit/Push/Merge.

## Einschränkungen und manuelle Abnahme
Kein interaktiver Browser verfügbar. Automatisierte Markup-/Komponenten-/Integrationsprüfungen sind kein visueller Browsererfolg. Bitte 320–390px und Desktop prüfen: kompakter Kopf mit geöffnetem Infofeld; Kalenderaktion und Vorschau/Übernahme; erhaltene Scrollposition beim Wochen-/Ansichtswechsel; lange Terminnamen; Listen erweitern und mit Tastatur einklappen; einzelne Rückmeldung speichern/korrigieren; Wochen-/Gesamtzahlen unterscheiden; F5-Datenerhalt. Große, bewusst über „Alle anzeigen“ geöffnete Listen können weiterhin lang werden. Der bekannte dynamische Three.js-Chunk bleibt unverändert.

## Abschlussprüfung
- **776 Tests bestanden:** 48 Node-Tests und 728 Vitest-Tests in 54 Dateien, einschließlich bestehender Migrations-, V3-, Speicherfehler-, Session- und Vorschau-/Übernahmeprüfungen. 16 zusätzliche Tests gegenüber 1.0D.
- Aufrufe: `npm.cmd run test:node --prefix frontend` und `npm.cmd run test:vitest --prefix frontend -- --maxWorkers 1 --testTimeout 600000`. Das erhöhte Zeitlimit ist Zeitreserve für die bestehenden rechenintensiven Prüfungen; keine fachlichen Assertions wurden entfernt.
- `npm.cmd run build --prefix frontend`: TypeScript und Produktionsbuild erfolgreich, Exitcode 0. `node frontend/scripts/check-learning-bundle.mjs`: erfolgreich. Die bestehende Three.js-Größenwarnung bleibt bestehen.
- `git diff --check`: ohne Fehler. Branch `batu`, ausschließlich uncommittete Änderungen dieses Sprints; kein Commit/Push/Merge.
