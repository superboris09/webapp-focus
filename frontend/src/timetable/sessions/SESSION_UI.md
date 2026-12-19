# Session-Oberfläche – Phase 2B.1C

Im Timetable öffnet ein gespeicherter Lernblock seine Details mit Status und
„Rückmeldung erfassen“ bzw. „Rückmeldung korrigieren“. Ergebnis, tatsächliche
Minuten und tatsächlich gelerntes Modul werden ausdrücklich eingegeben.
Die geplante Dauer wird ausschließlich als Kontext angezeigt und nie als
Ist-Minuten vorausgefüllt. „Nicht gelernt“ speichert keine Lernanteile.

Unter dem Wochenkalender zeigt „Deine Lernhistorie“ die wirksamen Sessions
einschließlich spontaner Lernzeit sowie Rückmeldungen zu archivierten/gelöschten
Blöcken. Über „Spontanes Lernen erfassen“ lassen sich Modul, Lerndatum und Minuten
ohne Kalendertermin erfassen. Mehrere Lernanteile sind möglich. Freiwilliges
Verständnisfeedback (5/3/1 für gut/teilweise/kaum) und Notizen sind ausklappbar.
Vorhandene Zwischenwerte der 1–5-Skala bleiben bei Korrekturen erhalten.
Weder Schätzungen noch Modulfortschritt oder Wochenziele werden verändert.

`editor.ts` erzeugt Formulardaten und validierte Commands unter Verwendung der
bestehenden Fachvalidierung. Bei unveränderten Wiederholungen bleiben Aktions-ID,
Session-ID, Lernanteil-IDs und Zeitstempel gleich. Das verhindert zusätzliche
Lernzeit bei Doppelklicks/Wiederholungen. Korrekturen erhalten Identität,
Erstellungszeit und ursprünglichen Snapshot. Vorhandene Aufgaben-/Materialreferenzen,
Modulfeedback und genaue Zeitintervalle bleiben erhalten. Die Umstellung eines
genauen Intervalls auf eine reine Minutenangabe erfordert eine ausdrückliche Auswahl.

`useSessionActivities.ts` verwendet den vorhandenen gemeinsamen Store. Es gibt
keine zusätzliche Speicherung oder Schreibwarteschlange. Kalenderstatus kommen
aus `sessionStatus` mit explizitem Zeitpunkt und Zeitzone; die Ansicht aktualisiert
ihren Zeitpunkt regelmäßig und nach Fensterfokus. Vergangene ungemeldete Blöcke
bleiben „Rückmeldung offen“. Bei ungültigen/übersprungenen lokalen Uhrzeiten wird
„Zeitangaben prüfen“ angezeigt, statt ein Ergebnis zu erfinden.

Bei Speicherfehlern bleibt das Formular geöffnet. Bei Revisionskonflikten muss
zunächst der aktuelle Stand geladen und anschließend ausdrücklich geprüft werden.
Die eigenen Eingaben bleiben dabei bestehen. Ein fehlender ursprünglicher Block
wird nicht unbemerkt zu spontanem Lernen umgewandelt. Die gemeinsame Schreibgrenze
meldet eine veraltete Dokumentrevision vor einer möglichen Doppelrückmeldung;
bekannte Aktionsquittungen werden weiterhin idempotent ausgewertet.

## Dateien dieser Phase

Neu in `sessions/`: `editor.ts`, `useSessionActivities.ts`, `SessionForm.tsx`,
`SessionSummary.tsx`, `SessionHistory.tsx`, `sessions.css`, `sessionUI.test.ts`,
`SESSION_UI.md`.

Angepasst: `learning-blocks/LearningBlockDetails.tsx`,
`learning-blocks/WeekCalendar.tsx`, `planning/TimetableWorkspace.tsx`,
`learning-activity/LocalStorageLearningActivityRepository.ts` (Konfliktpriorität).

## Manuelle Browserprüfung

1. Bestehenden manuellen und übernommenen Lernblock öffnen. Jeweils alle vier
   Ergebnisse mit expliziten Minuten testen. „Nicht gelernt“ darf keine Minuten
   verlangen; ein Modulwechsel muss Zeit beim tatsächlich gewählten Modul zeigen.
2. Status bei einem zukünftigen, laufenden und vergangenen ungemeldeten Block
   prüfen, auch in der Listenansicht. Ohne Rückmeldung darf kein Ergebnis erscheinen.
3. Spontan 90 Minuten in einem Modul erfassen. Es darf kein Kalenderblock entstehen.
   F5 muss Session und bisherige Lernblöcke wiederherstellen.
4. Optional Verständnis und Notiz erfassen, danach Minuten korrigieren. Die Historie
   muss die aktuelle Fassung und ausklappbare frühere Fassungen zeigen. Anschließend
   den Kalenderblock bearbeiten/löschen: ursprünglicher Snapshot und Session bleiben.
5. Dieselbe Rückmeldung in zwei Tabs öffnen und unterschiedlich speichern. Im
   zweiten Tab müssen Laden, Prüfung und bewusste Korrektur nötig sein. Auch eine
   unveränderte Wiederholung darf keine zweite Session erzeugen.
6. Leere/negative/gebrochene Minuten, fehlendes Modul und zukünftigen Lerntag
   ausprobieren. Ein simulierter Speicherfehler muss Eingaben erhalten.
7. In einem separaten Testprofil V1/V2-Altdaten laden: Laden bleibt schreibfrei,
   erste erfolgreiche Rückmeldung erhält Blöcke und Übernahmequittungen in V3.
8. Auf Mobilbreite sowie in Hell-/Dunkelmodus prüfen. Alle Formulare, optionalen
   Details und Korrekturhistorien müssen per Tab, Enter und Leertaste bedienbar sein.
9. Manuelle Kalenderänderungen, Wochenplanvorschau/-übernahme und Duplikatschutz
   nochmals prüfen. Eine neue Session macht eine ältere Vorschau ungültig.

Automatisierte Tests kombinieren serverseitiges React-Rendering, reine Formular-
und Statuslogik sowie echte Service-/Store-/Repository-Abläufe im Speicherdouble.
Sie ersetzen keinen interaktiven Browsertest.

## Grenzen für 2B.2

Es gibt keine adaptive Umplanung und keine automatische Änderung von Lernbedarf,
Wochenzielen oder Fortschrittsschätzungen. Die bisherige Wochenplan-Engine verwendet
weiterhin ihre bestehenden Regeln; die Anrechnung tatsächlicher Leistung an die
Umplanung muss 2B.2 gezielt anschließen. Die bekannte localStorage-Grenze bei
Schreibrennen zwischen Tabs bleibt bestehen. Reine Minutenangaben ohne Intervalle
können unabhängige manuelle Doppelerfassungen nicht sicher erkennen. Historie und
Archive werden nicht automatisch bereinigt.
