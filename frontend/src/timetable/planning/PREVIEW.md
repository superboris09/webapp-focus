# Wochenplan-Vorschau – Phase 2A.3

## Gemeinsamer Zustand

`TimetableLayout` besitzt genau einen `WeeklyPlanningProvider`, einen
`LearningBlockProvider` und einen `WeeklyPlanPreviewProvider`. Die Wochenauswahl
und der Vorschlag liegen ausschließlich im React-Zustand des Vorschlagsproviders.
Sie bleiben beim Wechsel zu Einstellungen oder Modulunterseiten erhalten. Beim
Verlassen des Timetable-Bereichs oder Neuladen der App gehen Vorschläge verloren.
Die Vorschau besitzt keinen zusätzlichen localStorage-Schlüssel. Die ausdrückliche
Übernahme aus 2A.4 erweitert separat das bestehende Lernblockformat auf V2; siehe `ACCEPTANCE.md`.

`TimetableWorkspace` verbindet Vorschlagssteuerung, bestehendes Kalender-Raster,
Listenansicht und Vorschlagsdetails. Der Kalender wird im Timetable kontrolliert
mit derselben Woche betrieben. Sein eigenständiger Export bleibt für bisherige
Verwendungen kompatibel. Scrollpositionen bleiben weiterhin je Woche erhalten.

## Erstellung und Ausgangsdaten

`readPlanningSources` liest die drei vorhandenen Stores synchron in einem JS-Turn.
Unvollständig geladene Daten, laufende Operationen, Fehler, fehlendes Profil oder
fehlende Module blockieren die Erstellung. Fehlende Lernziele einzelner Module
werden dagegen von der Engine erklärt.

`createPreview` erzeugt eine abgelöste Kopie als historische Planungsgrundlage und
ruft das vorhandene `planWeek` mit Zielwoche und explizitem ISO-Zeitpunkt auf. Das
ist kein paralleler Live-Datenbestand: aktuelle Daten kommen weiterhin nur aus den
vorhandenen Stores. Planungsrevision und ein kanonischer vollständiger Vergleich
der Modul-, Lernblock- und Einstellungsdaten werden zur Aktualitätsprüfung festgehalten.
Die lokale Snapshot-Erfassung ist keine browserübergreifende Transaktion.

Eine Plan-ID wird bei bewusster Neuerstellung einmal erzeugt. Vorschlags-IDs
kommen aus der Engine und bleiben auch bei Bearbeitungen erhalten; nach einer
Zeitänderung ist ihr ursprünglicher Zeitanteil nur noch Teil ihrer Identität.
`previewRevision` zählt gültige Bearbeitungen. Ein Vorschlagsblock ergänzt das
Engine-Modell um ein optional nutzbares, anfänglich leeres Lernziel. Er wird niemals
als gespeicherter `LearningBlock` behandelt.

## Bearbeiten und Verwerfen

`LearningBlockFields` ist das gemeinsame Eingabefeld-Set für manuelle Blöcke und
Vorschläge. Nur das bestehende manuelle Formular kennt die persistenten
`create`-/`update`-Operationen. `ProposalBlockEditor` ruft ausschließlich den
flüchtigen Vorschlagsablauf auf.

`editPreviewBlock` normalisiert die Eingaben mit `normalizeBlock` und prüft den
gesamten Vorschlag mit `validatePlan`, einschließlich der aktuellen expliziten
Bearbeitungszeit. Ungültige Eingaben ändern keinen Vorschlagsblock und bleiben im
Formular sichtbar. Ein geändertes Datum muss innerhalb der Zielwoche liegen.
Auch Modulwechsel müssen zum noch offenen Bedarf des Zielmoduls passen.

`removePreviewBlock` entfernt ausschließlich einen vorgeschlagenen Block.
`summarizePlan` verwendet dieselben Bedarfs-, Prioritäts- und Engpassregeln wie die
Erstellung, ohne anschließend andere Blöcke neu zu verteilen. Offener Bedarf und
Hinweise werden neu berechnet; eine manuelle Lücke wird nicht fälschlich als
fehlgeschlagene automatische Heuristik erklärt. `discardPreview` verwirft nur den
flüchtigen Zustand. Neuerstellung ersetzt die bisherige Vorschau einschließlich
ihrer Änderungen.

Der Vorschlagsablauf erhält technisch nur die lesenden Store-Schnittstellen
`getSnapshot` und `reload`. Er besitzt keine persistenten Schreibmethoden.

## Aktualität und Kalender

- Änderungen an vorhandenen Stores machen den Vorschlag sofort veraltet.
- Die Invalidierung bleibt bestehen, auch wenn später der ursprüngliche Inhalt
  zurückkehrt. Eine Neuerstellung ist erforderlich.
- Relevante `storage`-Ereignisse und `localStorage.clear()` aus anderen Tabs
  invalidieren sofort und laden die drei vorhandenen Stores neu. Bei Lesefehlern
  bleiben letzte Daten und Vorschau erhalten, Bearbeitung/Erstellung bleiben gesperrt.
- Verstrichene Startzeiten und ein neuer lokaler Kalendertag invalidieren ebenfalls.
  Die Anzeige prüft alle 30 Sekunden; Bearbeitungen prüfen zusätzlich direkt den
  aktuellen Zeitpunkt. Gedrosselte Hintergrund-Timer können die Anzeige verzögern.
- Ein Vorschlag wird ausschließlich in seiner eigenen Zielwoche angezeigt.
  Beim Zurückwechseln bleibt er verfügbar, solange der Timetable geöffnet bleibt.
- Gespeicherte, feste und vorgeschlagene Einträge tragen explizite Textkennzeichnungen.
  Raster und mobile Listenansicht verwenden dieselben chronologisch sortierten
  Einträge. Überlappende Termine bekommen getrennte Rasterspalten, damit geschützte
  Termine auch bei alten Konflikten erreichbar bleiben.
- Veraltete Vorschläge bleiben sichtbar gekennzeichnet und sind nicht bearbeitbar.
  Der gesamte Vorschlag lässt sich weiterhin verwerfen. Nur aktuelle gültige Vorschläge
  können seit 2A.4 über die gesonderte ausdrückliche Bestätigung gespeichert werden.

## Tests und nächste Phase

Tests prüfen Vorschlagsfunktionen mit echten vorhandenen Stores und lokalen
Speicheradaptern. Spies weisen ausdrücklich nach, dass Erstellen, Bearbeiten,
Entfernen, Verwerfen und Neuerstellen weder `LearningBlockRepository.create`,
`update`, `remove` noch `storage.setItem` aufrufen. Hinzu kommen Kalender-/Formular-
Rendering, Wochenfilterung, Spaltenaufteilung, Konflikte, Limits, Fehler, stabile
IDs und externe Änderungen. Die UI-Tests verwenden wie die bisherigen Tests
statisches React-Rendering; Tastaturfokus und vollständige Klickabläufe sind manuell
im Browser zu prüfen.

2A.4 ergänzt diese erneute Prüfung und die atomare lokale Sammeloperation mit
Übernahmequittung. Der Vorschlagsablauf bleibt davon getrennt; nur der Bestätigungs-
Handler darf die schreibende Methode des Lernblock-Stores aufrufen. Das Verhalten
und die Grenzen gegenüber gleichzeitigen Tab-Schreibzugriffen stehen in `ACCEPTANCE.md`.
