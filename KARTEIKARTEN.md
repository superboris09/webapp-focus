# Karteikarten – Portierung der mobilen Referenz in Focus

Verbindliche Funktionsvorlage ist `lernkarten-app`, nicht eine neu entworfene Lernanwendung. Der konkrete Vorhervergleich, die übernommenen Quellfunktionen und verbleibende Plattformunterschiede stehen in [KARTEIKARTEN-PARITAET.md](KARTEIKARTEN-PARITAET.md). Herkunft/Lizenz und gezielte Adapteränderungen: `frontend/src/flashcards/mobile/README.md`; Inventar aller 109 Quelldateien mit SHA-256: `mobile/SOURCE-INVENTAR.json`.

## Bedienung

`/flashcards` öffnen. Vorhandene importierte Stapel sind ohne erneuten Import nutzbar.

- **Stapelverwaltung:** Stapel erstellen, Kategorie Sprache/Universität wählen, umbenennen. Entfernen erfordert Bestätigung und ist wiederherstellbar.
- **Kartenverwaltung:** „Karte hinzufügen“ oder in „Alle Karten ansehen“ bearbeiten/entfernen. Text-/HTML-Vorschau, 10000-Zeichen-Grenze wie mobil, vorhandene Bilder und Schedules bleiben erhalten. Die separate Kartenansicht zeigt höchstens zehn Karten pro Seite.
- **Lernen:** Umfang wählen und „Jetzt lernen“. Neue Karten zunächst kennenlernen, dann selbst abfragen. Sprachkarten ohne Bilder/komplexe Struktur bieten die originale Texteingabeprüfung, Uni-Karten eine optionale Verständnisantwort. Das Prüfergebnis schreibt noch kein Review. Erst Nochmals/Schwer/Gut/Einfach speichert die manuelle FSRS-Bewertung.
- **Fortsetzen:** „Unterbrechen und zurück“, auch Neuladen/Tab schließen möglich. Karte, Phase, Antwortentwurf, Besuch und Wiederholungsbegrenzung bleiben erhalten. Bereits laufende alte Focus-Besuche werden ohne erzwungenen Wechsel zur neuen Kennenlernphase fortgesetzt.
- **Freiwillig üben:** Lerntage und gesehene Sitzungskarten erneut abfragen, ohne Bewertungen, Termine, Tageslimits oder Lernzeit zu ändern.
- **Prüfung:** 5/10/20/alle Fragen, zufällig ohne doppelte Karte; optional 5/10/15/30 Minuten. Antworten und Frageposition bleiben erhalten. Musterlösungen und Selbstbewertung erst nach Abschluss. Abbrechen verwirft ausdrücklich nur den Prüfungsentwurf. Prüfung hat keinerlei FSRS- oder Lernzeitwirkung.
- **Einstellungen:** Tageslimit, Zusatzkarten nur heute und vollständige originale Uni-Prüfungsplanung einschließlich Lerntagen, CP, Versuch, Schwierigkeit, Wunschdatum, Minutenbudget und manuellem Tagesziel. Originale Validierung und Vorschau.
- **Fortschritt:** Einführung, Wissensschätzung, Beherrschung, empfohlenes Tagesziel, Budgethinweise und Prüfungsprioritäten samt Faktoren nach mobilen Formeln. Schätzungen werden als solche erläutert und nicht als gemessene Zeiten gebucht.
- **Kartenimport:** Im Zielstapel „Kartenimport“ öffnen. CSV/TSV: Trennzeichen/Header erkennen, Spalten wählen. Klassische APKG: originale Vorlagen-/Themen-/Bildlogik. Mengen, Beispiele und Ausschlüsse prüfen; erst ausdrücklich bestätigen. Doppelte Karten werden vor und innerhalb der Schreibtransaktion abgefangen. Für ein neues Ziel zuerst einen neuen Stapel erstellen.
- **Duplikate:** Ausschließlich lesender Bericht für exakte, ähnliche und Sprach-Inhaltsvarianten mit vorhandenen Reviews/FSRS-Zuständen. Keine automatische Löschung oder Zusammenführung.
- **Bilder:** Unveränderte JPG/PNG/GIF/WebP-Dateien anzeigen und im Dialog zoomen, verschieben und doppeltippen/pinchen; Zoomgrenzen stammen aus der Vorlage.
- **Focus-Module:** Optional zuordnen. Das verändert weder Module noch Kalender-/Planungsregeln.

## Bestehenden echten Bestand prüfen

