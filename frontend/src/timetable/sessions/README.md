# Fachliche Session-Grundlage – Phase 2B.1A

Nur neue Modelle, reine Validierung, Status-/Zeitberechnung und revisionsgesicherte
Aktionen. Keine UI, Stores, Repositories, V3-Migration oder adaptive Umplanung.
Die vorhandene Wochenplan-Engine wird in dieser Phase noch nicht umgestellt.

## Modelle und Bedeutung

`StudySession` trennt geplante Sessions mit ursprünglichem `PlannedSessionSnapshot`
von spontanem Lernen ohne Termin. Geplante Ergebnisse sind `completed`, `partial`,
`skipped` und `changed`. Ohne Session-Datensatz bleibt ein Termin geplant, laufend
oder nach seinem Ende „Rückmeldung offen“. Ein verstrichener Termin ist kein Beweis
für Erledigung oder Ausfall. Die Herkunft `manual`/`planner` gehört weiterhin nur
zum bestehenden Lernblock und wird durch diese Fachlogik nicht verändert.

`completed` und `partial` sind ausdrückliche Zielbewertungen, keine Zeitquoten.
Beide benötigen positive tatsächliche Lernzeit am ursprünglichen Modul. `skipped`
enthält keine Lernanteile. `changed` enthält ausschließlich Lernanteile anderer
Module. Gemischtes Lernen ist über mehrere Anteile mit `partial`/`completed`
möglich. Spontane Sessions benötigen Lernleistung und besitzen kein Planergebnis.

`StudyAllocation` ist die einzige Quelle tatsächlicher Minuten und trägt eine
stabile UUID, tatsächliche Modul-ID, Lerntag, Zeitzone und ganzzahlige positive
Minuten. Fehlende Rückmeldung erzeugt keinen Anteil mit erfundenen 0 Minuten.
Ausfälle haben ausdrücklich eine leere Liste. Mehrarbeit ist erlaubt und wird
nicht auf die geplante Dauer oder persönliche Limits gekürzt.

Optionale genaue Zeiten sind gemeinsam anzugebende ISO-UTC-Zeitpunkte. Ihre echte
verstrichene Dauer muss zu den Minuten passen. Halb offene Intervalle dürfen
angrenzen, aber nicht überlappen – auch nicht bei unterschiedlichen Modul- oder
Zeitzonenangaben. Intervalle über Mitternacht werden vorab in lokale Tagesanteile
aufgeteilt; ein Ende genau um Mitternacht ist zulässig. Minuten ohne genaue Zeiten
können nicht zuverlässig auf zeitliche Doppelbuchungen geprüft werden.

Der erfasste Lerntag und seine Zeitzone bleiben historisch erhalten. Die Bilanz
ordnet Ist-Leistung diesem Tag zu, auch wenn die Profilzeitzone später geändert
wird. Es erfolgt keine stille Umrechnung ungenauer Tagesangaben in eine andere
Kalenderwoche. Genau bekannte Intervalle berücksichtigen Sommerzeit nach UTC-Dauer.

`SessionFeedback` enthält optionale Verständnisskala (1–5), Notiz und explizite
Selbsteinschätzung des Modulfortschritts. Modulprozentwerte gehören zum eindeutig
zugeordneten Lernanteil; auf Session-Ebene bleiben sie null. Verständnis ist keine
Leistungsminute. Kein Feedback ändert globale Modulwerte oder Gesamtrestaufwand.
Unbekannte optionale Werte werden als null normalisiert; 0 Prozent bleiben 0.
Aufgaben-/Materialreferenzen sind optional, es gibt keine KI-Auswertung.

## Reine Aktionen und Revisionen

`applySessionCommand` erhält Zustand, Aktion und expliziten Planungszeitpunkt und
liefert einen neuen Zustand zurück. Es generiert keine IDs oder Zeitstempel und
schreibt keine Daten. Revision 1 erstellt eine Session; eine Korrektur verlangt die
aktuelle Ausgangsrevision und genau deren Nachfolger. ID, ursprünglicher Termin
und Erstellungszeit bleiben erhalten. Aktionsquittungen erkennen exakte Wiederholungen;
geänderter Inhalt unter gleicher Aktions-ID wird abgewiesen. Eine alte Wiederholung
setzt spätere Korrekturen nicht zurück. Nur die aktuelle Session-Version zählt.

Die zentrale Sammlung validiert eindeutige Session-, Aktions- und Lernanteil-IDs
und höchstens eine wirksame Rückmeldung pro Termin. Ein optional übergebener
Modulkatalog prüft neue tatsächliche Modulreferenzen ohne Repositoryzugriff;
bestehende verwaiste Referenzen können bei Korrekturen erhalten bleiben.
Manuell doppelt neu erfasste reine Minutenangaben sind ohne genaue Zeiten oder
gemeinsame Aktions-ID nicht immer als dieselbe reale Lernleistung erkennbar.

## Zeitbilanz

`planning/engine/accounting.ts` enthält `calculateLearningTime`:

- `confirmedActualMinutes`: ausschließlich tatsächliche Lernanteile der Woche.
- `futureReservedMinutes`: noch bevorstehende Zeit ohne abgeschlossene Rückmeldung.
- `pastUnreportedMinutes`: verstrichene Zeit ohne Rückmeldung, keine Ist-Leistung.
- `openWeeklyGoalMinutes = max(0, Ziel - Ist)`.
- `additionalPlanningMinutes = max(0, Ziel - Ist - zukünftige Reservierungen)`.
- `conservativeLoadMinutes = Ist + Reservierungen + unbekannte vergangene Zeit`.

Bei laufenden Terminen wird am ausdrücklich übergebenen Zeitpunkt geteilt. Dadurch
können Reservierungen anteilige Minuten enthalten; es wird nicht still aufgerundet.
Bei mehrdeutigen geplanten Uhrzeiten wird konservativ die Hülle möglicher Zeiten
verwendet und eine Warnung geliefert. Persönliche Limits werden hier noch nicht
angewandt und es werden keine neuen Termine erzeugt.

Zu einem gemeldeten Block wird niemals zusätzlich dessen geplante Dauer gerechnet.
Bei Modulwechseln gehört das Ergebnis zum ursprünglichen Modul, tatsächliche Zeit
aber zum tatsächlich gelernten Modul. Ist-Tage und ursprüngliche Terminwoche können
abweichen. Entfernte Termine verlieren ihre Lernleistung nicht: Session und
ursprünglicher Snapshot bleiben für die reine Bilanz eigenständige Daten.

## Nächster Schritt 2B.1B

V3-Dokument, gemeinsames Repository und Schreibwarteschlange müssen Sessions und
Quittungen dauerhaft, revisionsgesichert und mit vorhandenen Blöcken speichern.
Altdaten erhalten keine erfundenen Rückmeldungen. Historische Korrekturen gehören
in eine getrennte Audit-Historie und dürfen nicht als weitere wirksame Sessions
an die Bilanz übergeben werden. Referenzschutz, Archivierung, Quittungswachstum
und Tab-Schreibrennen sind dort zu bearbeiten. Idempotenz dieser reinen Funktionen
ist noch keine Transaktionsgarantie zwischen Tabs.
