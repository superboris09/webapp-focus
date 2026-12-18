# Sprint 1: Adaptive Lernplanung (2B.2 und 2B.3)

## Produktablauf

Focus prüft die ausgewählte Woche mit einem expliziten aktuellen Zeitpunkt.
Eine relevante Abweichung zeigt im Timetable „Dein Lernplan könnte angepasst
werden“ mit der Hauptaktion „Vorschlag ansehen“. Das ersetzt in dieser Situation
den Einstieg in eine neue normale Wochenplanung. Ohne relevanten Anpassungsbedarf
bleibt der bisherige Einstieg erhalten. Die erstmalige Wochenplanung wird nicht
durch einen zweiten Hinweis dupliziert.

Die Vorschau zeigt Ergänzungen, Anpassungen, Entfernungen und unveränderte Blöcke.
Im bestehenden Kalender stehen die bisherigen Termine weiterhin als gespeichert;
betroffene Termine tragen „Soll angepasst werden“ bzw. „Soll entfallen“.
Neue Zielpositionen sind ungespeicherte Vorschläge. Die Listenansicht ist ebenfalls
nutzbar. Änderungen können bearbeitet, einzeln zurückgenommen oder insgesamt
verworfen werden. Erst „Änderungen übernehmen“ schreibt die zusammengehörige
Operation. Verwerfen schreibt nichts und unterdrückt denselben Hinweis bis zu
einer Änderung der Ausgangsdaten. Ein neuer Wochen-/Quellenstand wird erneut geprüft.

## Gemeinsame Planungslogik

`planAdaptiveWeek` orchestriert ausschließlich `planWeek`, `validatePlan`,
`summarizePlan` und deren bestehende Fenster-, Prioritäts-, Pausen- und Budgetlogik.
Es gibt keinen zweiten Platzierungsalgorithmus. Die Reihenfolge ist deterministisch:

1. Künftige automatisch erstellte, ungesperrte und ungemeldete Blöcke auf neue harte
   Konflikte prüfen; zuerst spätere automatische Blöcke lösen, damit weniger
   bestehende Termine verändert werden.
2. Zeitlich überflüssige automatische Reservierungen kürzen oder entfernen.
3. Offenen Bedarf zunächst in freie Fenster einplanen.
4. Nur bei verbleibendem Fehlbedarf zusätzliche automatische Reservierungen lösen,
   wenn eine erneute Berechnung tatsächlich mehr Bedarf abdeckt.
5. Passende neue Positionen denselben bisherigen IDs zuordnen, unveränderte
   Positionen aus dem Änderungsumfang entfernen und den Endzustand validieren.

Manuelle, bereits gestartete/vergangene, gesperrte und rückgemeldete Blöcke bleiben
unverändert. Manuell bearbeitete automatische Blöcke werden gesperrt. In ihren
Details kann der Student den Schutz explizit aufheben oder erneut setzen.
Ältere bearbeitete Planner-Blöcke werden beim Lesen konservativ als geschützt
aufgefasst, solange noch keine expliziten Sperrmetadaten existieren.

## Zeitbedarf, tatsächliche Leistung und fachliche Ziele

Die normale Wochenplanung erhält nun ebenfalls die wirksamen Sessions. Ein
ausgelassener `sessions`-Parameter bleibt ausschließlich für ältere Engine-Aufrufer
kompatibel; alle App-Abläufe liefern Sessions ausdrücklich, auch als leere Liste.

- Das Wochenlernziel bleibt von tatsächlicher Leistung und Gesamtbedarf getrennt.
- Nur wirksame Lernanteile zählen als tatsächliche Minuten, beim tatsächlich
  gelernten Modul und Lerntag. Weder Planminuten noch Auditversionen werden addiert.
- Rückgemeldete Termine erzeugen keine zusätzliche Reservierung ihrer Plandauer.
- Zukünftige ungemeldete Reservierungen reduzieren zusätzlich erforderliche Zeit.
- Bei laufenden Terminen bleibt die Bilanz sekundengenau; neue Kalendereinträge
  verwenden ganze Minuten. Zusatzbedarf wird vorsichtig aufgerundet (maximal eine
  Minute), aber nie über einen bekannten Gesamtbedarf oder persönliche Limits hinaus.
- Vergangene Zeit ohne Rückmeldung bleibt unbekannt und belastet das Budget
  konservativ, zählt aber nicht als geleistete Zeit.