„Energie und Klimaschutz“ wählen → „Modulzuordnung und Sicherung“ → **„Datenintegrität prüfen“**. Geprüft werden:

1. Originaldatei gegen Originalarchiv und Inhaltsfingerprint.
2. Ursprüngliche Karten/Settings/Schedules/Reviews/Sitzungen der Arbeitskopie gegen das Originalarchiv.
3. Aktuelle Pflichtfelder, IDs, Referenzen, Sitzungskarten und vollständige Bilddaten.

Die Prüfung zeigt Original- und aktuelle Mengen, erzeugt **keine** Bewertung und repariert/setzt nichts automatisch zurück. Bei ursprünglichen 324 Karten / 272 Bewertungen / 65 Sitzungen muss der Originalstand entsprechend ausgewiesen werden. Neue echte Lernschritte erhöhen nur die aktuellen Zahlen. Tests können das echte Browserprofil nicht auslesen; diese Profilprüfung ist deshalb ein expliziter Abnahmeschritt.

Die lokal vorhandene echte APKG-Datei wurde ausschließlich lesend geprüft: **324 gültige Karten, 206 Bilder, 36 Themen, keine verworfenen Karten und keine Dateiduplikate**. Das belegt den Inhaltsimport, nicht die FSRS-Historie des echten Browserprofils.

## Sichern und wiederherstellen

- **Originalbackup herunterladen:** exakter damaliger Importtext, einschließlich Formatierung/BOM. Enthält keine späteren Focus-Lernschritte.
- **Aktuelles Backup herunterladen:** aktueller aktiver mobiler v3-Stand des ursprünglichen Datenbestands, mit neuen Reviews/Sitzungen und Schedules. Vor Ausgabe wird validiert.
- **Alle aktiven Stapel als mobiles Backup:** ein gemeinsames v3-Backup aller Datenbestände. IDs werden nur in der Exportdatei konsistent remappt, gleiche Bilddateien dedupliziert. Keine FSRS-Neuberechnung und keine Änderung gespeicherter Original-IDs.
- **Focus-Gesamtsicherung herunterladen:** zusätzlich Originalarchive, entfernte Daten, Sicherungsstände, Modulzuordnungen, laufende Lernbesuche und Prüfungsentwürfe; SHA-256-Prüfsumme über Tabelleninhalt. Dies ist die vollständigste Sicherung für Focus.
- **Focus-Gesamtsicherung wiederherstellen:** Vorschau/Prüfsumme/Referenzen/Medien prüfen und ausdrücklich bestätigen. Ausschließlich in einem leeren Karteikartenbereich erlaubt, z. B. einem separaten Browserprofil. Fremde Focus-Module/Kalender werden nicht importiert oder ersetzt.

Mobile JSON-Versionen 1/2/3 werden nach dem belegten mobilen Parser gelesen. Alte Topic-/Sitzungsfelder erhalten nur die dort definierten Kompatibilitätswerte; Originaltext bleibt erhalten. Geänderte überlappende Backups werden nicht automatisch zusammengeführt. Identische Daten und erneute Exporte derselben Quelle erzeugen keine zweiten Stapel/Reviews.

## Datenspeicherung und Migration

Die bestehende IndexedDB heißt weiterhin **`focus-flashcards-v1`**, jetzt Schema-Version **3**. Kein Umbenennen, Löschen oder Ersetzen einer vorhandenen Datenbank. Die Upgrades sind ausschließlich additiv:

| Store | Zweck |
| --- | --- |
| imports / archives | Unveränderte ursprüngliche Manifeste und vollständige Importarchive |
| moduleLinks | Optionale Focus-Modulreferenzen |
| learning / learningCounters | Ausgangsdaten, separate Änderungen, neue Reviews/Sitzungen, dauerhaft laufende Besuche, sichere importweite IDs |
| assets | Neue Medien aus Kartenimporten; Originalbilder bleiben im Archiv |
| safetySnapshots | Vorheriger Arbeitsstand jedes Verwaltungseingriffs, atomar mit der Änderung gesichert |
| workspaces | Separate Prüfungsentwürfe mit Versionsprüfung |

Ältere Datensätze bleiben durch optionale Ergänzungen lesbar. Keine vorhandene Tabelle wird destruktiv migriert. Bearbeitung/Entfernen verändert niemals die Originalarchive oder die unveränderten Ausgangs-FSRS-Zustände. Entfernte Karten/Reviews/Medien bleiben wiederherstellbar; die aktive Sicht und mobile Exporte filtern ihre Referenzen konsistent.

