# Sichere Übernahme eines Wochenplans – Phase 2A.4

Nur der ausdrückliche Klick auf „Wochenplan übernehmen“ startet die Speicherung.
Erstellen, Bearbeiten, Entfernen, Verwerfen und Neuerstellen einer Vorschau bleiben
flüchtig und schreiben weiterhin keine Lernblöcke. Herkunft ist kein Erledigungsstatus.

## Ablauf und Schichten

1. Der Vorschlagsprovider sperrt einen zweiten Klick synchron über eine Referenz
   und zeigt den Speicherzustand. Ein geöffneter Vorschlagseditor muss zuerst
   angewendet oder abgebrochen werden. Eine leere/veraltete Vorschau ist nicht übernehmbar.
2. `LearningBlockStore.acceptPlan` erfasst eine eigene Kopie und reiht die Operation
   in dieselbe Warteschlange wie manuelles Erstellen, Bearbeiten, Löschen und Laden ein.
3. `LearningBlockService` delegiert die Fachprüfung an `acceptPreview` in
   `acceptance.ts`. Vorschlags-IDs und Eingaben werden normalisiert; ein SHA-256-
   Fingerabdruck identifiziert die konkrete Anfrage einschließlich Ausgangsdaten,
   Bearbeitungsrevision, Zielwoche, Regeln und Vorschlagsinhalten.
4. Eine schon vorhandene passende Übernahmequittung wird ohne Schreiboperation
   zurückgegeben. Derselbe Plan mit anderem Inhalt wird abgewiesen.
5. `LocalAcceptanceDataReader` liest die drei relevanten localStorage-Dokumente neu
   und hält ihre Rohwerte fest. Die vorhandenen Repository-Adapter/Validatoren
   parsen genau diese Werte über einen ausschließlich lesenden Speicherzugang.
   Es wird nicht auf möglicherweise veraltete React-Store-Daten vertraut.
6. Planungsrevision und vollständiger kanonischer Ausgangsdatenvergleich müssen
   zur Vorschau passen. `validatePlan` prüft mit explizitem aktuellem Zeitpunkt
   Modulreferenzen, Woche, Prüfungsschluss, Abwesenheiten, feste Termine, Pausen,
   Zeitkonflikte, Blockdauer, Bedarf, Tages-/Wochenlimits und Modulanzahl.
7. `LocalStorageLearningBlockRepository.acceptPlan` liest den Bestand erneut,
   vergleicht ihn mit dem geprüften Bestand und erstellt alle neuen Datensätze und
   die Quittung zunächst nur im Arbeitsspeicher. Es validiert IDs und sämtliche
   Überschneidungen nochmals. Es ruft niemals einzelne `create()`-Operationen auf.
8. Der gesamte neue Bestand wird serialisiert. Direkt danach laufen die letzten
   Quellen-/Regel-/Uhrzeitprüfungen synchron. Danach erfolgt genau ein `setItem`
   für `focus.demo.learningBlocks`, ohne dazwischen liegendes `await`.
9. Erst nach erfolgreichem Schreiben erhält der gemeinsame Store den vollständigen
   Bestand. Die Vorschau wird geschlossen und eine Erfolgsmeldung angezeigt.

Bei jedem Fehler vor oder während `setItem` gibt es keinen teilweise gespeicherten
Plan. Der letzte Storebestand und die Vorschau bleiben erhalten. Ein ausschließlich
lesender Wiederladeversuch aktualisiert nach Fehlern die Store-Zustände, soweit die
Daten lesbar sind. Er ersetzt beschädigte Dokumente niemals durch leere Daten.

## Speicherformat und Herkunft

```ts
{
  version: 2,
  blocks: LearningBlock[],
  acceptedPlans: PlanAcceptanceReceipt[]
}
```

V1-Daten werden weiterhin gelesen. Alte Blöcke erhalten ausschließlich im
Arbeitsspeicher `source: 'manual'`. Alle bisherigen IDs, Modulzuordnungen, Tage,
Uhrzeiten, Lernziele und Zeitstempel bleiben erhalten. Lesen, Engine-Aufrufe und
Vorschauen lösen keine Migration aus. Erst eine erfolgreiche Schreiboperation
(auch eine bewusste manuelle Änderung) schreibt V2 in denselben Schlüssel.

Neue manuelle Blöcke erhalten `source: 'manual'`. Übernommene Planungsblöcke erhalten
`source: 'planner'`, `planId`, `proposalBlockId` und `acceptedAt`. `acceptedAt` ist
zugleich ihr ursprünglicher `createdAt`-Zeitstempel. Manuelle Bearbeitung erhält
Herkunft, Identitäten und Annahmezeit, aktualisiert aber weiterhin `updatedAt`.
Der Kalender kennzeichnet diese Einträge als „Gespeichert – aus Wochenplan“.