- Tages-/Wochenlast, tatsächlich gelernte Module und bekannte tatsächliche Intervalle
  fließen in Budget, Modulplätze und Pausen ein. Bei reinen Minutenangaben am
  aktuellen Tag schützt die Engine vorsichtshalber eine Pause nach dem Prüfzeitpunkt.
- Wochenziele oder Limits werden nicht automatisch erhöht; es wird nicht rückwärts
  geplant. Nicht einplanbarer Bedarf, geschützte Konflikte und Alternativen sind sichtbar.

Ein `completed`-Ergebnis bestätigt ein fachliches Ziel, keine Mindestmenge an Minuten.
Ein `partial`-Ergebnis ist kein Beweis dafür, dass der Rest einer Plandauer noch
benötigt wird. Nicht erledigte Lernziele werden aus dem ursprünglichen Snapshot
übernommen und separat aufgelistet. Wenn möglich, bekommen zusätzliche Blöcke
das offene Lernziel als Kontext. Bei mehreren offenen Zielen ersetzt das keine
Aufgabenplanung. Fachlich offene Ziele allein erzeugen keinen ständig wiederkehrenden
Umplanungshinweis, wenn bereits eine ausreichende Zeitplanung besteht.

Unbekannter Restaufwand bleibt `null`. Ein vorhandener Restaufwand ist ein Snapshot
zum Schätzzeitpunkt: Nur eindeutig danach geleistete Minuten werden rechnerisch
abgezogen. Genaue Intervalle werden anhand ihres Beginns verglichen; bei reinen
Tagesminuten am selben Tag ist die Reihenfolge unbekannt und es erfolgt kein
erfundener Abzug. In der Zielwoche bereits abgezogene Minuten werden für die
Herleitung eines Wochenbedarfs nicht nochmals abgezogen. Fortschrittsprozente und
Verständnisfeedback werden nicht zusätzlich als Zeitreduktion verwendet. Die
gespeicherte Schätzung bleibt unverändert.

## Übernahme und V3-Kompatibilität

`applyReschedule(store, preview)` verwendet dieselbe Warteschlange wie Lernblöcke
und Session-Rückmeldungen. Der Service erstellt einen SHA-256-Fingerabdruck aus
Operations-ID, Ausgangsstand, Revisionen und konkreten Änderungen. Vor dem Schreiben
werden Module, Planungseinstellungen und das Aktivitätsdokument frisch aus einer
gemeinsamen Rohdatenaufnahme geladen. Geprüft werden:

- vollständiger Aktivitätsinhalt und Revision sowie Module und Planungseinstellungen;
- Schutzstatus, Originaldaten, zukünftiger Zeitpunkt aller betroffenen Termine;
- Endzustand mit Verfügbarkeit, Verpflichtungen, Abwesenheiten, Grenzen und Pausen;
- erneut unveränderte Rohdaten und noch verfügbare Zeit unmittelbar vor dem Schreiben.

Das gemeinsame Repository schreibt genau einmal. Verschiebungen behalten ID,
Herkunft, ursprüngliche Übernahmezeit und Erstellungszeit. Entfernte Blöcke werden
archiviert; neue Blöcke erhalten Planner-Herkunft und eine normale Planquittung.
Sessions, ursprüngliche Session-Snapshots, Korrekturhistorie und alte Quittungen
bleiben erhalten. Explizit bearbeitete Vorschläge werden nach der Übernahme geschützt.

V3 wird rückwärtskompatibel um optionale Felder `lockedBlockIds` und
`rescheduleReceipts` ergänzt. Ältere V3-Dokumente benötigen keine Schreibmigration.
V1/V2 bleiben lesbar und werden erst beim ersten erfolgreichen Schreiben in einem
Schritt in V3 übernommen. Unbekannte Versionen, beschädigte Quittungen und ungültige
Sperrreferenzen werden nicht überschrieben.

Identische Operationswiederholungen liefern die vorhandene Quittung, auch nach
späteren Kalenderänderungen oder Zeitablauf. Geänderter Inhalt unter derselben ID
wird abgelehnt. Ein parallel bereits akzeptierter identischer Vorgang wird nach
einem Quellenkonflikt erneut anhand der Quittung erkannt. Bei Fehlern bleiben
Vorschau und gespeicherter Zustand erhalten; es gibt keine Teilspeicherung.

## Grenzen