Eine Bewertung schreibt Review, neuen Schedule, Sitzungskarten, Besuch und ID-Zähler gemeinsam in einer Transaktion. Erfolg erst bei `oncomplete`; Abbruch/Quota rollen alles zurück. Revisionen und idempotente Aktions-IDs schützen vor Doppelklicks, Wiederholungen und veralteten Tabs. Verwaltung schreibt vorherigen Arbeitsstand, Änderungen, Medien und Zähler ebenfalls gemeinsam. Bei Fehlern bleiben Formulare/Antworten erhalten und es erfolgt keine automatische Reparatur.

Nur **tatsächlich neu erstellte/importierte Karten** erhalten einen neuen Snapshot aus dem mobilen Scheduler. Für vorhandene Karten gibt es weder `ensureSchedules` noch Replay oder Rescheduling beim Import, Öffnen, Bearbeiten oder Wiederherstellen. Der Scheduler bleibt exakt **ts-fsrs 5.4.2**, Retention 0,9, kein Fuzz, Lernschritte 1/10 Minuten, Wiederlernen 10 Minuten und originale Folgetagsregel. Originale Tageslimits, lokale Tagesgrenzen und drei schwierige Bewertungen je Karte/Besuch bleiben erhalten.

Keine Änderungen an Authentifizierung, Backend, Organizer, Kalender oder Focus-Lernplänen. `integration.ts` stellt ausschließlich lesende zukünftige Anbindung bereit: Modulreferenz, native Plan-/Fortschrittsdaten und stabile Sitzungsquellschlüssel. Ungemessene Lernzeit bleibt `null`; keine automatischen oder doppelten Zeitbuchungen.

## Prüfungen ausführen

Im Frontend:

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1 --port 4173
# Zweites Terminal:
npm.cmd run test:flashcards:browser
npm.cmd run test:flashcards:learning:browser
npm.cmd run test:flashcards:port:browser
```

Die Skripte verwenden echtes installiertes Edge mit `playwright-core`, isolierte Browserkontexte und lokalen Produktionsbuild. `FOCUS_BROWSER_PATH` / `FOCUS_TEST_URL` sind optional überschreibbar. Der umfassende Porttest liest die lokale APKG-Datei; für andere Rechner `FOCUS_APKG_PATH` setzen. Das Paket wird nicht ins Repository eingebettet. Echte Profil-Daten werden nicht testweise bewertet.

Automatisiert geprüft sind Import/FSRS, vorbestehende Version-1- und bereits gelernte Version-2-Daten, exakte Original-/Schedule-Erhaltung, Tageslimits, Fortsetzen, gleichzeitige Tabs/Medienimporte, Quota, native Planung/Antwortprüfung, Kartenbearbeitung, reversible Entfernung, CSV-/Anki-Deduplikation, Prüfungen/freiwilliges Üben ohne Reviews, Zoom, aktuelle Integritätsprüfung, gemeinsamer mobiler Export sowie vollständige Gesamtsicherungswiederherstellung in einen zweiten leeren Browserkontext.

Abschluss am 13.12.2026: **999 Tests erfolgreich** (48 Node, 951 Vitest, davon 140 Karteikartentests), TypeScript-/Produktionsbuild erfolgreich und alle drei echten Edge-Browserprüfungen erfolgreich. Der ursprüngliche Three.js-Bundlehinweis bleibt; Karteikarten und Anki-WASM sind separat geladen.

## Unterschiede und verbleibende Abnahme

Die Fachfunktionen der lokalen mobilen Vorlage sind über Web-Adapter zugänglich. Destruktive Gesamtersetzung wird absichtlich durch sicheren Restore ersetzt; OS-Teilen/Expo-Dateisystem durch Browserdownloads. Native Gerüst-/Explore-/Splash-Beispiele werden nicht in Focus eingebaut. iPhone-Safari-Tastatur, reale Touchgesten und Dateidownloads müssen auf dem konkreten Gerät manuell abgenommen werden. Synchronisierung und automatische Focus-Zeit-/Kalenderbuchung gibt es weder als erfundene Zusatzregel noch als stillen Hintergrundprozess.

Die Grenzen klassischer Anki-Unterstützung sind dieselben wie mobil: keine Zstd/anki21b-, Cloze-, Spezial-/bedingten Templates oder Audio. Originale Meldung mit Exportalternative bleibt erhalten. Weitere Details und Browserabnahme: [Paritätsbericht](KARTEIKARTEN-PARITAET.md).

Nur Branch `batu`; mobiles Originalprojekt unverändert. Kein Commit, Push oder Merge.
