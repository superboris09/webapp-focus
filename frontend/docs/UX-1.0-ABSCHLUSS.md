# UX 1.0 – Benutzerführung abschließen

Ausgangspunkt: `batu`, `ed9859f`, vorhandene uncommittete Änderungen aus UX 1.0E werden erhalten.

## Befunde und Plan
Die Fortschrittsseite bündelt noch Übersicht, offene Einheiten, Rückblick, Empfehlungen und Historie. Fünferlisten ändern daran wenig; Modulstatistiken und Korrekturversionen liegen hinter mehreren aufeinanderfolgenden Aufklappschritten. Rückmeldungen erfordern für jede Einheit erneut die Auswahl einer Zeile. In der Historie wird derselbe Datensatz für jede Fassung vollständig wiederholt.

Umsetzung: vier eindeutig benannte Fortschrittsansichten (Übersicht, Rückmeldungen, Wochenrückblick, Lernhistorie); Einzelbearbeitung einer stabilen Rückmeldewarteschlange mit Zurück/Überspringen und explizitem Speichern; direkte Korrektur in der Historienliste, kompakte Revisionsunterschiede und separat zugängliche vollständige Originaldaten. Bestehendes SessionForm und Service einschließlich Konflikt-/Revisionsprüfung bleiben die Schreibgrenze. Unbestätigte Formulare bleiben beim Wechsel innerhalb des Durchgangs im Arbeitsspeicher erhalten. Keine Änderungen an fachlichen Berechnungen, Repositories oder Speicherformaten.

Weitere gezielte Korrekturen: Singular/Plural im Kalender, vollständig lesbare Namen in der Listenansicht/den Details, Abstand zwischen Heute-Hinweis und Link sowie weniger Verschachtelung bei Lernzeiteinstellungen. Focus-Themes, große Bedienelemente, Fokus und mobile Darstellung bleiben erhalten.

## Ergebnis und kürzere Bedienwege

- **Fortschritt:** Vier direkt verlinkbare Ansichten über `?view=overview|feedback|review|history`. Die Übersicht zeigt bestehende Ist-Minuten, dokumentierte Ziele, offene Rückmeldungen und eine Hauptaktion. Rückblick, Empfehlungen und Historie verlängern diese Seite nicht mehr. Es entstehen keine neuen Fortschrittsprozente oder Zielwerte.
- **Rückmeldungen:** Ein Einstieg öffnet einen Durchgang mit einer sichtbaren Einheit und Positionsanzeige. Nach ausdrücklichem Speichern folgt die nächste Einheit. Gegenüber der bisherigen Liste entfällt für jede weitere Einheit das erneute Öffnen ihrer Rückmeldung. Zurück und Überspringen bleiben erreichbar. Überspringen erzeugt keine Session. Innerhalb des Durchgangs bleiben ungespeicherte Formulare im Arbeitsspeicher erhalten.
- **Eingaben:** Modul und geplante Angaben kommen weiterhin aus der Originaleinheit. Bekannte, unveränderte Zuordnungen werden weniger ausführlich wiederholt. Tatsächliche Minuten bleiben ausdrücklich einzugeben; „Nicht gelernt“ verwendet die bestehende Null-Minuten-Regel. Notizen und Verständnis bleiben optional. Alle vier Ergebnisse werden weiterhin unterstützt.
- **Historie:** Datum, Modul, Ergebnis und tatsächliche Minuten sind direkt sichtbar. „Rückmeldung korrigieren“ ist unmittelbar pro Zeile erreichbar; das vorherige Öffnen des Eintrags entfällt. Ein ausgewählter Detailbereich zeigt Änderungen zwischen Fassungen statt ständig vollständiger Wiederholungen. Vollständige Originalfassungen einschließlich Auditinformationen bleiben einzeln zugänglich.
- **Wochenrückblick:** Eine Modulauswahl zeigt jeweils einen vollständigen Modulbericht ohne verschachtelte Modulakkordeons. Referenzziele, Rückstandsempfehlungen, Vorschau und ausdrückliche Bestätigung bleiben erhalten.
- **Heute/Kalender:** Offene Rückmeldungen führen direkt zum Durchgang. Historische Kalender führen direkt zum Wochenrückblick. Hinweis und Link haben sichtbaren Abstand. Kalenderzählungen verwenden korrekten Singular/Plural. Vollständige Modulnamen bleiben in Details/Listen und zugänglichen Beschriftungen erhalten; auf Desktop werden sie zusätzlich bei Hover/Tastaturfokus ausgeklappt.
- **Planungseinstellungen:** Bevorzugte Lernzeiten erscheinen direkt beim ausgewählten Tag; ein zusätzlicher Aufklappschritt pro Tag entfällt. Keine Vorgaben werden ungefragt geändert.
- **Module:** Die bereits vorhandenen UX-1.0E-Vereinfachungen und Datenfehleranzeigen bleiben erhalten. Nach Prüfung kein zusätzlicher Umbau erforderlich.

