# Focus UX 1.0B + 1.0C

## Ausgangspunkt und Umsetzung
Branch batu, letzter Commit ec92b76. Uncommittete Änderungen aus UX 1.0A bleiben erhalten. Keine Änderung an Backend, Authentifizierung, Dashboard, Pomodoro, Engine oder V3-Speicherung; keine neuen Pakete, kein Commit/Push.

Die Kalenderseite zeigt Planungserklärungen, Wiederladeaktionen und Bilanzdetails bisher gleichzeitig. Mobil werden sämtliche sieben Tage untereinander ausgegeben. Session-Rückmeldungen verlangen die Auswahl über ein Dropdown und zeigen bekannte Modul-/Datumsfelder erneut. Einstellungen besitzen bereits drei Bereiche, zeigen darin jedoch alle Wochentage und festen Termine ausgeklappt.

1. Kalender: kompakter Planungseinstieg, Vorschau nur nach ausdrücklicher Anforderung, weiterführende Bilanz/Erklärungen aufklappbar. Heute erkennbar, Status textlich sichtbar. Mobil eine auswählbare Tagesliste statt sieben langer Listen; Desktop-Wochenmatrix bleibt erhalten.
2. Adaptive Hinweise: reine Präsentationsableitung aus bestehender Analyse unterscheidet umsetzbare Änderungen, nicht einplanbaren Bedarf, geschützte Konflikte, fehlende Rückmeldungen und keinen Handlungsbedarf. Nur echte Änderungen erhalten „Vorschlag ansehen“. Keine Änderung der fachlichen Planungsregeln.
3. Sessions: vier direkte Ergebnisschaltflächen; bekannte Angaben bleiben vorausgefüllt. Für geplante Einheiten zunächst nur echte Minuten; andere Module/Datum/weitere Anteile bei Bedarf. Keine Minuten aus geplanter Dauer übernehmen. Notiz/Verständnis optional, bei Nicht gelernt kein Verständnis.
4. Einstellungen: verständliche Bereichsnamen, kompakte Tages-/Terminübersichten mit gezielter Bearbeitung, bevorzugte Zeiten und Grenzen unter erweiterten Optionen. Bestehende Werte, Konflikt- und Fehlerbehandlung erhalten; versteckte Fehler vor Fokus öffnen.
5. Module/Lernblöcke: erforderliche Kerndaten direkt, optionale Angaben aufklappbar; Standardwerte für Versuch/Schwierigkeit bleiben erhalten. Keine fachlich erforderlichen Angaben entfernen.

## Validierung
Neue Tests prüfen Zustände und Bedienelemente, mobile CSS-Regeln/Markup, vorbefüllte Formulare, echte Minuten, aufklappbare Optionen und Datenerhalt. Bestehende Suites vollständig mit einem Worker und erhöhtem Zeitlimit ausführen; danach TypeScript und Produktionsbuild. Browserprüfung von tatsächlichem Layout, Touch und Fokus separat ausweisen.

## Ergebnis und Bedienwege
- Kalender: Wochenübersicht zählt Lernblöcke und feste Termine. Blockname und Session-Status stehen in der Matrix vor Zusatzangaben; Herkunft/Lernziel bleiben im zugänglichen Namen und in Details erreichbar. Listenansicht zeigt alle Angaben. Bilanz, Herkunft, Neu-laden und seltene Aktionen sind aufklappbar. Eine Vorschau bleibt ausdrücklich ungespeichert bis zur Übernahme.
- Mobil bis 50rem: sieben Tagesbuttons in einem Raster ohne horizontales Scrollen, mit Datum und Terminanzahl; nur der gewählte Tag erscheint als Liste. Die aktuelle Woche startet bei Heute, andere Wochen bei Montag. Neue Lernblöcke übernehmen den gewählten Tag. Die mobile Liste braucht keinen zusätzlichen Ansichtswechsel; Desktop behält Matrix und optionale Wochenliste.
- Adaptive Hinweise verwenden dieselbe Präsentationsableitung in Heute und Kalender. Rückstand ohne konkrete Änderung erhält einen Einstellungslink statt eines leeren Vorschlags. Fehlende Rückmeldungen führen zum Fortschritt. Geschützte Konflikte bleiben manuell prüfbar. Bestehende Prüfungen, Vorschauen, Bestätigung und atomare Übernahme bleiben erhalten.
- Sessions verwenden native, beschriftete Radiobuttons (Tab/Pfeiltasten/Leertaste). Für Geschafft/Teilweise reicht nach der Ergebniswahl die echte Minutenangabe; Modul und Datum bleiben änderbar. Bei anderem Modul wird die Modulauswahl geöffnet; Nicht gelernt speichert keine Allokationen und kein Verständnis. Korrekturen und mehrere Lernanteile bleiben möglich. Beim Korrigieren einer ausgefallenen Einheit werden Modul/Datum aus dem ursprünglichen Snapshot verwendet, ohne Minuten vorzubelegen.
- Einstellungen: Tages- und Terminübersichten sind eingeklappt. Ein neu angelegter fester Termin öffnet sich und erhält Tastaturfokus. Tageszeiten können bewusst auf ausgewählte Tage kopiert werden. Die bestehenden Speicher-, Revisions- und Entwurfsregeln bleiben bestehen. Feldfehler öffnen verschachtelte Bereiche vor dem Fokus auf die Fehlerzusammenfassung. Speichern bleibt bei langen Einstellungsformularen am unteren Rand erreichbar.
- Modulformulare behalten Name/ECTS und optionalen Prüfungstermin direkt sichtbar. Versuch/Schwierigkeit sind mit ihren aktuellen Werten zusammengefasst. Lernblockformulare verwenden vorhandenes Modul/Datum, bieten Endzeitwahl über 25/50/90 Minuten und ein optionales Lernziel. Dauerwahl überschreitet niemals die Tagesgrenze.

