# Gemeinsame Lernaktivitäten (Phase 2B.1B)

`focus.demo.learningBlocks` enthält ab dem ersten erfolgreichen Schreibvorgang
ein vollständiges V3-Dokument. Module und Planungseinstellungen behalten ihre
bisherigen Schlüssel. Lesen von V1/V2 erzeugt nur eine Darstellung im Arbeitsspeicher
mit Dokumentrevision 0; es schreibt nichts und erfindet keine Session-Ergebnisse.
Ein gespeichertes V3-Dokument beginnt mit Revision 1.

## Zugriff

- `LocalStorageLearningActivityRepository` ist die gemeinsame Schreibgrenze.
  Jeder Schreibvorgang liest erneut, prüft die Revision, validiert den vollständigen
  Folgezustand und schreibt ihn mit genau einem `setItem`. Erst danach wird der
  bestätigte Zustand veröffentlicht. Unbekannte Versionen oder beschädigte Daten
  blockieren weitere Schreibvorgänge. Eine fehlgeschlagene Migration verändert
  die bisherigen Speicherbytes nicht.
- `LocalStorageLearningBlockRepository` ist eine kompatible Fassade. Er erhält
  ein gemeinsames Repository über `activityRepository`; `activityStore` liefert
  dessen einzige Warteschlange. Lernblock-Service und -Store behalten ihre APIs.
  Der bisherige Fallback für injizierte Repository-Adapter bleibt erhalten.
- `LearningBlockProvider` stellt über `LearningActivityContext` genau denselben
  Store bereit. Für Sessions niemals einen zweiten Default-Store im Provider
  anlegen. `useLearningActivities()` liefert Zustand, Fehler, Lade-/Speicherstatus,
  Revision und Store. `StudySessionService(store)` verwendet diese Warteschlange.
- `StudySessionService.record(command, expectedActivityRevision)` erfasst sowohl
  neue geplante/spontane Sessions als auch Korrekturen. Der Aufrufer erzeugt und
  behält Session-, Aktions- und Lernanteil-IDs sowie Zeitstempel. Bei Wiederholung
  dieselbe Aktion unverändert übergeben. `get`, `list` und `history` laden den
  gemeinsamen aktuellen Zustand; `archiveBlock(id, revision)` liegt am Store.
- Neue Modulreferenzen werden gegen das Modulrepository geprüft. Bereits
  gespeicherte verwaiste Referenzen bleiben lesbar und korrigierbar. Tests und
  spätere API-Adapter können Modulkatalog und Uhr injizieren.

## Historie und Idempotenz

`sessions` enthält ausschließlich die aktuelle wirksame Revision jeder Session.
Nur diese Liste darf in die Lernzeitberechnung eingehen. `sessionHistory` ist ein
Auditprotokoll, keine zusätzliche Lernzeitquelle. Zu jeder erfolgreichen Aktion
gehören eine Quittung und ein Historieneintrag in derselben Dokumentänderung.
Die V3-Validierung spielt die Historie mit der reinen 2B.1A-Commandlogik nach und
vergleicht wirksame Sessions und Quittungen. Alte identische Aktionen sind auch
nach Korrekturen erfolgreiche Wiederholungen ohne Schreiboperation oder Rücknahme.
Eine Aktions-ID mit anderem Inhalt sowie veraltete Session-/Dokumentrevisionen
werden abgelehnt. Konflikte erfordern Neuladen und erneute Prüfung der Eingaben.

Session-Ergebnis und Blockherkunft bleiben unabhängig. Der ursprüngliche
Session-Snapshot bleibt bei Kalenderänderungen erhalten. Die bestehende
Löschfunktion entfernt den aktiven Block und archiviert ihn mit Grund `deleted`;
explizite Archivierung verwendet `archived`. Sessions, Planquittungen und reservierte
Block-IDs bleiben erhalten. Wiederholte Planübernahmen erzeugen keine Duplikate
und stellen entfernte Blöcke nicht wieder her. Planvorschauen berücksichtigen
jetzt auch die Dokumentrevision, sodass Session-Änderungen sie invalidieren.

`weeklyGoalSnapshots` bereitet persistierte Wochenziele vor. `minutes: null`
bedeutet unbekannt, `0` ein explizites Nullziel. Es gibt noch keinen automatischen
Snapshot- oder Auswertungsablauf.

## Grenzen und nächste Phase

Die Warteschlange serialisiert Operationen innerhalb des gemeinsam verwendeten
Stores. Vor jedem Commit werden Revision und unveränderte Speicherbytes geprüft;
der vorhandene Storage-Event-Mechanismus lädt auch Sessions mit demselben Schlüssel
neu. **localStorage bietet keine atomare Compare-and-swap-Operation zwischen Tabs**:
ein verbleibendes Rennen zwischen letzter Prüfung und Schreiben lässt sich damit
nicht vollständig verhindern. Ein zukünftiges Backend muss Revisionsprüfung,
Idempotenz und Schreiben serverseitig in einer Transaktion durchführen.

Historie, Archive und Quittungen wachsen ohne automatische Bereinigung. Beim
Quota-Fehler bleiben gespeicherter und angezeigter Zustand bestehen. Das vollständige
Validieren einschließlich Historienwiedergabe ist bewusst konservativ; bei großen
Datenmengen ist später eine serverseitige Speicherung sinnvoll. Reine Minutenangaben
ohne konkrete Start-/Endzeit erlauben keinen sicheren zeitlichen Duplikatvergleich
zwischen unabhängig erfassten spontanen Sessions (bestehende 2B.1A-Regel).

Phase 2B.1C kann die Status-/Lernanteil-Eingabe und Historienansicht an diesen
gemeinsamen Kontext anschließen. Benötigt werden verständliche Korrektur- und
Konfliktdialoge, stabile IDs bei Wiederholung und eine klare Anzeige tatsächlicher
gegenüber geplanter Lernzeit. Adaptive Planung und neue UI sind hier nicht enthalten.
