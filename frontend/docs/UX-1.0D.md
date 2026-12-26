# Focus UX 1.0D – Abschluss

## Audit und Plan
Ausgangsbranch batu, Commit ec92b76; vorhandene uncommittete Änderungen aus A–C bleiben erhalten.

Konkrete Befunde: widersprüchliche nachträgliche CSS-Regeln für Überschriften/Formulare; kleine Hinweistexte; Tabellen benötigen mobil horizontales Scrollen; Rückmeldung in Heute öffnet erst hinter der ganzen Tagesliste; wiederholte Erklärungen im Wochenrückblick; „Folgewoche im Kalender öffnen“ wechselt nur die Woche, nicht die Route. Bestätigte Zusatzzeit wird nach erneuter Navigation nur indirekt sichtbar. Die Heute-Ansicht berechnet sämtliche Session-Status jede Sekunde erneut.

Umsetzung: auf den Lernbereich begrenzte gemeinsame Designregeln und Meldungskomponente; mobile Bilanzen als beschriftete Tabellenzeilen ohne seitliches Scrollen; direkter Rückmeldeplatz an der Aufgabe und deutliche nächste Einheit; verständlicher Rückblick und dauerhafter Status der Zusatzzeit auf Basis vorhandener V3-Belege. Kalenderübernahme und Zustimmung bleiben getrennte Aussagen. Die Kalendernavigation wird explizit an Fortschritt angebunden. Berechnungen in Heute werden memoisiert, der vorhandene Zeitgeber bleibt erhalten. Kleine Bundle-Aufteilung ohne Änderungen an Dashboard/Timer oder Engine.

Geschützt: Backend, PostgreSQL, Authentifizierung, Dashboard/Pomodoro, fachliche Engine und V3-Repositories. Keine Pakete, Datenrücksetzungen, Commits oder Pushes.

## Prüfumfang
Komponenten- und Integrationstests für Rückblick/Zusatzzeit, Navigation, Rückmeldungen, Mobilregeln und Kontraste; bestehende Store-/Service-Prüfungen für vollständige Abläufe einschließlich Korrektur, Vorschau, Verwerfen, Übernahme, Rückstandsbestätigung und erneutes Laden. Vollständige Frontend-Suite, TypeScript und Produktionsbuild. Die verfügbaren Werkzeuge werden auf Browsersteuerung geprüft; ohne interaktiven Browser werden keine visuellen oder echten Browser-E2E-Prüfungen behauptet.

## Sichtbare Ergebnisse
- Gemeinsame Größen, Abstände, Radien, Fokus- und Meldungszustände im Lernbereich; mindestens 44px hohe Standardaktionen, lesbare Hinweise, Eingabefeldgrenzen mit den bestehenden kontrastreichen Theme-Farben. Überschriebene A–C-Regeln in timetable.css wurden zusammengeführt. Kalenderpositionierung und die kompakte Desktopmatrix bleiben eigenständige Regeln.
- Heute zeigt die nächste Einheit vor den Hinweisen. Die Rückmeldung öffnet direkt in der zugehörigen Tagesaufgabe und gibt den Fokus zurück. Neue gespeicherte Rückmeldungen werden trotz reduziertem Minuten-Zeitgeber sofort korrekt angezeigt; die Übersicht und adaptive Hinweisauswertung sind memoisiert.
- Wiederladeaktionen sind unter „Daten neu laden“ erreichbar. Lade-/Speicherstatus und Fehler bleiben außerhalb der eingeklappten Optionen sichtbar. Der Demo-Bereich erhält weiterhin die Standardbedienung.
- Ein Sprunglink liegt vor der Navigation; nach Bereichswechseln erhält der Lerninhalt Fokus. Rückmeldungsfehler sind direkte Links zu ihren Feldern und öffnen notwendige Unterbereiche. Nach dem Nachtragen einer fehlenden Rückmeldung geht der Fokus bei verschwundenem Auslöser zum Rückblickstitel zurück.
- Smartphone: umbruchfähige Headernavigation, flexible Aktionsgruppen und beschriftete Bilanzzellen statt horizontalem Tabellenscrollen. Auf kleinen Bildschirmen verdeckt keine feststehende Speicherleiste die Formularfelder. Die gemessene Headerhöhe wird im Lernbereich nicht mehr als eigene Mindesthöhe zurückgeführt, damit sie nach einem Größenwechsel schrumpfen kann.
- Die Vorlage beim Kopieren von Lernzeiten bleibt auch dann gültig, wenn der zuvor gewählte Quelltag inzwischen deaktiviert wurde. Zielwerte werden weiterhin ausschließlich nach ausdrücklicher Aktion im Entwurf ersetzt.

