# Automatische Wochenplanung – Phase 2A.2

Reine TypeScript-Engine: keine React-, Repository-, Backend- oder Speicherzugriffe.
Sie verändert weder Eingaben noch vorhandene Termine. Ein `ProposedBlock` besitzt
eine `proposalId`, aber keine persistente Lernblock-ID oder Speicherzeitstempel.

## Einstieg und Ergebnis

```ts
import { planWeek } from './planWeek'
import { validatePlan } from './validatePlan'

const input = {
  weekOf: '2026-11-11', // beliebiger Tag der Zielwoche
  planningInstant: '2026-11-11T10:00:00.000Z', // ausdrücklich vorgegeben
  settings, // bestehendes PlanningSettings-Modell, gespeichertes Profil erforderlich
  modules, // bestehende StudyModule-Datensätze
  existingBlocks, // bestehende LearningBlock-Datensätze, einschließlich verwaister
}
const proposal = planWeek(input)
const violations = validatePlan(input, proposal.blocks)
```

Die Eingabe akzeptiert tief schreibgeschützte Objekte. Ungültige Einstellungen,
fehlendes Profil, doppelte Identitäten und nicht vollständig darstellbare Wochen
führen zu `PlanningInputError`. Fehlender Lernbedarf einzelner Module erzeugt
stattdessen strukturierte Warnungen. Keine Daten werden stillschweigend ersetzt.

`WeekPlan` enthält Montag/Sonntag, Profilzeitzone, Eingabezeitpunkt, Regelversion,
stabile Vorschlags-IDs, aufgelöste feste Termine, Modulübersichten, Prioritätsbeiträge,
Warnungen und Engpässe. Minutenbilanzen unterscheiden Bedarf, bereits geplante Zeit,
angerechnete Zeit, zusätzlich benötigte, vorgeschlagene und offene Minuten.

## Verfügbarkeit und Zeitkonvention

- Alle Kalenderintervalle sind halboffen `[Start, Ende)`. Nachbarn überschneiden
  sich nicht; Mindestpausen können direkt angrenzende Lernblöcke dennoch verbieten.
- Tagesausnahmen ersetzen die normalen Lernfenster, niemals Abwesenheiten oder
  Verpflichtungen. Überlappende Sperren werden vereinigt, nicht doppelt abgezogen.
- Serien werden anhand ihres ursprünglichen lokalen Datums aufgelöst. Absagen
  entfernen genau eine Instanz. Verschiebungen aus Nachbarwochen werden hereingeholt,
  verschobene Instanzen außerhalb der Zielwoche werden ausgelassen.
- Alle bestehenden Blöcke der Zielwoche zählen gegen Tages-/Wochenlimits und
  unterschiedliche Modulplätze; auch vergangene und verwaiste Blöcke. Widersprüche
  und Überlastungen werden gemeldet, aber nicht repariert. Auf überlasteten Tagen
  wird nichts ergänzt.
- Die Profilzeitzone bestimmt „heute“. Sekunden/Millisekunden im Planungszeitpunkt
  werden für neue Startzeiten auf die nächste volle lokale Minute aufgerundet.
  Vergangene Zeit erhält keine neuen Blöcke.
- `clock.ts` prüft mögliche UTC-Realisierungen lokaler Minuten mit `Intl`. Nicht
  existierende oder mehrdeutige Minuten sowie Blöcke über einen Offsetwechsel
  werden konservativ ausgeschlossen und als Zeitumstellung gemeldet. Eine normale
  Vorlesung um 09:00 bleibt trotz Sommerzeit um 09:00.
- Pausen zu bestehenden und neuen Lerneinheiten werden in tatsächlicher verstrichener
  Zeit geprüft, auch über Mitternacht und Zielwochengrenzen hinweg. Bei mehrdeutigen
  alten Terminen schützt die Engine die Hülle aller möglichen Interpretationen.
- Tageszeiten bleiben wie in 2A.1 auf 00:00–23:59 und taggleiche Blöcke begrenzt.
  Pausen zählen nicht als Selbstlernzeit. Feste Verpflichtungen belegen Zeit,
  verbrauchen aber keine Selbstlernstunden oder Lernmodulplätze.

## Bedarf und Priorität

Ein ausdrücklich gesetztes Wochenziel hat Vorrang und funktioniert ohne Restaufwand
oder Prüfungsdatum. Bei bekanntem Restaufwand wird es auf diesen begrenzt, mit Hinweis.
Ohne Wochenziel wird bekannter Restaufwand durch die aufgerundete Anzahl verbleibender
Wochen geteilt. Die Berechnung beginnt beim späteren Datum aus „heute“ und Zielmontag.
Der angegebene Restaufwand gilt dabei unverändert als aktueller Eingabestand; es wird
kein zukünftiger Fortschritt unterstellt. Ohne Prüfung und Wochenziel bleibt die
Verteilung eines positiven Restaufwands unbekannt. Ein expliziter Restaufwand von 0
benötigt keine Schätzung zusätzlicher Stunden.

Vorhandene Blöcke der Zielwoche vor dem jeweiligen Prüfungstag werden auf den
Wochenbedarf angerechnet, auch wenn sie in der Vergangenheit liegen. Blöcke am/nach
der Prüfung bleiben geschützt und belegen weiterhin Budget, zählen aber nicht zur
Vorbereitung. Eine solche Anrechnung ist kein Erledigungsnachweis und reduziert
niemals gespeicherten Restaufwand. Fortschritt wird nicht nochmals verrechnet.
Am oder nach dem Prüfungstag entstehen keine neuen Blöcke für dieses Modul.

