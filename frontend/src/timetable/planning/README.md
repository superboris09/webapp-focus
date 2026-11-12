# Planungsgrundlagen, Einstellungen, Vorschau und Übernahme – Phase 2A

Dieser Bereich enthält Datenmodelle, Validierung, Repository, Service und einen
React-unabhängigen Store (2A.1A) sowie die Eingabeoberfläche (2A.1B). Die reine
Engine liegt unter `engine/` (2A.2); die flüchtige Wochenplan-Vorschau ist in
`PREVIEW.md` beschrieben (2A.3). Vorschläge schreiben keine Module oder Lernblöcke.
Die ausdrückliche sichere Übernahme und V1/V2-Kompatibilität stehen in `ACCEPTANCE.md` (2A.4).

## Zeit- und Verfügbarkeitsvertrag

- Daten sind lokale Kalendertage `YYYY-MM-DD` im Bereich 0001–9999; Uhrzeiten sind
  lokale Kalenderzeiten `HH:mm` von 00:00 bis 23:59 in der Profilzeitzone.
- Zeitintervalle gelten als `[Start, Ende)` und enden am selben Tag. Nachttermine
  müssen vorerst als getrennte Tagesintervalle erfasst werden. `24:00` ist nicht erlaubt.
- Alle sieben ISO-Wochentage (Montag=1) sind explizit vorhanden. Keine erlaubten
  Fenster und ein Limit von 0 Minuten bedeuten einen nicht lernbaren Tag.
- `allowedWindows` ist harte Verfügbarkeit. `preferredWindows` ist eine separate
  weiche Präferenz innerhalb der erlaubten Zeit. Präferenzen schaffen keine Zeit.
- Fenster einer Liste dürfen angrenzen, aber nicht überlappen. Sie werden sortiert.
  Tages- und Wochenlimits sind Obergrenzen, keine Zusage tatsächlich verfügbarer Zeit.
- `DayOverride` ersetzt die normale Lernverfügbarkeit des konkreten Tages.
  Verpflichtungen und Abwesenheiten bleiben separat erhalten und blockierend.
  Ihre Subtraktion erfolgt erst in der späteren Engine, niemals beim Speichern.
- Abwesenheitsgrenzen sind inklusive. `window=null` sperrt ganze Tage; ein Teilfenster
  sperrt an jedem Tag des Bereichs dieselbe Zeit. Unterschiedliche Randtage werden
  als getrennte Abwesenheiten erfasst. Überlappende Verpflichtungen/Abwesenheiten
  sind zulässig: Sie beschreiben reale Belegung und werden später vereinigt.
- Wöchentliche Serien haben optionale inklusive Gültigkeitsgrenzen. Ausnahmen
  referenzieren die ursprüngliche Instanz (`occurrenceDate`), auch bei Verschiebung.
  Pro Instanz ist genau eine Ausnahme erlaubt. Sie muss zur Serie passen.
  Beim Entfernen einer Serie müssen ihre Ausnahmen im selben Snapshot entfernt werden.
- Zeitstempel sind ISO-UTC-Instanten mit Millisekunden. Kalendertage und lokale
  Uhrzeiten werden nicht in UTC-Instanten umgewandelt. DST-Auflösung und Prüfungen
  nicht existierender lokaler Uhrzeiten gehören zur späteren zeitlichen Planung.

## Lernbedarf

- Dauern sind ganzzahlige Minuten, Fortschritt ist eine Zahl von 0 bis 100.
- Optionale fehlende Angaben werden zu `null` normalisiert. `null` bedeutet
  unbekannt, `0` bedeutet ausdrücklich null Minuten beziehungsweise null Prozent.
- Ein Wochenziel funktioniert ohne Restaufwand. Auch ausschließlich Fortschritt
  oder ein noch völlig unbekannter Bedarf sind gültig; es wird kein Bedarf erfunden.
- `estimateSource` und `estimateUpdatedAt` beschreiben ausschließlich den Restaufwand.
  Beide sind bei vorhandenem Restaufwand einschließlich 0 erforderlich; ohne
  Restaufwand müssen beide null sein. Eine Oberfläche setzt sie beim Aktualisieren
  einer Schätzung. Herkunft ist `user` oder `derived`.
- Fortschritt wird nicht vom Restaufwand abgezogen. Es gibt keine Umrechnung aus CP
  und keine automatische Reduktion durch geplante Lernzeit.