## Phase 2B und Daten
Die vorhandene Trennung zwischen echten Anpassungen, nicht einplanbarem Bedarf, geschützten Konflikten und fehlenden Rückmeldungen bleibt erhalten. Vorschauen schreiben weiterhin nichts; Bestätigung, Verwerfen, Konfliktprüfung und atomare Übernahme bleiben in den bisherigen Services.

Der Wochenrückblick erklärt ein fehlendes Wochenziel in Alltagssprache und bündelt technische Erläuterungen unter „Wie diese Auswertung entsteht“. Fehlende Rückmeldungen stehen geöffnet vor den Moduldetails. Die ursprünglichen Ziele werden nicht aus heutigen Einstellungen rekonstruiert.

Rückstandsübertragung zeigt drei getrennte Tatsachen:
1. Empfehlung/Vorschau ist noch nicht bestätigt.
2. Ein vorhandener Carryover-Beleg bestätigt zusätzliche Wochenzielminuten, ohne Kalenderblöcke anzulegen. Dieser Status bleibt nach erneutem Öffnen sichtbar.
3. Später übernommene, aktuell vorhandene Planerblöcke der betroffenen Module und Folgewoche werden separat gezählt. Bestätigung allein, vorherige Pläne, gleichzeitig datierte Belege oder inzwischen entfernte Blöcke führen zu keiner Behauptung einer späteren Übernahme. Es wird nicht behauptet, dass einzelne Blöcke genau bestimmte Rückstandsminuten abdecken.

„Folgewoche im Kalender öffnen“ setzt nun die richtige Woche und navigiert tatsächlich nach /timetable/calendar. Es gibt keine neue Speicherung oder zweite Planungslogik.

## Bundle und Performance
Die Startseite wird über React.lazy/Suspense erst auf ihrer Route geladen. Dashboard und Timer selbst bleiben unverändert. Vite trennt React/Router und Motion in cachebare Vendor-Dateien. Die Einstiegdatei sank gegenüber B/C von rund 701 kB auf rund 290 kB; die ausgelagerten Vendor-Dateien sind zusätzlich erforderlich, daher ist diese Zahl keine Behauptung einer entsprechenden Reduktion sämtlicher Downloads.

`node frontend/scripts/check-learning-bundle.mjs` prüft nach dem Build die statische Importkette im Vite-Manifest: IntroPage, PaperGradient, SpotlightReveal und Three.js dürfen nicht statisch zum Lerneinstieg gehören. Die bekannte Warnung betrifft weiterhin das dynamisch geladene Three.js-Modul von rund 746 kB. Das Warnlimit wurde nicht erhöht und die 3D-Architektur nicht umgebaut.

## Geänderte Dateien in UX 1.0D
Neu:
- frontend/docs/UX-1.0D.md
- frontend/src/timetable/ui/FeedbackMessage.tsx, design.test.ts
- frontend/src/timetable/review/carryoverStatus.ts
- frontend/src/timetable/ProgressPage.test.ts, uxCompletion.test.ts
- frontend/scripts/check-learning-bundle.mjs

