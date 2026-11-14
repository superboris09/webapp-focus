# Phase 2B.4 – Wochenrückblick und bestätigte Zusatzzeit

## Historische Zielreferenzen

Das vorhandene `weeklyGoalSnapshots`-Array wird verwendet. Die erste verbindliche
Planübernahme einer aktuellen oder zukünftigen Woche hält die Zielreferenz im
selben V3-Schreibvorgang fest. Das gilt für normale und adaptive Übernahmen sowie
die Bestätigung von Zusatzzeit für eine Folgewoche. Bei rein manueller Planung
kann der Student im Rückblick ausdrücklich „Wochenziele ab jetzt festhalten“ wählen.
Öffnen, Laden, Auswerten und Vorschau-Erstellung schreiben niemals Daten.

Eine Referenz enthält Woche, Zeitzone, Modul-IDs, bekannte Minuten oder ausdrücklich
`null`, damalige Modulnamen, Erfassungszeit, Herkunft mit Aktionsreferenz sowie
Planungs-/Aktivitätsrevisionen. Der erste Snapshot einer Woche wird weder durch
heutige Einstellungen noch eine erneute Planung ersetzt. Ein während der Woche
erfasster Snapshot wird als solcher gekennzeichnet; er behauptet keine Erfassung
zu Wochenbeginn. Für vergangene Wochen wird keine neue historische Referenz erzeugt.

Ältere Snapshots ohne die optionalen Herkunftsmetadaten bleiben lesbar. Eine nach
Wochenende erstellte Referenz wird im Bericht nicht als ursprüngliches Ziel benutzt.
Mehrere konkurrierende Referenzen derselben Woche gelten als nicht eindeutig.
Ohne belastbare Referenz zeigt der Bericht „Referenzziel unbekannt“ und keine Quote.

## Reine Auswertung

`weeklyReport` erhält Dokument, Module, Kalenderwoche, Zeitzone und expliziten
aktuellen Zeitpunkt. Es verwendet die vorhandene Lernzeitbilanzierung und nur
wirksame Session-Versionen. Historische Korrekturfassungen zählen nicht zusätzlich.
Der Bericht trennt:

- ursprüngliches Referenzziel, bestätigte Zusatzzeit und tatsächliche Minuten;
- fehlende Rückmeldungen und noch offene Zeitziele;
- ursprüngliche Session-Ergebnisse und tatsächliche Modulzuordnungen;
- fachlich offene Lernziele und freiwillige subjektive Verständnisangaben;
- unbekannte Ziele, mehrdeutige Zuordnungen und widersprüchliche Altrückmeldungen.

Spontane und gewechselte Lernzeit wird beim tatsächlich gelernten Modul gebucht.
Geplante Zeit wird nicht als Leistung dargestellt. Vergangene Blöcke ohne Rückmeldung
werden weder erledigt noch ausgefallen genannt. Vor ihrem Ende archivierte Termine
gelten nicht als fehlende Rückmeldung; nach ihrem Ende archivierte bleiben erkennbar.
Verständnis ist keine objektive Wissensmessung. Mehrmodul-Sessions mit unklarer
Zuordnung eines Gesamtfeedbacks erhalten keine erfundene modulbezogene Bewertung.
Widersprüchliche alte `skipped`-Bewertungen bleiben gespeichert, werden aber nicht
als gültige Verständnisangabe ausgewertet.

Bekannte UTC-Intervalle werden an den lokalen Tages-/Wochengrenzen der historischen
Referenzzeitzone geteilt, auch bei Sommerzeit oder Profil-Zeitzonenwechseln. Die
gemeinsame Bilanzierung unterstützt diese Projektion ebenfalls für die aktuelle
Planung. Teilminuten bleiben tatsächliche Teilminuten; neue Kalenderblöcke bleiben
ganzzahlig. Restliche Tages-/Wochenbudgets werden vorsichtig abgerundet.
Reine Minutenangaben ohne Intervalle behalten ihren dokumentierten Lerntag. Bei
abweichender Zeitzone wird die Zuordnungsunsicherheit angezeigt und nicht als
zusätzlicher sicherer Rückstand genutzt.

## Empfehlungen

`recommendCarryover` verwendet `planWeek` mit den bestehenden Verfügbarkeits-,
Prioritäts-, Pausen- und Budgetregeln. Es gibt keinen weiteren Platzierungsalgorithmus.
Empfehlungen betreffen ausschließlich die direkt folgende Woche und nur eine
bereits abgeschlossene Ausgangswoche mit Referenzziel.

Die bewusst konservative, derzeit feste Regel lautet:

1. Fehlbetrag aus ursprünglichem Zeitziel minus bestätigter Leistung bestimmen.
2. Unbekannte vergangene Zeit und unsichere Kalenderzuordnungen vorsichtshalber abziehen.
3. Bereits einmal übertragene Modulfehlbeträge ausschließen.
4. Höchstens die Hälfte des verbleibenden Zeitfehlbetrags erwägen; alle Empfehlungen
   derselben Ausgangswoche zusammen auf ein Viertel des persönlichen Wochenlimits begrenzen.
5. Zuerst prüfen, ob die normalen Ziele der Folgewoche ohne bestehende Überlastung
   oder Konflikte passen. Anschließend Zusatzbedarf mit derselben Engine prüfen.
6. Nur tatsächlich abdeckbare Zusatzminuten oberhalb des normalen Bedarfs empfehlen,
   ohne reguläre Ziele zu verdrängen oder bekannten Gesamtbedarf zu überschreiten.

Prüfungsprioritäten bestimmen die Reihenfolge konkurrierender Empfehlungen.
Knappheit kann zu einer Teilübernahme oder keiner Empfehlung führen. Dann werden
Zielanpassungen bzw. die Prüfung echter Verfügbarkeit vorgeschlagen, statt Limits
automatisch zu erhöhen. Fehlende Rückmeldungen werden kenntlich gemacht. Ein
Zeitfehlbetrag ist kein Beweis für garantiert unerledigten Lernstoff.

## Bestätigung, Speicherung und einmalige Berücksichtigung

`confirmCarryover` verwendet denselben `LearningActivityStore.execute` und dieselbe
V3-Schreibgrenze wie Sessions und Lernblöcke. Die Vorschau enthält einen vollständigen
Quellenvergleich, stabile Operations-ID und Revisionen. Vor der Bestätigung werden
die drei lokalen Dokumente frisch aufgenommen, die Empfehlung neu berechnet und
ihre Quellen unmittelbar vor dem Schreiben erneut geprüft.

Ein erfolgreicher Vorgang schreibt in einer Operation:

- eine Quittung in dem optionalen V3-Feld `carryoverReceipts`;
- falls noch nicht vorhanden, die ursprüngliche Referenz der Folgewoche.

Die Quittung hält Ausgangs-/Zielwoche, Quell-Snapshot und dessen Revision, Zeitpunkt,
Zeitzonen, Planungs-/Aktivitätsrevisionen, SHA-256-Fingerabdruck sowie die bestätigten
Minuten und damalige Berechnungsbasis je Modul fest. Kalender, persönliche Einstellungen,
Module, Sessions, Archive, Historien und alte Planquittungen bleiben unverändert.

`carryoverAdditions` leitet daraus einen ausschließlich für die Zielwoche geltenden
Zusatzbedarf ab. Normale und adaptive Planung berücksichtigen ihn genau einmal als
Wochenzusatz. Er wird nicht bei jeder Planung erneut aufaddiert und verändert keine
gespeicherten Modulrestaufwände. Vorhandene Kalenderreservierungen reduzieren den
noch zu planenden Bedarf wie zuvor. Kalenderänderungen benötigen eine anschließende
ausdrückliche normale oder adaptive Planübernahme.

Identische Operationswiederholungen liefern dieselbe Quittung ohne Schreibzugriff,
auch nach späteren Änderungen. Abweichender Inhalt unter gleicher ID wird abgelehnt.
Zusätzlich ist der Schlüssel `(Ausgangswoche, Modul-ID)` über alle Quittungen eindeutig.
Auch neue IDs oder neue Session-Revisionen erlauben keine doppelte Übertragung.
Eine Teilübertragung wird nicht automatisch mehrfach aufgestockt. Eingehende Zusatzzeit
wird im Folgewochenbericht separat gezeigt und nicht als derselbe alte Fehlbetrag
noch einmal weitergereicht. Spätere Session-Korrekturen verändern die damalige
Entscheidung nicht still; der Bericht zeigt eine inzwischen geänderte Grundlage an.

V1/V2 und bisherige V3-Dokumente bleiben lesbar. Migration erfolgt erst beim ersten
erfolgreichen Schreiben. Unbekannte Versionen, beschädigte Zielreferenzen oder
Übertragungsquittungen blockieren Schreibvorgänge. Bei Speicherfehlern bleiben
Vorschau und bisheriger Zustand erhalten. Die Tab-Grenze von localStorage bleibt:
Zwischen letzter Prüfung und Schreiben existiert kein atomarer Compare-and-swap.
Ein Backend muss diese Prüfung später serverseitig transaktional ausführen.

## Oberfläche

