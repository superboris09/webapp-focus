# Focus UX 1.0A – technische UX-Spezifikation

## Audit und Umsetzungskonzept
Ausgangspunkt: batu, ec92b76; sauberer Arbeitsbaum. TimetablePage stapelte TimetableWorkspace, Prüfungen und vollständige Modulverwaltung. Der Workspace zeigte zusätzlich adaptive Planung, Kalender, Wochenrückblick und die komplette Lernhistorie gleichzeitig. Layout und Speicherhinweis beanspruchten viel Platz vor der eigentlichen Aufgabe. Navigation bezeichnete den Einstieg als „Alle Module“, obwohl er sämtliche Funktionen enthielt.

Die bestehende React-Router-Struktur erhält vier getrennte Bereiche unter TimetableLayout:
- /timetable: Heute, laufende/nächste Einheit, heutige Aufgaben, wirksame Session-Status, tatsächliche Tagesminuten, direkte Rückmeldungen und adaptive Hinweise.
- /timetable/calendar: bestehender Wochenkalender mit manuellen Blöcken, automatischer Vorschau, Übernahme, festen Terminen und adaptiver Anpassung.
- /timetable/progress: Wochenrückblick mit tatsächlicher Lernzeit, Zielen, fehlenden Rückmeldungen, Empfehlungen und Rückstandsübertragung; aufklappbare Lernhistorie mit Korrekturen.
- /timetable/modules: bestehende Modulverwaltung und Prüfungsübersicht. Detail-, Neu- und Bearbeitungsrouten bleiben bestehen; ihre Rückwege führen zur neuen Modulübersicht.

Planungseinstellungen bleiben separat direkt erreichbar. /timetable bleibt ein gültiger Einstieg und zeigt jetzt Heute. Demo-Routen bleiben unverändert. Die Provider bleiben im gemeinsamen Layout: ausgewählte Woche und automatische Vorschau überleben den Bereichswechsel. Historische Kalenderwochen verlinken zum Fortschritt mit derselben Woche. Heute setzt beim Aufruf des Kalenders/Fortschritts die aktuelle Woche.

## Daten und Grenzen
Keine Änderungen an Engine, Repositories, V3-Schema, Migrationen, Backend oder Authentifizierung. SessionForm wird wiederverwendet und behält Revisionserkennung, Validierung und Fehlerbehandlung. Tatsächliche Minuten stammen ausschließlich aus aktuellen Session-Allokationen; geplante Zeit zählt nicht als Leistung. Status verwendet den vorhandenen zeitzonenabhängigen Selektor. Hinweise verwenden die vorhandene adaptive Analyse der aktuellen Woche, unabhängig von einer zuvor gewählten historischen Woche.

Dashboard und Pomodoro bleiben unverändert. Der Link zum Timer übergibt keinen Lernblock und startet keine automatische Session. Das wird in Heute ausdrücklich erklärt. KI-Aufgaben und Session-Anbindung können später die Heute-Ansicht erweitern.

## Darstellung und Bedienung
Vier native Links mit aktiver Markierung, mobil zweispaltig, Tastaturbedienung über Tab/Enter. Bestehende Theme-Variablen erhalten Hell/Dunkel. Größere Grundschrift, mindestens 44px hohe Bedienelemente und deutlicher Fokus im Timetable-Bereich. Speicherhinweis bleibt als aufklappbare Information erhalten. Rückmeldung öffnet inline das bestehende Formular, ohne Popup; nach dem Schließen geht der Fokus zurück zum Auslöser.

## Weiterführende Sprints und manuelle Prüfung
1.0B: Kalenderdetails und kompakte mobile Tagesdarstellung, Kalender-/Formularbedienung weiter vereinfachen.
1.0C: Planungseinstellungen und Modulformulare mit vorbefüllten Informationen und erweiterten Optionen strukturieren.
1.0D: weitere Aufgaben-/KI- und Timer-Integration, Nutzertests und Feinschliff.

Browserprüfung: alle vier Links, Modul-CRUD und Rückwege, Vor-/Folgewoche und Wechsel Kalender/Fortschritt, manuelle Blöcke, Vorschau/Übernahme, adaptive Anpassung, feste Termine/Abwesenheiten, Rückmeldung und Korrektur, Rückstandsübertragung. Jeweils mit vorhandenen Daten, leeren Daten, Hell/Dunkel, schmalem Smartphone und Tastatur prüfen. Die automatisierten Renderingtests ersetzen keine reale Prüfung von Fokus, Layout und Touch-Bedienung.

## Geänderte Dateien
Neu: TodayPage.tsx, TodayPage.test.ts, ProgressPage.tsx sowie diese Spezifikation.
Angepasst: shell/App.tsx (Routen), TimetableLayout.tsx (Navigation), TimetablePage.tsx (Modulbereich), timetable.css, planning/TimetableWorkspace.tsx (Kalender ohne Fortschrittsduplikate), modules/moduleNavigation.ts (Rückwege). Tests: timetable.test.ts, modules/moduleNavigation.test.ts, planning/previewViews.test.ts (feste Testuhr statt Abhängigkeit vom Ausführungsdatum).

## Automatisierte Validierung
- Node-Suite: 48/48 Tests erfolgreich.
- Vollständige Vitest-Suite: 678/678 Tests in 44 Dateien erfolgreich; ausgeführt mit `npm.cmd run test:vitest --prefix frontend -- --maxWorkers 1 --testTimeout 60000`. Die vorhandenen rechenintensiven V3-/Planungstests überschritten auf diesem Rechner teilweise das normale 5-Sekunden-Limit; fachliche Assertions bleiben erhalten.
- Darin enthalten: neue Heute-Tests für laufende/geplante/offene Session-Status, tatsächliche Tagesminuten, Leerzustand, adaptive Hinweise und unveränderte Quelldaten; Routentests für alle vier Bereiche und aktive native Navigationslinks. Bestehende Kalender-, Planungs-, Persistenz-, Korrektur- und Rückstandsprüfungen bleiben enthalten.
- Gezielte UX-/Kalenderprüfungen: 37/37 erfolgreich.
- Keine echte Browserprüfung durchgeführt; responsive Darstellung, Touch und tatsächliches Fokusverhalten sind manuell anhand der obigen Prüfliste zu validieren.
- Produktionsbuild einschließlich TypeScript-Prüfung erfolgreich (Exitcode 0). Vite meldet lediglich große JavaScript-Chunks über 500 kB.