Angepasst:
- frontend/src/components/modules/ModuleDataStatus.tsx
- frontend/src/shell/App.tsx, frontend/vite.config.ts
- frontend/src/timetable/TimetableLayout.tsx, timetable.css, timetable.test.ts
- frontend/src/timetable/TodayPage.tsx, TodayPage.test.ts, ProgressPage.tsx
- frontend/src/timetable/review/WeeklyReview.tsx, WeeklyReviewPanel.tsx, review.css, views.test.ts
- frontend/src/timetable/planning/PlanPreviewPanel.tsx, preview.css, LearningDaysCopy.tsx
- frontend/src/timetable/planning/adaptive/AdaptivePanel.tsx
- frontend/src/timetable/sessions/useSessionActivities.ts, SessionForm.tsx

## Qualitätssicherung und Grenzen
- Vollständige Frontend-Suite: 48 Node-Tests und 712 Vitest-Tests in 50 Dateien bestanden, insgesamt 760 Tests (12 zusätzliche Tests gegenüber B/C). Aufruf: `npm.cmd run test:node --prefix frontend` und `npm.cmd run test:vitest --prefix frontend -- --maxWorkers 1 --testTimeout 600000`. Zeitreserve dient den bestehenden rechenintensiven Tests; keine Assertions wurden entfernt.
- 140 gezielte Komponenten-/Integrationsprüfungen in elf Dateien bestanden. Neue Abläufe verwenden echte Stores/Services für Blockerstellung/-änderung, Session-Erfassung/-korrektur, Rückstandsbestätigung, Planübernahme und erneutes Lesen der V3-Daten. Die vorhandenen adaptiven Engine-/Service-/UI-Tests decken die entsprechenden Sicherungen weiterhin ab.
- Farbpaare für Text, Hinweise und Links auf den verwendeten Grund-/Karten-/Hinweisflächen erreichen in beiden Themes mindestens 4,5:1. Diese rechnerische Tokenprüfung ist keine vollständige Barrierefreiheitszertifizierung.
- TypeScript-Prüfung und Produktionsbuild erfolgreich; die Importstruktur wird zusätzlich mit dem Bundle-Prüfskript geprüft. `git diff --check` ohne Fehler.
- Kein interaktives Browserwerkzeug verfügbar. Keine echten Browser-E2E-, visuellen, Touch- oder Screenreader-Prüfungen durchgeführt. Die offenen manuellen Prüfungen bleiben ausdrücklich Teil der Abnahme.

## Höchstens fünf praktische Browserprüfungen
1. 320–390px und Hell/Dunkel: Heute, die vier Bereiche, Tagesauswahl, Header, Modulauswahl und Bilanzdetails öffnen; Texte/Buttons vollständig sichtbar und keine unbeabsichtigte horizontale Seite.
2. Block anlegen und bearbeiten, Wochenwechsel und Desktopmatrix mit kurzen/überlappenden Terminen prüfen; Listenansicht als Alternative testen. Mit Tab/Enter navigieren, Sprunglink und Fokus nach Bereichswechsel prüfen.
3. Alle vier Session-Ergebnisse erfassen und eine Rückmeldung korrigieren; tatsächliche Minuten und historische Fassungen kontrollieren. Bei Nicht gelernt kein Verständnis. Einen Feldfehler auslösen und den direkten Fehlerlink sowie Rückkehrfokus testen.
4. Automatischen Plan prüfen/übernehmen und adaptive Vorschau verwerfen/übernehmen. Vor Zustimmung keine gespeicherten Änderungen; bei Rückstand ohne freie Zeit kein leerer Anpassungsvorschlag. Bestehende Blöcke und Historie nach Neuladen erhalten.
5. Abgeschlossene Woche mit bekanntem bzw. fehlendem Ziel öffnen, offene Rückmeldung ergänzen, Rückstand empfehlen/bestätigen. Status vor und nach separater Kalenderübernahme und erneutem Laden prüfen; „Folgewoche im Kalender öffnen“ muss im Kalender landen.