Der Rückblick ist direkt im bestehenden Timetable eingebunden. Aktuelle Wochen
sind vorläufig; „Letzte Woche auswerten“ wechselt ohne weitere Seite zurück.
Bei abgeschlossenen Wochen steht der Rückblick vor dem Kalender. Vergangene
Wochen zeigen keine Aktion zur Planung in die Vergangenheit. Die vorhandenen
Kalenderdetails und Rückmeldungen bleiben nutzbar.

Zunächst erscheinen Ist-Stunden, erreichte Zeitziele und fehlende Rückmeldungen.
Moduldetails sind ausklappbar. Fehlende Rückmeldungen lassen sich direkt im
bekannten Session-Formular nachtragen. Bei einer sinnvollen Empfehlung führt
„Vorschlag für nächste Woche ansehen“ zu den konkreten Zusatzminuten. Erst
„Zusatzzeit für nächste Woche bestätigen“ macht sie wirksam. Danach kann die
Folgewoche im vorhandenen Kalender geöffnet und normal/adaptiv geplant werden.
Verwerfen verändert keine gespeicherten Daten. Vorhandene Theme-Variablen,
mobile Darstellung und Tastaturbedienung werden weiterverwendet.

## Dateien dieser Phase

Neu in `review/`: `types.ts`, `goals.ts`, `validation.ts`, `report.ts`,
`recommend.ts`, `service.ts`, `WeeklyReview.tsx`, `WeeklyReviewPanel.tsx`,
`review.css`, `testFixtures.ts`, `report.test.ts`, `service.test.ts`,
`views.test.ts` und diese `README.md`.

Geändert in `learning-activity/`: `types.ts`, `validation.ts`, `repository.ts`,
`LocalStorageLearningActivityRepository.ts`.

Geändert in `learning-blocks/`: `acceptance.types.ts`, `repository.ts`, `store.ts`.

Geändert in `planning/engine/`: `types.ts`, `input.ts`, `demand.ts`,
`accounting.ts`, `availability.ts`.

Geändert in `planning/`: `preview.ts`, `acceptance.ts`, `TimetableWorkspace.tsx`.

Geändert in `planning/adaptive/`: `types.ts`, `useAdaptiveReschedule.ts`, `service.ts`.
Die vorhandenen uncommitteten Änderungen aus 2B.2/2B.3 bleiben erhalten.

## Grenzen und Browserabschluss

Die feste 50-%-/25-%-Regel ist eine konservative Empfehlung, kein optimaler
Lern- oder Wissensnachweis. Kleine Restfenster unter der Mindestblockdauer können
ungenutzt bleiben. Ohne ursprüngliche Referenz gibt es keine historische Quote oder
Rückstandsübertragung. Eine schon bestätigte Übertragung wird nach späteren Korrekturen
nicht automatisch zurückgenommen; ihre Grundlage bleibt nachprüfbar. Archive und
Quittungen wachsen weiterhin ohne automatische Bereinigung.

Für den Abschluss der Phase 2B sind besonders wichtig:

1. Eine Woche verbindlich planen, danach persönliche Ziele ändern. Die ursprüngliche
   Zielreferenz muss nach F5 unverändert sein; alte Wochen ohne Referenz bleiben unbekannt.
2. Vollständige/teilweise/ausgefallene Sessions, Modulwechsel und spontanes Lernen
   erfassen und korrigieren. Ist-Zeit, offene Rückmeldungen, ursprüngliche Lernziele,
   Verständnis und Korrekturhistorie müssen getrennt und ohne Doppelzählung erscheinen.
3. Begrenzten Rückstand vorschlagen lassen, verwerfen, dann bestätigen und die Folgewoche
   planen. Einstellungen bleiben gleich, Zusatzzeit zählt nur einmal. Erneutes Öffnen,
   F5 und erneute Planung dürfen keine weitere Übertragung erzeugen.
4. Knappe Zeit, Abwesenheit, geschützte Termine und zwei Tabs testen. Veraltete Vorschläge
   sowie simulierte Speicherfehler dürfen weder Kalender noch Historie teilweise ändern.
5. Wochen-/Jahreswechsel und Europe/Berlin-Sommerzeit, Smartphone, Hell-/Dunkelmodus
   und Tastaturbedienung prüfen. Genaue Intervalle an Zeitzonengrenzen dürfen zwischen
   benachbarten Wochen keine doppelte Lernzeit erzeugen.

Tests verwenden reine Funktionen, reale Repository-/Store-/Service-Abläufe mit
Speicherdoubles und serverseitiges React-Rendering. Ein interaktiver Browsertest
wird dadurch nicht ersetzt.
