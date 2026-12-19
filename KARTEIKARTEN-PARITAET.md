# Portierung der mobilen Referenz nach Focus

Referenz: `C:\Users\uluba\Projects\lernkarten-app`, Commit `453029ac5359989c98989357027764548c8eb771`. Bestandsaufnahme vor diesem Portierungsschritt; alle bisherigen Focus-Änderungen bleiben erhalten. Das mobile Projekt wird nur gelesen.

## Konkreter Bestandsvergleich vor der Portierung

| Funktion der mobilen App | Quelle | Focus bisher | Wiederverwendung / notwendige Anpassung |
| --- | --- | --- | --- |
| Stapel erstellen, Sprache/Universität wählen, umbenennen, löschen | db/decks.ts, create-/rename-deck-modal, deck-actions-modal | Nur importierte Stapel auswählen | Validierung/Standardwerte übernehmen; SQLite durch transaktionale IndexedDB-Ergänzungen ersetzen; reversible Entfernung statt Datenvernichtung |
| Karten erstellen/bearbeiten/löschen, HTML/Bild-Vorschau | db/cards.ts, card-form-modal, card-list-item | Nur lesen, seitenweise | Textgrenze 10000 und Normalisierung übernehmen, React-Web-Formular; bestehende Schedules nicht anfassen |
| Tageslimit und Zusatzkarten nur heute | planning/form.ts, plan.ts | Bei der Queue berücksichtigt, nicht editierbar | Originalvalidator und effectiveNewCardLimit direkt verwenden |
| Uni-Prüfungsplanung: Name, Termin, CP, Versuch, Schwierigkeit, Wunschdatum, Lerntage, Budget, Tagesziel | planning/{form,plan,dates}.ts, deck-plan-modal | Rohdaten erhalten, keine passende UI | Reine Berechnungen direkt; native Form/Picker als Web-Form |
| Einführung, Wissensschätzung, Beherrschung, Zeitbudget, Prioritäten und Erläuterungen | db/insights.ts, planning/plan.ts, deck-progress-card | Nur Mengen und gespeicherte Termine | buildLearningPlan, rankExamPriorities, currentRetrievability direkt; SQLite-Joins durch Selektoren ersetzen |
| FSRS 5.4.2, Lern-/Wiederlernschritte, Folgetagsregel, Queue, Limits, Fehlergrenze | fsrs/*.ts, study/session.ts | Bereits übernommen | Bereits kopierte Originalfunktionen weiterverwenden; kein Replay importierter Zustände |
| Neue Karte kennenlernen, dann selbst abfragen | app/deck/[id]/study.tsx | Abweichend direkt Frage | Originalphase ergänzen, alte laufende Sitzungen kompatibel fortsetzen |
| Vokabeleingabe inkl. Synonymen, Unicode/Türkisch, Tippfehlerprüfung; manuelle FSRS-Bewertung bleibt getrennt | vocab/{answer,prompt}.ts | Fehlt | Reine Funktionen unverändert; TextInput zu textarea/input |
| Verständnisantwort bei Uni-Karten | study.tsx, study-answer-field | Fehlt | Optionalen Antwortentwurf im Besuch sichern; native Tastatursteuerung durch Web-Fokus/Scroll ersetzen |
| Lerntage, exakte Sitzungen und freiwilliges Üben ohne Bewertungen | study/history.ts, db/study-sessions.ts, study-history-panel | Protokolle nur roh einsehbar | buildStudyHistory direkt; Web-Einzelkartenansicht ohne FSRS-Schreibzugriff |
| Nochmals üben für gesehene Karten ohne Lernstandsänderung | study.tsx | Fehlt | Dieselbe nicht bewertete Übungsansicht verwenden |
| Prüfung: 5/10/20/alle, Zufall ohne Wiederholung, optional 5/10/15/30 Minuten, eigene Antworten, Lösungen erst am Ende, Selbstbewertung | exam/session.ts, app/deck/[id]/exam.tsx | Fehlt | Alle Algorithmen direkt; React-Web-Ansicht und persistenter separater Entwurf, keine FSRS-/Zeitbuchung |
| CSV/TSV: Trennzeichen, Kopfzeile, Spaltenwahl, Vorschau, Ziele, Dubletten | import/*.ts, import-modal, db/import-cards.ts | Fehlt | Parser/Analyse/Identitäten direkt, Browser-Dateiauswahl und IndexedDB-Transaktion |
| Klassische APKG inklusive Vorlagen, Themen und JPG/PNG/GIF/WebP | anki/{zip,package,open-collection}.ts, db/import-anki.ts | Fehlt | ZIP-/Vorlagenlogik direkt, Expo-SQLite-Leseadapter durch temporäre sql.js-Sammlung im Browser ersetzen |
| Nicht unterstützte Anki-Formate klar melden: anki21b/Zstd, Spezial-/Cloze-/Audiokarten | anki/package.ts | Kein APKG | Dieselben belegten Grenzen beibehalten, nicht zusätzliche Anki-Parität behaupten |
| Dublettenbericht: exakt, gleiche Frage/andere Antwort, Sprach-Inhaltsvarianten, vorhandener Lernfortschritt | import/{duplicates,duplicate-report}.ts, vocab/prompt.ts | Nur JSON-Wiederholungsimport | Reine Logik direkt; Bericht bleibt wie mobil ausschließlich lesend |
| JSON-Versionen 1/2/3 lesen, vollständiges Backup teilen | backup/*.ts, db/export-backup.ts | v3 importieren; Original-/aktuelles Backup herunterladen | Mobile Parser verwenden; alte Versionen ausdrücklich normalisieren und Originaltext behalten. Gesamt-Restore darf in Focus keine fremden Daten ersetzen |
| Bilder öffnen, vergrößern, verschieben, Doppeltippen | card-image-{view,zoom} | Nur eingebettet ansehen | Zoomgrenzen übernehmen; Web-Dialog/Pointer/Wheel statt native Gesten |
| Systemdarstellung hell/dunkel, native Navigation, sichere Ränder, Tastatur, Splash | hooks, constants, _layout, components | Focus-Shell vorhanden | Focus-Theme/Navigation beibehalten; Browser-Äquivalente statt Expo-/iOS-Oberfläche |
| Explore-Tab und Expo-Beispielanimationen | app/(tabs)/explore.tsx, animated-icon, web-badge | Kein Expo-Beispielbereich | Kein Karteikarten-Fachmerkmal; nicht als fachlich fehlende Funktion werten |
| Lernzeitbuchungen | keine entsprechende mobile Tabelle/Funktion | Keine automatische Buchung | Keine Dauern aus Review-Zeitpunkten erfinden; stabile Quellen-IDs für spätere explizite Focus-Anbindung bereitstellen |

## Schutz bestehender Daten

Bestehende Archive und Ausgangsschedules bleiben unverändert. Erweiterungen sind optionale Felder bzw. zusätzliche Stores. Vor Verwaltungseingriffen wird der vorherige Arbeitsstand atomar gesichert. Entfernen blendet Daten aus der aktiven Sicht aus, behält sie jedoch für Wiederherstellung. Bewertungen und Sitzungen werden nicht pauschal neu aufgebaut. Kein Zugriff auf das reale Browserprofil durch Tests: Browserprüfungen verwenden isolierte Kontexte und gekennzeichnete synthetische Fixtures. Daher kann die tatsächliche 324-Karten-Sammlung nur bei der Browserabnahme im Benutzerprofil direkt geprüft werden.

## Abschließender Umsetzungsstand

Die Fachfunktionen der Tabelle sind jetzt portiert und erreichbar. Neu hinzugekommen sind:

- Stapel erstellen/umbenennen/entfernen/wiederherstellen; Karten erstellen/bearbeiten/entfernen/wiederherstellen. Bearbeitete Karten behalten ID, Reviews und Schedules. Jeder Verwaltungseingriff sichert seinen vorherigen Arbeitsstand in derselben Transaktion.
- Originale Einstellungsvalidierung einschließlich aller Uni-Planungsfelder, Zusatzkarten nur heute, Vorschau, Einführung/Wissensschätzung/Beherrschung, Budgethinweise und Prüfungspriorisierung mit Faktoren und Gewichten.
- Native Kennenlernen-/Selbstabfragephasen für neue Besuche, Vokabeleingabe/-prüfung einschließlich Türkisch, Verständnisantworten, manuelle FSRS-Bewertungen. Bereits laufende ältere Focus-Besuche werden ohne erzwungenen Phasenwechsel fortgesetzt.
- Lerntage und freiwilliges Üben ohne Bewertung sowie Wiederabfrage der gesehenen Sitzungskarten. Prüfungen mit originaler Zufallsauswahl, Umfang, Timer, Navigation, Antworten und Selbstbewertung. Prüfungsentwürfe sind zusätzlich persistent und gegen veraltete Tab-Schreibzugriffe geschützt.
- CSV/TSV mit originaler Header-/Delimiter-Erkennung und Standard-Spaltenzuordnung; klassisches APKG mit Themen, Bildern, Vorlagen und den ursprünglichen Ablehnungsgründen; Vorschau und explizite Bestätigung ausgeschlossener/duplizierter Karten. Im Zielstapel wird in der Transaktion erneut auf Duplikate geprüft.
- Ausschließlich lesender Dublettenbericht mit exakten Gruppen, gleichen Fragen/verschiedenen Antworten, Sprach-Inhaltsvarianten, Reviewzahlen, Status, Fälligkeit und Lernfortschritthinweis.
- Bilddialog, Zoomgrenzen und Doppeltipp-Skalierung aus dem Original; zusätzlich Web-Schaltflächen, Mausrad, Pointer-Pinch und Verschieben.
- Belegte JSON-Kompatibilität für Versionen 1/2/3. Exakter Originaltext bleibt erhalten; Altfelder werden nur nach den mobilen Kompatibilitätsregeln ergänzt, ohne Reviews/Schedules neu zu berechnen.
- Vollständige Focus-Gesamtsicherung einschließlich Originalarchiven, Änderungen, Medien, laufenden Besuchen, Modulzuordnungen, Prüfungsentwürfen, entfernten Daten und Sicherungsständen; Prüfsumme und Referenz-/Medienprüfung vor Restore.
- Zusätzlich ein gemeinsames mobiles v3-Backup aller aktiven Stapel: IDs und Referenzen verschiedener Ursprungsdatenbanken werden ausschließlich im Export eindeutig zugeordnet, identische Medien dedupliziert. FSRS-Werte, Ratings und Zeiten werden nicht neu berechnet; gespeicherte IDs und Originalarchive bleiben unverändert.
- Lesende Datenintegritätsprüfung im echten Browser: Originalquelle/Fingerprint gegen Originalarchiv, unveränderte Ausgangsschedules/-historien gegen Arbeitskopien, aktuelle Referenzen und alle Bilddaten. Ergebnisse zeigen Original- und aktuelle Mengen ohne Lernschritt.
- `integration.ts` ist eine lesende Schnittstelle für spätere Focus-Planungs-/Fortschrittsanbindung mit Modulreferenz und stabilen Sitzungs-Quellschlüsseln. Keine automatischen Zeitbuchungen; eine nicht gemessene Dauer bleibt `null`.

## Bewusste Unterschiede und Grenzen

| Unterschied | Konkreter Grund / Lösung |
| --- | --- |
| React-DOM/Focus-Theme, Dialoge und Browserdateien statt RN/Expo/SQLite | Die Fachlogik ist wiederverwendet; Betriebssystemoberfläche und Datenadapter müssen für Web ersetzt werden. Karteikarten werden separat geladen, damit andere Focus-Bereiche die Anki-/Planungsoberfläche nicht mitladen. |
| Entfernen ist reversibel, kein physisches Vernichten von Originalen | Schutz der bereits importierten 324-Karten-Sammlung. Aktive mobile v3-Exports filtern entfernte Karten/Reviews/Sessionverweise; die Focus-Gesamtsicherung hält sie für Wiederherstellung vor. |
| Restore ersetzt niemals vorhandene Karteikartendaten | Die mobile SQLite-Gesamtersetzung ist für Focus unzulässig. Focus-Restore funktioniert in einem leeren Karteikartenbereich, z. B. einem neuen Browserprofil. Geänderte überlappende JSON-Backups bleiben gesperrt. Eine kontrollierte Zusammenführung wäre ein eigener, quellenidentifizierter Vorgang. |
| Einzelne aktuelle mobile v3-Exports und ein gemeinsamer Export aller aktiven Stapel; Focus-Gesamtsicherung enthält zusätzlich Rohdaten/Sicherungen | Für den gemeinsamen mobilen Export werden kollidierende SQLite-IDs nur in der Datei konsistent umnummeriert; die Focus-Hülle erhält dagegen die ursprünglichen Namespaces, entfernte Daten und Focus-spezifische Informationen. |
| CSV/APKG-Ziel ist der geöffnete Stapel; einen neuen davor anlegen | Dieselben Zielmöglichkeiten ohne Vermischung von Quell-Namespaces; Zielname und Mengen stehen ausdrücklich in der Bestätigung. |
| Seitenweise Kartenansicht, kombinierter Lernumfang zusätzlich möglich | Vorhandene Focus-Funktionen bleiben erhalten. Die mobile App nutzt virtuelle Listen und trennt Uni-Neu/Review; die Standardwahl in Focus entspricht dem, die bisherige kombinierte Option bleibt als Erweiterung verfügbar. |
| Zusätzliche Persistenz für Besuche, Antwortentwürfe und Prüfungen | Die native Prüfungsansicht hält Antworten nur im Komponentenstate. Focus kann sie fortsetzen; explizites Abbrechen verwirft ausschließlich den Prüfungsentwurf. |
| Kein Expo-Beispiel-Explore-Tab oder Expo-Splash | Das sind Gerüst-/Beispielansichten, keine fehlenden Karteikarten-Fachfunktionen. Focus-Navigation und Startseite bleiben erhalten. |
| Kein automatischer Kalender-/Lernzeitabgleich | In mobilen Reviews gibt es keine gemessenen Dauern. Aus Abständen zwischen Ratings dürfen keine Lernzeitbuchungen entstehen. Zukünftige Consumer erhalten stabile Quellschlüssel und müssen Buchungen ausdrücklich/idempotent verarbeiten. |
| Klassische APKG-Grenzen bleiben bestehen | Zstd/anki21b, Cloze, spezielle/bedingte Templates und Audio kann bereits die Vorlage nicht zuverlässig importieren. Die ursprüngliche Fehlermeldung empfiehlt klassisches Anki-Paket oder CSV/TSV. Kein stiller Fallback. |
| iPhone-Safari-Geräteabnahme steht aus | Automatisiert sind echte Chromium/Edge-Browser bei Smartphonebreite geprüft. Native Safari-Tastatur/Pinch/Dateidownloads müssen auf dem konkreten iPhone abgenommen werden; Web-Pointer-/Textarea-/Download-Adapter sind implementiert. |

Es wird keine verlustfreie automatische Zusammenführung verschiedener mobiler Datenbanken oder eine Kontosynchronisierung behauptet. Diese Funktionen besitzt die untersuchte lokale mobile App ebenfalls nicht. Deren destruktiver Restore wird aus Datenschutz-/Datenerhaltungsgründen durch den beschriebenen sicheren Restore ersetzt.

## Tests und Prüfbarkeit

- Quellinventar: 109 Dateien mit SHA-256 unter `frontend/src/flashcards/mobile/SOURCE-INVENTAR.json`. Alle fachlichen Bereiche sowie die zugehörigen Bildschirm-/DB-Abläufe wurden verglichen; übernommene Dateien und gezielte Adapterabweichungen stehen in `mobile/README.md`.
- Reine Originaltests für Vokabeln, Prüfung, Importduplikate, Importziele und Planung werden mit unveränderten fachlichen Assertions ausgeführt. Zusätzliche IndexedDB-Tests prüfen native CRUD-/Einstellungsbefehle, unveränderte Originale und Schedules, Quota-Rollback inklusive Sicherungsständen, Wiederherstellung, CAS und ID-Zähler.
- Bekannte reale APKG-Datei ausschließlich lesend mit Originalalgorithmen geprüft: **324/324 gültig, 206 Bilder, 36 Themen, 0 ungültig, 0 Dateiduplikate**. Kein Review oder Schedule aus dem echten Focus-Profil wurde testweise verändert.
- Browser-Skripte: `test:flashcards:browser`, `test:flashcards:learning:browser`, `test:flashcards:port:browser`. Letzteres prüft auch den realen APKG-Import in einem isolierten Kontext, anschließenden Duplikatimport und vollständige Focus-Wiederherstellung in einem zweiten leeren Kontext. Die lokale Quelldatei wird gelesen, nicht eingebettet; für andere Rechner `FOCUS_APKG_PATH` setzen.
- Abschluss am 13.12.2026: **999 automatisierte Frontend-Tests bestanden** (48 Node + 951 Vitest; davon 140 Karteikartentests). TypeScript und Produktionsbuild erfolgreich, alle drei Browser-Skripte erfolgreich. Die Browser-Portprüfung umfasst zusätzlich die lesende Integritätsprüfung und einen validen gemeinsamen mobilen Export mit 329 Karten aus mehreren Quellen. Die bestehende Vite-Warnung betrifft weiterhin das große Three.js-Bundle; Karteikarten und sql.js/WASM werden separat geladen.
- Sowohl ein altes Version-1-Importarchiv als auch eine bereits gelernte Version-2-Arbeitskopie mit bestehenden Focus-Reviews/Schedules wurden ohne Datenänderung auf das additive Schema 3 geprüft. Gleichzeitig importierte Bilder zweier Stapel werden innerhalb der Transaktion dedupliziert, ohne kollidierende Medienreferenzen zu erzeugen.

## Konkrete Browserabnahme im echten Profil

1. `/flashcards` unter **derselben bisherigen Focus-Adresse und im selben Browserprofil** öffnen (IndexedDB ist an Host/Port gebunden) und zunächst „Focus-Gesamtsicherung herunterladen“. Vorher keine Browserdaten löschen und den vorhandenen Stapel nicht erneut importieren.
2. „Energie und Klimaschutz“ wählen → „Modulzuordnung und Sicherung“ → „Datenintegrität prüfen“. Originalmengen sollten den damaligen **324 Karten / 272 Bewertungen / 65 Sitzungen** entsprechen; aktuelle Bewertungen/Sitzungen können wegen bereits durchgeführter Lernschritte höher sein. Bilder und Referenzen werden ebenfalls geprüft. Diese Aktion bewertet nichts.
3. Einstellungen/Planungsübersicht kontrollieren. Zum Funktionstest von Erstellen, Bearbeiten, Entfernen und Import einen separaten Teststapel anlegen; der echte Stapel braucht dafür keine Änderungen.
4. Im echten Stapel Lernumfang wählen und lernen. Bei neuen Karten zuerst Kennenlernen → Selbstabfrage. Erst eine der vier manuellen Bewertungen verändert einen Schedule. Unterbrechen, neu laden und fortsetzen; danach erneut Integrität prüfen.
5. In einem Sprach-Teststapel eine einfache Karte mit Synonymen anlegen, Antwort eingeben und prüfen. Das Prüfergebnis allein darf keine FSRS-Bewertung erzeugen.
6. Lerntag freiwillig üben und Prüfung durchführen. Review-/Sitzungszahlen und FSRS-Termine müssen dadurch unverändert bleiben. Prüfung unterbrechen/fortsetzen oder ausdrücklich abbrechen.
7. Teststapel: CSV/TSV bzw. APKG importieren, Vorschau bestätigen, dieselbe Datei erneut wählen. Danach dürfen keine zusätzlichen Duplikate entstehen.
8. Ein Bild öffnen, zoomen, verschieben und auf dem iPhone doppeltippen/pinchen. Beide Bildschirmbreiten und die Eingabetastatur testen.
9. Eine Focus-Gesamtsicherung ausschließlich in einem separaten, leeren Browserprofil wiederherstellen und Mengen/aktive Sitzung/Modulreferenzen vergleichen. Kein Restore über dem produktiven Datenbestand.