Klickzahlen laut implementiertem Bedienweg, ohne Feldfokus, Texteingabe, optionale Angaben oder Bereichswechsel; keine gemessenen Nutzertestwerte:

| Aktion und Einstieg | Aktionsklicks |
| --- | --- |
| Kalender: Wochenplan vorschlagen und übernehmen | 2 |
| Kalender: Anpassungsvorschlag öffnen und übernehmen | 2 |
| Kalender: Lernblock anlegen und speichern | 2, optional +1 für Dauerwahl |
| Kalender: bestehenden Lernblock öffnen, bearbeiten und speichern | 3 |
| Kalender: Block öffnen, Rückmeldung öffnen, Ergebnis wählen und speichern | 4 |
| Heute: Rückmeldung öffnen, Ergebnis wählen und speichern | 3 |
| Mobil: anderen Tag oder andere Woche wählen | 1 |
| Einstellungen: Lernzeiten eines Tages öffnen und speichern | 2; Bereich Lernzeiten ist beim Einstieg aktiv |

## Dateien dieses Sprints
Neu:
- learning-blocks/WeekNavigation.tsx, formDraft.ts, uxCalendar.test.ts
- planning/LearningDaysCopy.tsx, uxForms.test.ts
- planning/adaptive/notice.ts, notice.test.ts
- docs/UX-1.0BC.md

Angepasst (unter frontend/src, sofern nicht anders angegeben):
- components/modules/ModuleForm.tsx, module.css
- timetable/TodayPage.tsx, TodayPage.test.ts, ProgressPage.tsx
- timetable/learning-blocks/WeekCalendar.tsx, LearningBlockDetails.tsx, LearningBlockFields.tsx, calendar.css, learningBlockViews.test.ts
- timetable/planning/TimetableWorkspace.tsx, PlanPreviewPanel.tsx, PlanningSettingsPage.tsx, WeeklyProfileForm.tsx, CommitmentEditor.tsx, PlanningFields.tsx, planning.css, planningViews.test.ts, previewViews.test.ts, acceptanceViews.test.ts
- timetable/planning/adaptive/AdaptivePanel.tsx
- timetable/sessions/SessionForm.tsx, editor.ts, sessions.css, sessionUI.test.ts

UX 1.0A einschließlich der vier Routen, Modul-Rückwege und gemeinsamen Provider bleibt erhalten. Kein Speicher- oder Engine-Code wurde geändert.

## UX 1.0D und Browserprüfung
Offen für 1.0D: echte Nutzertests und daraus abgeleiteter Feinschliff, Integration von Aufgaben/KI sowie die Abstimmung einer direkten Timer-/Session-Verknüpfung mit dem Kollegen.

Manuell im Browser prüfen:
1. Smartphone mit 320–390px: Tagesauswahl, Terminanzahlen, Heute-Markierung, Wochenwechsel und neuer Block mit gewähltem Datum; kein horizontales Suchen.
2. Desktop: kurze/überlappende Blöcke, Status/Herkunft, Listenansicht, Bearbeitung und Vorschau samt Übernahme.
3. Rückstand ohne freien Platz: kein „Vorschlag ansehen“; mit echten Änderungen: Vorschlag öffnen, prüfen und übernehmen. Fehlende Rückmeldungen separat nachtragen.
4. Rückmeldungen mit allen vier Ergebnissen, echte Minuten, optionales Verständnis, Korrektur und gespeicherter historischer Fassung; bei Nicht gelernt kein Verständnis.
5. Einstellungen/Module mit vorhandenen Daten: Bereiche öffnen, gezielt Zeiten kopieren, Fehler in eingeklappten Optionen auslösen und speichern; Tab/Pfeiltasten/Enter sowie Hell/Dunkel prüfen.

Hier steht kein Browsersteuerungswerkzeug zur Verfügung. Die automatisierten Markup-/CSS- und Callback-Prüfungen ersetzen keine echte Touch-, Layout- oder Screenreader-Prüfung.

## Abschließende Prüfergebnisse
- 48/48 Node-Tests erfolgreich: `npm.cmd run test:node --prefix frontend`.
- 700/700 Vitest-Tests in 47 Dateien erfolgreich: `npm.cmd run test:vitest --prefix frontend -- --maxWorkers 1 --testTimeout 600000` (215,12 Sekunden). Insgesamt 748 Frontend-Tests, 22 mehr als nach UX 1.0A.
- Darin 146 gezielte UX-/Integrationsprüfungen in elf Dateien erfolgreich.
- Ein Zwischenlauf mit 60 Sekunden Zeitlimit scheiterte ausschließlich an einem zeitlichen Ausreißer eines unveränderten Engine-Tests. Dieser bestand isoliert in 463ms Gesamtzeit und anschließend im vollständigen Lauf. Keine Engine-Regel und keine fachliche Assertion wurde dafür geändert.
- Ältere UI-Erwartungen wurden an die beabsichtigten neuen Beschriftungen und den fehlenden Übernahmebutton ohne offene Vorschau angepasst. Eine zusätzliche Prüfung schützt die vorhandene Vorschau ohne Blöcke vor Übernahme.
- `npm.cmd run build --prefix frontend`: TypeScript-Prüfung und Produktionsbuild erfolgreich, Exitcode 0. Vite meldet lediglich große JavaScript-Chunks über 500 kB.
- `git diff --check`: erfolgreich. Keine neuen Pakete, keine Änderung an Backend, Identität, Dashboard, Timer, Planungs-Engine oder Persistenz.