- Pro Modul ist ein Bedarfsdatensatz zulässig. Der Service prüft neue Modulreferenzen
  über eine injizierte, gegebenenfalls asynchrone Funktion. Bestehende verwaiste
  Referenzen bleiben nach einer Modullöschung erhalten und bearbeitbar.

## Speicherung und spätere UI-Anbindung

`LocalStoragePlanningRepository` verwendet ausschließlich
`focus.demo.planningSettings`, Format `{version: 1, revision, updatedAt, settings}`.
Ein fehlender Schlüssel ergibt Revision 0 mit leerem Profil und leeren Listen.
Laden schreibt nichts. Beschädigte Daten und unbekannte Versionen blockieren auch
weitere Schreibversuche, statt stillschweigend ersetzt zu werden.

`save(settings, expectedRevision)` ersetzt ausdrücklich den vollständigen Snapshot
mit einem einzigen `setItem`. Die Revision muss zur gelesenen Ausgangsbasis passen.
Fehlgeschlagene Schreiboperationen verändern den Store nicht. Es gibt keine
automatischen Migrationen, Löschungen oder Speicherung in anderen Schlüsseln.
Revisionen erkennen veraltete Bearbeitungen, bieten jedoch keine atomare
Compare-and-swap-Garantie zwischen Browser-Tabs; das muss später ein Backend leisten.

`PlanningService` kapselt Validierung und Modulreferenzprüfung. Die Existenzprüfung
muss in der späteren UI erst nach erfolgreichem Laden der Module erfolgen.
`PlanningStore` stellt `subscribe`, `getSnapshot`, `ensureLoaded`, `reload` und `save`
bereit. Er serialisiert Operationen, hält unveränderliche geladene Snapshots und
bewahrt Daten bei Fehlern. Ein Formular behält seine eigene Bearbeitungskopie und
deren Ausgangsrevision; nach einem Revisionskonflikt ist eine bewusste Prüfung nötig.

`WeeklyPlanningProvider` stellt innerhalb des Timetables einen gemeinsamen Store
und die Modulauflösung bereit. Die Oberfläche ist unter `/timetable/settings`
über „Planungseinstellungen“ erreichbar. Sie trennt Lernzeiten, Verpflichtungen
und Lernziele. `PlanningEditorSession` hält ausschließlich eine abgelöste
Bearbeitungskopie der bestehenden Modelle; nur der Speichern-Knopf schreibt über
den vorhandenen Store. Bereichswechsel fragen bei Änderungen nach. Fehler und
Revisionskonflikte erhalten Eingaben und Ausgangsrevision. „Gespeicherten Stand
neu laden“ verwirft Änderungen nur nach Bestätigung und erfolgreichem Laden.

Vorschlagswerte werden nur für ein noch fehlendes Profil angezeigt und nicht
automatisch gespeichert. Die Zeitzone wird aus dem Browser vorgeschlagen.
Vormittag/Nachmittag/Abend werden mit erlaubten Fenstern geschnitten und in den
vorhandenen `preferredWindows` gespeichert. Individuelle gespeicherte Präferenzen
bleiben bearbeitbar erhalten. Stunden werden an der UI-Grenze in Minuten umgerechnet.
Eine geänderte Restaufwandsschätzung erhält Herkunft `user` und einen ISO-Zeitstempel;
unveränderte Schätzungsmetadaten bleiben erhalten.

Zeiträume mit abweichenden Lernzeiten materialisieren reguläre Tagesausnahmen
(höchstens ein Jahr pro Aktion); bestehende Tagesausnahmen werden nicht überschrieben.
Es gibt kein zusätzliches Speicherformat. Entfernen einer Verpflichtung entfernt
deren Serienausnahmen nur in der Bearbeitungskopie bis zum ausdrücklichen Speichern.

Ungespeicherte Änderungen werden beim Schließen/Neuladen des Browserfensters und
bei gewöhnlichen Link-Klicks geschützt, soweit der Browser Dialoge zulässt.
Browser-Zurück/Vorwärts innerhalb der SPA wird vom vorhandenen `BrowserRouter`
nicht blockiert. Dafür wäre ein gesonderter Router-Umbau nötig.

Automatisierte UI-Prüfungen verwenden das vorhandene statische React-Rendering
sowie Tests der tatsächlichen Bearbeitungssitzung mit Store und Repository.
Visuelle Darstellung, Fokus und native Browserdialoge sind zusätzlich manuell zu prüfen.