localStorage besitzt keine tabübergreifende atomare Compare-and-swap-Operation.
Zwischen letzter Prüfung und Schreiben bleibt ein unvermeidbares Rennen. Spätere
Backend-Adapter müssen Revision, Idempotenz und Änderungen in einer serverseitigen
Transaktion prüfen/speichern. Alle Tabs sollten dieselbe App-Version verwenden.

Die Heuristik garantiert keine global optimale Verteilung oder minimale Zahl aller
denkbaren Änderungen. Geschützte vorhandene Konflikte werden verständlich gemeldet,
statt still repariert; zusätzliche Blöcke dürfen sie nicht verschärfen. Bereits
rückgemeldete Kalenderblöcke bleiben zum Schutz der vorhandenen Termine Zeitbarrieren,
ihre Plandauer wird jedoch nicht zusätzlich als Leistung/Belastung gebucht. Frühere
Erledigung kann deshalb Budget in anderen freien Fenstern freigeben.

Alte Minutenangaben behalten ihren dokumentierten Lerntag und ihre Zeitzone; genaue
Intervalle bleiben als absolute Zeiten erhalten. Ohne genaue Intervalle lässt sich
eine unabhängige doppelte manuelle Erfassung nicht zuverlässig erkennen. Archiv und
Quittungen wachsen weiterhin ohne automatische Bereinigung. Es gibt weder automatische
Änderung des geschätzten Restaufwands noch Wochenrückblick oder KI-Aufgabenauswahl.

## Geänderte Dateien

Neu in `planning/adaptive/`: `types.ts`, `engine.ts`, `service.ts`,
`useAdaptiveReschedule.ts`, `AdaptivePanel.tsx`, `adaptive.css`, `testFixtures.ts`,
`engine.test.ts`, `service.test.ts`, `views.test.ts` und diese `README.md`.

Geändert in `planning/engine/`: `types.ts`, `input.ts`, `demand.ts`,
`availability.ts`, `summarizePlan.ts`.

Geändert in `planning/`: `preview.ts`, `acceptance.ts`, `PlanPreviewPanel.tsx`,
`TimetableWorkspace.tsx`, `previewViews.test.ts`.

Geändert in `learning-blocks/`: `repository.ts`, `store.ts`,
`LearningBlockDetails.tsx`, `WeekCalendar.tsx`.

Geändert in `learning-activity/`: `types.ts`, `validation.ts`, `migration.ts`,
`repository.ts`, `LocalStorageLearningActivityRepository.ts`, `store.ts`,
`learningActivity.test.ts`. Bestehende Tests mit Session-Daten wurden auf einen
Planungszeitpunkt nach der tatsächlich erfassten Rückmeldung aktualisiert.

## Browserprüfung

1. Automatischen Wochenplan übernehmen, dann eine Einheit teilweise/gar nicht
   schaffen oder ein anderes Modul lernen. Hinweis öffnen: Originale bleiben bis
   zur Übernahme gespeichert. Vorschau bearbeiten/verwerfen; erst danach übernehmen
   und F5 prüfen. Offene fachliche Ziele und tatsächliche Module kontrollieren.
2. Spontan zusätzliche Minuten erfassen bzw. länger lernen. Überflüssige automatische
   Zeit kann gekürzt/entfernt werden; manuelle, abgeschlossene und gesperrte Termine
   bleiben stehen. Nach passender Übernahme darf kein unnötiger neuer Hinweis erscheinen.
3. Eine feste Verpflichtung oder Abwesenheit über einen automatischen Termin legen.
   Vorschau und neue Position prüfen. Dasselbe mit geschütztem/manuellem Termin:
   Konflikthinweis und Erhalt statt automatischer Verschiebung erwarten.
4. Vorschau in zwei Tabs öffnen; in einem Tab Session, Ziel oder Kalender ändern.
   Die alte Vorschau im anderen Tab darf nicht übernommen werden. Doppelklick,
   Wiederholung und einen simulierten Speicherfehler prüfen: keine Duplikate,
   keine verlorene Historie, Vorschau bleibt bei Fehler erhalten.
5. Sehr kleines Wochenbudget, knappe Pausenfenster und Wochen-/Sommerzeitwechsel
   prüfen. Unterdeckung und Alternativen müssen sichtbar bleiben. Zusätzlich
   Smartphonebreite, Listenansicht, Hell-/Dunkelmodus und Tastaturbedienung testen.

Automatisierte Tests kombinieren reine Engine- und Endzustandsprüfungen,
Service-/Repository-Abläufe mit Speicherdoubles und serverseitiges React-Rendering.
Ein interaktiver Browsertest ist damit nicht ersetzt.
