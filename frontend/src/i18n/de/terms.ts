import type { WidenMessages } from '../types'
import type { terms as EnTerms } from '../en/terms'

export const terms: WidenMessages<typeof EnTerms> = {
  kicker: 'Nutzungsbedingungen',
  title: 'NUTZUNGSBEDINGUNGEN (AGB) — FOCUS',
  lastUpdated: 'Stand: [DATUM DES INKRAFTTRETENS, z. B. 01.01.2027]',
  contents: 'Inhalt',
  s1: {
    title: '1. Geltungsbereich und Betreiber',
    p11: '1.1 Diese Nutzungsbedingungen („AGB“) regeln den Zugang zu und die Nutzung der Webanwendung Focus unter [APP-DOMAIN, z. B. https://focus.example.com] („Focus“ oder „Dienst“).',
    p12Intro: '1.2 Betreiber des Dienstes ist:',
    operatorName: 'Focus GbR (Gesellschaft bürgerlichen Rechts)',
    operatorPartners: 'Gesellschafter: Boris Dasgupta und [VOLLSTÄNDIGER NAME VON BATU]',
    operatorAddress:
      '[LADUNGSFÄHIGE ANSCHRIFT / C/O-ADRESSE], [PLZ, z. B. 61440] Oberursel (Taunus), Deutschland',
    operatorEmail: 'E-Mail: [KONTAKT-E-MAIL]',
    operatorClose: '(„Betreiber“ oder „wir“).',
    p13: '1.3 Mit der Registrierung eines Kontos, der Nutzung des Gastmodus oder der sonstigen Nutzung von Focus gelten diese Nutzungsbedingungen.',
    p14: 'Abweichende Bedingungen der Nutzenden finden keine Anwendung, es sei denn, wir stimmen ihnen ausdrücklich in Textform zu.',
  },
  s2: {
    title: '2. Nutzungsberechtigung und Mindestalter',
    p21: '2.1 Focus richtet sich an Studierende, Schülerinnen, Schüler und Einzelpersonen zur persönlichen, nicht-kommerziellen Lernorganisation.',
    p22: '2.2 Für die eigenständige Erstellung eines Kontos musst du mindestens 16 Jahre alt sein (Art. 8 DSGVO). Personen unter 16 Jahren dürfen ein Konto nur mit nachweisbarer Einwilligung der Erziehungsberechtigten anlegen.',
  },
  s3: {
    title: '3. Konto, Social Login und Gastmodus',
    p31: '3.1 Registrierung: Für bestimmte Funktionen (z. B. das Speichern hochgeladener Lernunterlagen, Synchronisierung und Teilen-Links) ist ein Konto erforderlich. Die Anmeldung erfolgt mit Benutzername, E-Mail-Adresse und Passwort oder über unterstützte Drittanbieter (Google- oder Facebook-Login). Zugangsdaten sind vertraulich zu behandeln.',
    p32: '3.2 Drittanbieter-Login: Bei der Anmeldung über Google oder Facebook gelten ergänzend die Nutzungs- und Datenschutzbedingungen des jeweiligen Anbieters.',
    p33: '3.3 Temporärer Gastmodus & lokale Browser-Daten: Teile von Focus können ohne dauerhaftes Konto genutzt werden. Daten und hochgeladene Dateien im Gastmodus sind temporär und werden beim Beenden des Gastmodus oder nach Ablauf der Sitzung automatisch gelöscht. Solange du abgemeldet bist, bleiben manche Lerndaten wie Brain Dump, Fächer, die Woche, der Studienorganizer und Karteikarten in deinem Browser, bis du eine Kopie ausdrücklich in ein leeres Konto übernimmst.',
    p34: '3.4 Kontosicherheit: Bei Verdacht auf unbefugten Zugriff informiere uns bitte umgehend unter [KONTAKT-E-MAIL].',
  },
  s4: {
    title: '4. Leistungsumfang und Unentgeltlichkeit',
    p41: '4.1 Focus bietet digitale Lernwerkzeuge, darunter einen Pomodoro-Timer, Wochen- und Stundenplan, Leistungsübersichten, Energie-Check-ins, Wochenreflexionen, Karteikarten mit lokaler Browser-Texterkennung (OCR) und PDF-Ansicht sowie eine Notiz- und Dateiablage mit optionalen Teilen-Links.',
    p42: '4.2 Kostenfreie Nutzung: Focus wird derzeit unentgeltlich angeboten. Es werden keine Zahlungsdaten erhoben.',
    p43: '4.3 Künftige kostenpflichtige Angebote: Sollten künftig optionale kostenpflichtige Tarife angeboten werden, erfolgt keine automatische Umstellung. Vor einem Vertragsabschluss informieren wir klar über Gesamtpreise (inkl. Steuern), Laufzeiten, das gesetzliche Widerrufsrecht sowie die elektronische Widerrufsfunktion (§ 356a BGB).',
  },
  s5: {
    title: '5. Nutzerinhalte, Datei-Uploads und Teilen-Links',
    p51: '5.1 Rechte der Nutzenden: Du behältst sämtliche Rechte an den von dir hochgeladenen oder erstellten Notizen, Dokumenten, Bildern, PDFs und Karteikarten („Nutzerinhalte“).',
    p52: '5.2 Nutzungsrecht zum Betrieb: Du räumst uns ein einfaches, jederzeit widerrufliches, räumlich unbeschränktes und unentgeltliches Nutzungsrecht ein, soweit dies zum Hosten, Speichern, Erzeugen von Vorschauen und Bereitstellen deiner Nutzerinhalte (einschließlich aktiver Teilen-Links) erforderlich ist.',
    p53: '5.3 Verantwortlichkeit: Du sicherst zu, dass du über die erforderlichen Rechte an deinen Nutzerinhalten verfügst und diese keine Rechte Dritter (insbesondere Urheber-, Marken- oder Persönlichkeitsrechte) oder Gesetze verletzen.',
    p54: '5.4 Teilen-Links: Für einzelne Notizen können Teilen-Links (/share/n/...) erstellt werden. Jede Person mit einem aktiven Link kann den geteilten Inhalt einsehen. Teile keine vertraulichen, rechtswidrigen oder urheberrechtlich unzulässigen Inhalte. Geteilte Notizen können jederzeit gelöscht werden.',
  },
  s6: {
    title: '6. Zulässige Nutzung',
    intro: 'Untersagt sind insbesondere:',
    a: '(a) das Hochladen, Speichern oder Teilen rechtswidriger Inhalte, Schadsoftware oder Inhalte, die Rechte Dritter verletzen;',
    b: '(b) das Umgehen von Sicherheits-, Authentifizierungs- oder Rate-Limit-Mechanismen sowie der unbefugte Zugriff auf fremde Konten;',
    c: '(c) der Missbrauch des Gastmodus oder automatisiertes Auslesen (Scraping), das den Betrieb beeinträchtigt;',
    d: '(d) jede Nutzung entgegen deutschem, europäischem oder lokalem Recht sowie geltenden Sanktions- und Exportvorschriften.',
  },
  s7: {
    title: '7. Meldeverfahren für rechtswidrige Inhalte (EU Digital Services Act)',
    p71: '7.1 Melde- und Abhilfeverfahren (Art. 16 DSA): Rechtswidrige oder rechteverletzende Inhalte auf Focus können jederzeit an unsere zentrale Kontaktstelle unter [MELDE-/DSA-E-MAIL, z. B. legal@focus.example.com] gemeldet werden. Bitte gib dabei an: (i) eine Begründung der Rechtswidrigkeit, (ii) die genaue URL bzw. den Teilen-Link, (iii) deinen Namen und deine E-Mail-Adresse sowie (iv) eine Erklärung nach bestem Wissen und Gewissen.',
    p72: '7.2 Moderation (Art. 14 DSA): Meldungen werden zeitnah, objektiv und verhältnismäßig geprüft. Es erfolgt keine rein automatisierte dauerhafte Kontosperrung. Bei Entfernung von Inhalten oder Kontosperrungen erhalten betroffene Nutzende eine nachvollziehbare Begründung, soweit rechtlich zulässig.',
    p73: '7.3 Überprüfung: Gegen Moderationsentscheidungen kann innerhalb von 6 Monaten per E-Mail an [MELDE-/DSA-E-MAIL] eine Überprüfung beantragt werden. Der Rechtsweg bleibt unberührt.',
  },
  s8: {
    title: '8. Geistiges Eigentum des Betreibers',
    body: 'Alle Rechte an Software, Design, Marken und Texten von Focus (ausgenommen Nutzerinhalte und Open-Source-Komponenten Dritter) verbleiben beim Betreiber bzw. den jeweiligen Rechteinhabern.',
  },
  s9: {
    title: '9. Verfügbarkeit, Aktualisierungen und Datensicherung',
    p91: '9.1 Wir bemühen uns um eine hohe Verfügbarkeit, schulden jedoch keinen ununterbrochenen Betrieb. Wartungen und Sicherheitsupdates können vorübergehende Unterbrechungen verursachen.',
    p92: '9.2 Gesetzliche Gewährleistungs- und Aktualisierungspflichten für digitale Produkte (§§ 327 ff. BGB) gelten gegenüber Verbrauchern im gesetzlich vorgeschriebenen Umfang.',
    p93: '9.3 Focus ersetzt keine eigene Datensicherung. Bitte bewahre eigene Sicherungskopien wichtiger Lernunterlagen auf.',
  },
  s10: {
    title: '10. Haftung (§§ 305–310 BGB)',
    p101Intro: '10.1 Unbeschränkte Haftung: Wir haften unbeschränkt für Schäden aus:',
    a: '(a) Vorsatz oder grober Fahrlässigkeit;',
    b: '(b) der Verletzung von Leben, Körper oder Gesundheit;',
    c: '(c) zwingender gesetzlicher Haftung, insbesondere nach dem Produkthaftungsgesetz; sowie',
    d: '(d) einer ausdrücklich übernommenen Garantie oder bei arglistigem Verschweigen eines Mangels.',
    p102: '10.2 Leicht fahrlässige Verletzung wesentlicher Pflichten: Bei leichter Fahrlässigkeit haften wir nur bei Verletzung einer wesentlichen Vertragspflicht (Kardinalpflicht), deren Erfüllung die ordnungsgemäße Durchführung des Vertrags überhaupt erst ermöglicht und auf deren Einhaltung du regelmäßig vertrauen darfst. In diesem Fall ist die Haftung auf den bei Vertragsschluss vorhersehbaren, vertragstypischen Schaden begrenzt.',
    p103: '10.3 Im Übrigen ist eine Haftung für leichte Fahrlässigkeit ausgeschlossen.',
    p104: '10.4 Die vorstehenden Haftungsbeschränkungen gelten auch zugunsten unserer gesetzlichen Vertreter, Mitarbeitenden und Erfüllungsgehilfen. Gesetzliche Haftungsprivilegien für unentgeltliche Leistungen (z. B. §§ 521, 599 BGB) bleiben unberührt, soweit anwendbar.',
  },
  s11: {
    title: '11. Laufzeit, Kontolöschung und Kündigung',
    p111: '11.1 Du kannst die Nutzung jederzeit beenden oder die Löschung deines Kontos verlangen (in der App, sofern verfügbar, oder per E-Mail an [KONTAKT-E-MAIL]).',
    p112: '11.2 Wir können Zugänge aus wichtigem Grund sperren oder kündigen, insbesondere bei schwerwiegenden oder wiederholten Verstößen gegen Abschnitt 6.',
    p113: '11.3 Da Focus derzeit kostenlos angeboten wird, behalten wir uns vor, den Dienst mit angemessener Vorankündigung (möglichst mindestens 30 Tage) anzupassen oder einzustellen.',
  },
  s12: {
    title: '12. Änderungen dieser Nutzungsbedingungen',
    p1: 'Über wesentliche Änderungen dieser Nutzungsbedingungen informieren wir registrierte Nutzende mindestens 30 Tage vor Inkrafttreten in Textform (z. B. per E-Mail oder Hinweis in der App).',
    p2: 'Wesentliche Hauptleistungspflichten werden nicht ohne deine Zustimmung zu deinem Nachteil geändert. Bei Widerspruch kannst du dein Konto jederzeit vor Inkrafttreten beenden.',
  },
  s13: {
    title: '13. Datenschutz',
    body: 'Informationen zur Verarbeitung personenbezogener Daten findest du in unserer Datenschutzerklärung unter [APP-DOMAIN]/privacy.',
  },
  s14: {
    title: '14. Verbraucherstreitbeilegung (§ 36 VSBG)',
    body: 'Wir sind weder verpflichtet noch bereit, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle im Sinne des Verbraucherstreitbeilegungsgesetzes (VSBG) teilzunehmen.',
  },
  s15: {
    title: '15. Anwendbares Recht, internationale Nutzende und Salvatorische Klausel',
    p151: '15.1 Es gilt das Recht der Bundesrepublik Deutschland unter Ausschluss des UN-Kaufrechts (CISG).',
    p152: '15.2 Zwingender Verbraucherschutz: Bist du Verbraucher mit gewöhnlichem Aufenthalt in einem anderen EU-Mitgliedstaat oder außerhalb Deutschlands, bleiben zwingende Verbraucherschutzvorschriften deines Aufenthaltsstaates unberührt (Art. 6 Abs. 2 Rom-I-VO sowie vergleichbares zwingendes lokales Recht).',
    p153: '15.3 Gerichtsstand: Für Verbraucher gelten die gesetzlichen Gerichtsstände. Für Kaufleute, juristische Personen des öffentlichen Rechts oder öffentlich-rechtliche Sondervermögen ist ausschließlicher Gerichtsstand der Sitz des Betreibers in Deutschland.',
    p154: '15.4 Salvatorische Klausel: Sollten einzelne Bestimmungen ganz oder teilweise unwirksam sein, bleibt die Wirksamkeit der übrigen Bestimmungen unberührt. An die Stelle der unwirksamen Bestimmung tritt die gesetzliche Regelung (§ 306 Abs. 2 BGB).',
  },
}