`rules.ts` zentralisiert die Version `2A.2-v1` und Gewichte:

| Faktor | Maximaler Beitrag |
| --- | ---: |
| Prüfungsnähe (innerhalb von 28 Tagen zunehmend) | 40 |
| Restaufwand / geschätzte verfügbare Zeit bis zur Prüfung | 30 |
| Schwierigkeit | 15 |
| Prüfungsversuch | 10 |
| CP | 5 |

Alle Beiträge sind begrenzt und werden einzeln erklärt. CP erzeugen keine Lernstunden.
Fehlender Restaufwand erzeugt keinen erfundenen Aufwandsdruck. Die Kapazitätsprognose
berücksichtigt für höchstens 366 Tage bekannte Termine, Abwesenheiten, Tagesausnahmen,
vorhandene Blöcke und Budgets. Weiter entfernte Zeit wird offengelegt anhand des
Wochenprofils hochgerechnet. Es ist eine optimistische Schätzung: neue Pausen,
Zeitumstellungen, Modulkonkurrenz und Packungsprobleme können sie reduzieren.
Andere Gewichte/Schwellen sind über `PlanningRules` möglich und erfordern eine
eigene Versionskennung. Diese Regeln sind nachvollziehbare Produktheuristiken,
keine empirisch validierte Vorhersage individuellen Lernerfolgs.

## Platzierung und Engpässe

Pro Runde erhält ein Modul einen Block. Seine Auswahlzahl lautet
`(Priorität + 1) / (1 + bereits vorgeschlagene Minuten / bevorzugte Blockdauer)`.
Sie senkt den relativen Vorrang nach jeder Vergabe. Anschließend wird ein passendes
Fenster nach Tagesauslastung, bereits an diesem Tag eingeplanter Modulzeit und
Präferenzabdeckung bewertet. Gleichstände lösen Datum, Uhrzeit und Modul-ID stabil
auf. Nach jeder Vergabe werden Freizeiten und Budgets neu berechnet.

Neue Blöcke sind mindestens so lang wie die minimale und höchstens so lang wie die
bevorzugte Dauer. Ein kleinerer letzter Block ist erlaubt; vermeidbare Reststücke
unter der Mindestdauer werden durch Kürzen des vorherigen Blocks vermieden.
Die Engine stoppt bei erfülltem Bedarf oder fehlender Platzierung, nicht erst bei
vollständiger Belegung des Kalenders. Stabile IDs enthalten Regelversion, Woche,
Modul, Datum und Zeiten. Es gibt keine Zufalls- oder versteckten Uhrzeitabfragen.

`capacityUpperBoundMinutes` ist eine optimistische Obergrenze aus freien Fenstern
und Restbudgets vor der Verteilung, ohne vollständiges Packungsproblem zu lösen.
Bedarf oberhalb dieser Grenze beweist fehlende Kapazität (`capacity`). Individuelle
Grenzen durch Prüfungsschluss, Modulplätze, kurze Fenster und Budgets können als
`constraints` bewiesen werden. Andernfalls lautet die Klassifikation ausdrücklich
`heuristic`: Es wird kein Beweis behauptet, dass eine andere Verteilung unmöglich sei.
`provenShortfallMinutes` beschreibt nur den nachgewiesenen Mindestfehlbetrag;
`unplannedMinutes` den tatsächlich offenen Bedarf. Beiträge verschiedener Engpässe
dürfen nicht summiert werden, da sie sich überlappen können. `causes` nennt die
konkret erkannten Randbedingungen, ohne alle als alleinige Ursache zu behaupten.

`validatePlan.ts` prüft jeden fertigen oder später bearbeiteten Vorschlag ohne die
Platzierungsheuristik: Identitäten, Modulbezüge, Zielwoche, Vergangenheit, Prüfung,
Verfügbarkeit, Pausen, Überschneidungen, Budgets, Modulanzahl und Bedarf. Ein intern
ungültiger Vorschlag wird von `planWeek` niemals als gültiges Ergebnis ausgegeben.

## Grenzen und Phase 2A.3

Keine Optimierungsgarantie; insbesondere werden einmal platzierte Vorschlagsblöcke
innerhalb desselben Laufs nicht durch Backtracking umgelegt. Sehr kleine Blockdauern
mit vielen Modulen erzeugen mehr Rechenarbeit. Zeitzonenergebnisse hängen wie alle
`Intl`-Berechnungen von der installierten IANA-Zeitzonendatenbank ab.

Die Anbindung aus 2A.3 verbindet geladene Modul-/Lernblock-/Einstellungsdaten zu einem
Snapshot und übergibt einen expliziten Zeitpunkt. Vorschläge bleiben im Arbeitsspeicher
und werden getrennt im Kalender gekennzeichnet. `summarizePlan.ts` stellt gemeinsame
Bilanzen und Diagnosen auch nach validierten Bearbeitungen bereit, ohne neu zu planen.
Änderungen der Ausgangsdaten machen die Vorschau veraltet. Die Bestätigung aus 2A.4
verwendet dieselbe Validierung vor ihrer separaten Sammelschreiboperation; diese
Engine schreibt weiterhin keine Lernblöcke. Details und lokale Transaktionsgrenzen
sind unter `../ACCEPTANCE.md` dokumentiert.