V2 verlangt ein gültiges `acceptedPlans`-Array. Quittungen enthalten Plan-ID,
Anfragefingerabdruck, Annahmezeit sowie zugeordnete Lernblock- und Vorschlags-IDs.
Vorhandene Planungsblöcke müssen zu ihren Quittungen passen. Beschädigte, doppelte,
überlappende, unbekannt versionierte oder widersprüchliche Daten blockieren das
Lesen und weitere Schreibversuche. Es gibt keinen stillen Reparatur-/Resetpfad.
Modul- und Planungseinstellungsschlüssel werden durch die Annahme nicht geschrieben.

## Idempotenz

Die Quittung wird atomar zusammen mit allen Blöcken gespeichert. Ein erneuter
Aufruf mit gleicher Plan-ID und gleichem Fingerabdruck ist ein lesender Erfolg,
auch nach späterem Bearbeiten oder Löschen von Blöcken oder nach Ablauf der Zeit.
Gelöschte Blöcke werden dabei nicht wiederhergestellt. Quittungen und ihre reservierten
Block-IDs bleiben deshalb auch nach manuellem Löschen erhalten. Ein erneuter Aufruf
mit derselben Plan-ID und geändertem Inhalt wird abgewiesen.

Die Store-Warteschlange serialisiert Bestätigungen innerhalb derselben Instanz.
Während asynchroner Prüfungen kann eine andere Instanz denselben Plan übernehmen;
eine danach gefundene passende Quittung wird ebenfalls ohne zusätzliches Schreiben
zurückgegeben. Eine neue automatische Planung sieht die übernommenen Blöcke als
vorhandene Lernzeit und schlägt den dadurch bereits gedeckten Bedarf nicht erneut vor.

## Ausdrückliche Grenzen von localStorage

**Ein einziges `setItem` ist keine vollständige Transaktion zwischen Tabs.**
Das gemeinsame Schreiben verhindert eine Teilübernahme innerhalb dieses Aufrufs.
Es garantiert weder Compare-and-swap noch Sperren über mehrere Browser-Tabs oder
eine atomare Transaktion über Modul-, Profil- und Lernblockschlüssel. Rohwertvergleiche,
Revisionen, erneute Prüfungen und `storage`-Ereignisse erkennen viele Änderungen;
ein anderer Tab kann trotzdem nach der letzten Prüfung gleichzeitig schreiben.
Verlorene Änderungen in diesem verbleibenden Zeitfenster werden nicht ausgeschlossen.

Idempotenz gilt auf Basis des erhaltenen Übernahmeprotokolls. Bei tatsächlichen
Schreibrennen zwischen Tabs besteht keine stärkere Garantie. Die Quittungen werden
nicht automatisch gelöscht oder gekürzt; viele Übernahmen können langfristig die
lokale Speicherquote belasten. Ein Speicherfehler lässt den vorherigen Bestand bestehen.
Es gibt weiterhin keine Kontozuordnung oder Synchronisierung.

Ein späterer API-Adapter kann `AcceptanceDataReader` ersetzen. Der Batch enthält
erwartete Ausgangsdaten-/Planungsrevisionen, den erwarteten Lernblockbestand und
die Idempotenzkennung. Der Server muss diese Vorbedingungen und die fachliche
Validierung in einer echten Datenbanktransaktion durchsetzen und IDs/Zeiten prüfen.
Der lokale synchrone `beforeCommit`-Hook ersetzt keine solche Servertransaktion.

## Tests und manuelle Abnahme

Tests prüfen einzelne Commit-Vorgänge, Fehler in späteren Batch-Einträgen, Quota-
Fehler, parallele/wiederholte Bestätigungen, Änderung von Quellen direkt vor dem
Commit, Zeitablauf, Metadatenerhalt, Löschen ohne Wiederherstellung, V1/V2-Migration,
beschädigte Quittungen und schreibfreie Vorschauaktionen. Kalender- und Formular-
Rendering werden mit den vorhandenen React-Serverrendering-Tests geprüft.

Im Browser zusätzlich testen: erzeugen → bearbeiten/anwenden → übernehmen → neu
laden; schnelle Doppelklicks; Herkunft nach manueller Bearbeitung; gespeicherte
manuelle Blöcke erhalten; Änderungen in einem zweiten Tab; alte V1-Daten beim
ersten erfolgreichen Speichern; Hell-/Dunkelmodus und mobile Kalendernavigation.