Die Klickreduktionen sind aus den sichtbaren Bedienelementen abgeleitet, keine gemessene Nutzerstudie. Ein Ergebnis wird weiterhin ausdrücklich gespeichert; es gibt keine automatische Sammelbestätigung.

## Geänderte Dateien dieses Abschlusses

Alle folgenden Pfade liegen unter `frontend/src/timetable/`:

- Navigation/Übersicht: `ProgressPage.tsx`, `review/progressNavigation.ts`, `review/WeeklyReview.tsx`.
- Rückblick: `review/WeeklyReviewPanel.tsx`, `review/ReviewModuleDetails.tsx`.
- Rückmeldungen: `sessions/FeedbackFlow.tsx`, `sessions/feedbackFlowState.ts`, Präsentationsoptionen in `sessions/SessionForm.tsx`.
- Historie: `sessions/SessionHistory.tsx`, `sessions/SessionHistoryDetails.tsx`, `sessions/sessionChanges.ts`.
- Weitere Ansichten: `TodayPage.tsx`, `learning-blocks/WeekCalendar.tsx`, `planning/WeeklyProfileForm.tsx`, `planning/TimetableWorkspace.tsx`, `planning/adaptive/AdaptivePanel.tsx`, `ui/countLabel.ts`, `timetable.css`.
- Tests: `ProgressPage.test.ts`, `sessions/feedbackFlow.test.ts`, `sessions/feedbackFlowState.test.ts`, `sessions/sessionChanges.test.ts`, `sessions/sessionUI.test.ts`, `review/compactProgress.test.ts`, `learning-blocks/learningBlockViews.test.ts`, `ui/countLabel.test.ts`.

Die übrigen bereits uncommitteten UX-1.0E-Dateien bleiben Teil des Arbeitsstands; siehe `UX-1.0E.md`. Insbesondere `ProgressSummary`, kompakte Listen und bestehende Fehleranzeigen werden weiterverwendet.

## Unveränderte fachliche Grenzen

Backend, Authentifizierung, Datenbank, Planungs-Engine, Prioritätsregeln, Berechnungen, Repositories, Datenmodelle und V3-Speicherformate wurden nicht geändert. Keine Migration, keine neuen Pakete und keine Löschung von Nutzerdaten oder Originalrevisionen. Der bestehende Session-Service mit Validierung, Revisionsprüfung, Doppelanrechnungsschutz und Speicherfehlerbehandlung bleibt die Schreibgrenze. Die normale und adaptive Planung bleiben Vorschauen bis zur ausdrücklichen Bestätigung. Die neue Ablaufsteuerung ist ausschließlich flüchtiger Oberflächenzustand; Revisionsvergleiche lesen Originaldaten.

## Prüfung am 27.11.2026

- Vollständige bestehende und ergänzte Suite: **807 Tests erfolgreich**, davon 48 Node-Tests und 759 Vitest-Tests in 58 Dateien.
- Zusätzliche Absicherung: getrennte Fortschrittsansichten; Rückmeldereihenfolge, Zurück und Überspringen ohne Schreiben; alle vier Ergebnisse über den echten Session-Service; tatsächliche Minuten; idempotenter Wiederholversuch und Speicherfehler; V3-Neuladen; unveränderte Lernblöcke; Korrekturen, Revisionsunterschiede und Original-Auditdaten; Singular/Plural und vollständige Kalenderbeschriftungen.
- `npm.cmd run build --prefix frontend`: TypeScript und Vite erfolgreich. Bestehende Warnung für einen großen Three.js-Chunk bleibt.
- `node frontend/scripts/check-learning-bundle.mjs`: erfolgreich, Präsentation weiterhin dynamisch geladen.
- `git diff --check`: erfolgreich; Git meldet lediglich die bestehenden Windows-Zeilenendenhinweise.
- Branch **batu**, Ausgangscommit `ed9859f`. Vorhandene uncommittete Änderungen erhalten, neue Änderungen uncommittet. Kein Commit, Push oder Merge.

## Offene UX-Prüfung und Grenzen

Keine interaktive Browserabnahme durchgeführt. Komponenten-/Renderingtests, Ablaufzustandstests und echte Service-/Persistenztests ersetzen keine vollständige Tastatur- oder Smartphone-Prüfung. Im Browser sind insbesondere Fokuswechsel beim Speichern/Zurückgehen, lange Modulnamen im Kalender, beide Themes und ein längerer Rückmeldedurchgang zu prüfen.

Ungespeicherte Entwürfe bleiben nur innerhalb des geöffneten Durchgangs erhalten; ein Seitenwechsel oder Neuladen verwirft sie wie bisher. Bei zwischenzeitlich geänderten Lerndaten kann die bestehende Revisionsprüfung ein erneutes Prüfen/Neuladen verlangen. Sie wird zur Verringerung von Eingabeaufwand nicht umgangen. Vollständige Auditinformationen bleiben bewusst umfangreich, erscheinen aber erst nach gezielter Auswahl.
