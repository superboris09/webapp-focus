import type { WidenMessages } from '../types'
import type { privacy as EnPrivacy } from '../en/privacy'

export const privacy: WidenMessages<typeof EnPrivacy> = {
  kicker: 'Datenschutz',
  title: 'DATENSCHUTZERKLÄRUNG — FOCUS',
  lastUpdated: 'Stand: [DATUM DES INKRAFTTRETENS]',
  contents: 'Inhalt',
  s1: {
    title: '1. Verantwortliche',
    intro: 'Verantwortliche für die Datenverarbeitung auf Focus ([APP-DOMAIN]) sind die Gesellschafter der:',
    operatorName: 'Focus GbR (Gesellschaft bürgerlichen Rechts)',
    operatorPartners: 'Gesellschafter: Boris Dasgupta und [VOLLSTÄNDIGER NAME VON BATU]',
    street: '[STRASSE UND HAUSNUMMER ODER C/O-ANSCHRIFT]',
    postal: '[PLZ, z. B. 61440] Oberursel (Taunus), Deutschland',
    email: 'E-Mail: [DATENSCHUTZ-KONTAKT-E-MAIL]',
  },
  s2: {
    title: '2. Überblick',
    body: 'Focus ist eine kostenlose Lern-Web-App. Wir verarbeiten personenbezogene Daten nur, um Focus zu betreiben, sicher zu halten und dein Konto und die Lernfunktionen bereitzustellen. Wir verwenden keine Analyse-, Werbe-, Tracking- oder Marketing-Cookies und verkaufen keine personenbezogenen Daten.',
  },
  s3: {
    title: '3. Hosting und Server-Logs',
    p31: '3.1 Focus wird gehostet von [NAME UND STANDORT DES HOSTING-ANBIETERS]. Der Hosting-Anbieter verarbeitet Daten in unserem Auftrag auf Grundlage eines Auftragsverarbeitungsvertrags (Art. 28 DSGVO).',
    p32: '3.2 Beim Aufruf von Focus verarbeitet der Server automatisch technische Daten: deine IP-Adresse, Datum und Uhrzeit der Anfrage, die aufgerufene Seite oder Datei, die übertragene Datenmenge, die verweisende Seite sowie Informationen zu Browser und Betriebssystem. Dies ist erforderlich, um die Website auszuliefern und stabil und sicher zu betreiben (Art. 6 Abs. 1 lit. f DSGVO, unser berechtigtes Interesse an einem sicheren und funktionierenden Dienst).',
    p33: '3.3 Speicherdauer der Server-Logs: [SPEICHERDAUER DER SERVER-LOGS, z. B. 7 oder 14 Tage, je nach Einstellung bei dir oder deinem Hoster].',
  },
  s4: {
    title: '4. Cookies und Browser-Speicher',
    p41: '4.1 Focus verwendet nur Cookies und Browser-Speicher, die unbedingt erforderlich sind, um den von dir gewünschten Dienst bereitzustellen, oder die von dir gewählte Einstellungen speichern. Nach § 25 Abs. 2 Nr. 2 TDDDG ist dafür keine Einwilligung erforderlich. Da Focus keine nicht erforderlichen Cookies und keine Tracker von Drittanbietern verwendet, ist kein Cookie-Einwilligungsbanner nötig.',
    p42: '4.2 Vom Server gesetzte Cookies (alle HttpOnly, SameSite=Lax und Secure bei HTTPS-Verbindung):',
    a: '(a) „session“: hält dich angemeldet. Bei Konten gilt es bis zu 14 Tage und wird beim Abmelden gelöscht. Unsere Datenbank speichert nur einen SHA-256-Hash des Cookie-Werts.',
    b: '(b) „session“ im Gastmodus: ein Browser-Sitzungscookie ohne feste Laufzeit, das der Browser am Ende der Browser-Sitzung entfernt.',
    c: '(c) „oauth_state“: schützt die Anmeldung mit Google oder Facebook vor Missbrauch; Laufzeit 10 Minuten.',
    d: '(d) „oauth_pending“: speichert eine erstmalige Registrierung mit Google oder Facebook vorübergehend, während du einen Benutzernamen wählst; Laufzeit 15 Minuten.',
    p43: '4.3 Der lokale Speicher deines Browsers (localStorage) speichert zum Beispiel: deine Sprachwahl (focus-language), dein helles/dunkles Design (focus-theme), dein visuelles Design (focus-skin), welches Konto dieses Gerät zuletzt genutzt hat (focus.device.user), Brain-Dump-Einträge, Check-ins und Reflexionen ohne Konto, Timer- und Übergangseinstellungen, die Einstellung der Notizen-Seitenleiste sowie, solange du abgemeldet bist, Fächer, Planung, die Woche und den Studienorganizer.',
    p44: '4.4 Der Sitzungsspeicher (sessionStorage) speichert kurzlebige Informationen für den aktuellen Tab, etwa einen laufenden Timer und eine Tab-Markierung für den Gastmodus (focus-guest-tab).',
    p45: '4.5 IndexedDB speichert Karteikarten-Stapel, Lernfortschritt und in Karteikarten importierte Bilder, solange du abgemeldet bist, hält eine Zwischenkopie des angemeldeten Karteikartenstands und zwischenspeichert Bilder für die Animation der Startseite.',
    p46: '4.6 Daten, die nur in deinem Browser gespeichert sind, bleiben auf deinem Gerät und werden nicht an uns übermittelt, außer eine Funktion synchronisiert sie mit deinem Konto. Du kannst sie jederzeit löschen, indem du die Websitedaten in deinem Browser löschst.',
  },
  s5: {
    title: '5. Konto und Anmeldung',
    p51: '5.1 Wenn du ein Konto erstellst, verarbeiten wir deinen Benutzernamen, deine E-Mail-Adresse und dein Passwort. Passwörter werden nur als scrypt-Hash gespeichert, nie im Klartext. Außerdem speichern wir das Erstellungsdatum des Kontos und ob die E-Mail-Adresse bestätigt ist.',
    p52: '5.2 Anmeldesitzungen werden in unserer SQLite-Datenbank gespeichert (gehashter Token, Konto, Erstellungs- und Ablaufzeit), für bis zu 14 Tage.',
    p53: '5.3 Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Bereitstellung des Kontos und des von dir gewünschten Dienstes).',
    p54: '5.4 Bei der Registrierung wird derzeit keine Bestätigungs-E-Mail versendet.',
  },
  s6: {
    title: '6. Anmeldung mit Google oder Facebook',
    p61: '6.1 Wenn du dich mit Google anmeldest, fragen wir die Berechtigungen „openid email profile“ an. Bei Facebook fragen wir „email“ und „public_profile“ an und lesen deine Facebook-Nutzer-ID, deinen Namen und deine E-Mail-Adresse.',
    p62: '6.2 Wir speichern den Namen des Anbieters und deine Nutzer-ID bei diesem Anbieter, verknüpft mit deinem Focus-Konto, sowie deine E-Mail-Adresse. Bei der ersten Registrierung über einen Anbieter speichern wir vorübergehend deine E-Mail-Adresse und einen vorgeschlagenen Benutzernamen (bis zu 15 Minuten).',
    p63: '6.3 Bei der Anmeldung über einen Anbieter erhält Google bzw. Meta technische Daten wie deine IP-Adresse und die Information, dass du dich bei Focus angemeldet hast. Für diese Verarbeitung gelten deren eigene Datenschutzbestimmungen.',
    p64: '6.4 Übermittlung in Drittländer: Google LLC und Meta Platforms, Inc. haben ihren Sitz in den USA. Beide verfügen derzeit über eine aktive Zertifizierung nach dem EU-US Data Privacy Framework, sodass sich die Übermittlung auf den Angemessenheitsbeschluss der Europäischen Kommission vom 10. Juli 2023 stützen kann (Art. 45 DSGVO). Falls diese Zertifizierung oder der Beschluss nicht mehr gilt, erfolgt die Übermittlung auf Grundlage anderer Garantien wie der EU-Standardvertragsklauseln (Art. 46 DSGVO).',
    p65: '6.5 Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Anmeldung auf deine Anfrage).',
  },
  s7: {
    title: '7. Gastmodus',
    p71: '7.1 Du kannst Focus im Gastmodus ohne Registrierung ausprobieren. Auf unserem Server wird ein temporäres Gastkonto angelegt, mit dem die im Gastmodus erstellten Daten (z. B. Notizen, Uploads, Brain-Dump-Einträge, Check-ins, Timer-Sitzungen, Fächer, die Woche, der Studienorganizer und Karteikarten) gespeichert werden.',
    p72: '7.2 Das Gastkonto und seine Daten, einschließlich hochgeladener Dateien, werden gelöscht, wenn du „Gast beenden“ wählst, wenn ein übrig gebliebenes Gast-Cookie in einem neuen Tab gefunden wird, nach 12 Stunden ohne Aktivität oder spätestens nach 24 Stunden. Der Server prüft alle 15 Minuten auf abgelaufene Gastkonten.',
  },
  s8: {
    title: '8. Deine Lerndaten und Inhalte',
    p81: '8.1 Wenn du angemeldet bist, speichern wir die von dir erstellten Lerndaten: Pomodoro-/Fokus-Sitzungen, Brain-Dump-Einträge, Energie-Check-ins (Energielevel und optional Stimmung und eine Notiz), Wochenreflexionen, Einstellungen für Übergangserinnerungen, Fächer, Planungseinstellungen, die Woche, den Studienorganizer, Karteikarten, Verknüpfungen zum Stundenplan sowie Lesefortschritt und Lernzeit bei Notizen.',
    p82: '8.2 Notizen: Du kannst Dateien wie Texte, Bilder, PDFs, Word- und PowerPoint-Dokumente hochladen. Wir speichern die Datei, ihren Namen, Typ, ihre Größe und das Upload-Datum, deine Themen sowie Vorschauen, die auf unserem eigenen Server erstellt werden (bei Word- und PowerPoint-Dateien mit LibreOffice auf unserem Server).',
    p83: '8.3 Check-ins und Reflexionen können persönliche Notizen über dein Befinden enthalten. Bitte gib keine sensiblen Informationen ein, die du nicht gespeichert haben möchtest.',
    p84: '8.4 Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO.',
  },
  s9: {
    title: '9. Teilen-Links',
    p91: '9.1 Du kannst für eine Notiz einen Teilen-Link (/share/n/...) erstellen. Jede Person, die den Link hat, kann diese Notiz ohne Anmeldung ansehen und öffnen, bis der Link abläuft oder du ihn widerrufst. Teilen-Links gelten höchstens 7 Tage. Unsere Datenbank speichert nur einen Hash des Link-Tokens.',
    p92: '9.2 Focus bietet außerdem Schaltflächen, die WhatsApp, Gmail oder Telegram mit dem eingefügten Teilen-Link öffnen. Diese Dienste werden nur geladen, wenn du die Schaltfläche anklickst; dann gelten deren eigene Datenschutzbestimmungen.',
    p93: '9.3 Teile nur Notizen, die du teilen darfst, und teile keine vertraulichen personenbezogenen Daten anderer Personen.',
  },
  s10: {
    title: '10. Texterkennung (OCR) und PDF-Anzeige',
    body: 'Die Texterkennung (tesseract.js) und die PDF-Anzeige (pdfjs-dist) laufen in deinem Browser. Die benötigten Programm- und Sprachdateien werden vom eigenen Server von Focus geladen, nicht von einem CDN eines Drittanbieters. Auch die Schriftarten werden von Focus selbst ausgeliefert. Bilder, die du zur Texterkennung einscannst, werden auf deinem Gerät verarbeitet.',
  },
  s11: {
    title: '11. Sicherheit und Missbrauchsschutz',
    body: 'Um Missbrauch zu verhindern, begrenzen wir wiederholte Anmelde-, Registrierungs- und Anbieter-Anmeldeversuche. Dafür speichern wir Zähler in unserer Datenbank, die mit deiner IP-Adresse und bei Anmeldeversuchen mit deiner E-Mail-Adresse verknüpft sind. Abgelaufene Zähler werden gelöscht. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse am Schutz der Konten und des Dienstes).',
  },
  s12: {
    title: '12. Browser-Benachrichtigungen',
    body: 'Wenn du Übergangserinnerungen mit Benachrichtigungen einschaltest, fragt dein Browser nach der Erlaubnis, Benachrichtigungen anzuzeigen. Die Benachrichtigungen werden von deinem Browser auf deinem Gerät angezeigt. Du kannst diese Erlaubnis jederzeit in deinen Browser-Einstellungen widerrufen.',
  },
  s13: {
    title: '13. Empfänger der Daten',
    body: 'Wir geben personenbezogene Daten nur weiter an: unseren Hosting-Anbieter [NAME UND STANDORT DES HOSTING-ANBIETERS] als Auftragsverarbeiter; Google oder Meta, nur wenn du deren Anmeldung wählst; Personen, denen du einen Teilen-Link gibst; und Behörden, wenn wir gesetzlich dazu verpflichtet sind.',
  },
  s14: {
    title: '14. Speicherdauer',
    p141: '14.1 Konto- und Lerndaten werden gespeichert, bis du sie löschst oder uns bittest, dein Konto zu löschen.',
    p142: '14.2 Anmeldesitzungen: bis zu 14 Tage. OAuth-Cookies: 10 bzw. 15 Minuten.',
    p143: '14.3 Teilen-Links: höchstens 7 Tage oder bis zum Widerruf.',
    p144: '14.4 Daten im Gastmodus: Löschung wie in Abschnitt 7 beschrieben.',
    p145: '14.5 Daten werden nur länger aufbewahrt, wenn das Gesetz es verlangt.',
  },
  s15: {
    title: '15. Kontolöschung',
    body: 'Derzeit gibt es in Focus keine Schaltfläche zum Löschen des Kontos. Um dein Konto und alle damit verbundenen Daten zu löschen, schreibe eine E-Mail an [DATENSCHUTZ-KONTAKT-E-MAIL] von der E-Mail-Adresse deines Kontos oder mit deinem Benutzernamen. Wir löschen dein Konto, deine Lerndaten, hochgeladenen Dateien und Teilen-Links, sofern wir nicht gesetzlich zur Aufbewahrung verpflichtet sind.',
  },
  s16: {
    title: '16. Datenlöschung für die Facebook-Anmeldung (Meta)',
    intro: 'Wenn du dich mit Facebook bei Focus angemeldet hast und deine Daten löschen möchtest:',
    a: '(a) Entferne Focus aus deinem Facebook-Konto: Facebook-Einstellungen > Apps und Websites > Focus > Entfernen.',
    b: '(b) Schreibe eine E-Mail an [DATENSCHUTZ-KONTAKT-E-MAIL] mit dem Betreff „Löschung meiner Facebook-Anmeldedaten“ und gib die E-Mail-Adresse oder den Benutzernamen deines Focus-Kontos an.',
    c: '(c) Wir löschen dein Focus-Konto, die gespeicherte Verknüpfung mit deiner Facebook-Nutzer-ID sowie alle zugehörigen Lerndaten und Dateien und bestätigen dir die Löschung, in der Regel innerhalb eines Monats.',
  },
  s17: {
    title: '17. Deine Rechte',
    body: 'Du hast das Recht auf: Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch gegen Verarbeitungen auf Grundlage berechtigter Interessen (Art. 21). Soweit eine Verarbeitung auf einer Einwilligung beruht, kannst du diese jederzeit mit Wirkung für die Zukunft widerrufen (Art. 7 Abs. 3 DSGVO). Zur Ausübung deiner Rechte wende dich an [DATENSCHUTZ-KONTAKT-E-MAIL].',
  },
  s18: {
    title: '18. Beschwerderecht',
    intro: 'Du hast das Recht, dich bei einer Datenschutzaufsichtsbehörde zu beschweren (Art. 77 DSGVO). Die für uns zuständige Behörde ist:',
    authority: 'Der Hessische Beauftragte für Datenschutz und Informationsfreiheit (HBDI)',
    address: 'Wilhelmstraße 7, 65185 Wiesbaden, Deutschland',
    website: 'https://datenschutz.hessen.de',
  },
  s19: {
    title: '19. Keine automatisierte Entscheidungsfindung',
    body: 'Wir verwenden keine automatisierte Entscheidungsfindung und kein Profiling im Sinne von Art. 22 DSGVO. Vorschläge in Focus, etwa eine Sitzungsdauer auf Grundlage deines Check-ins, sind einfache Lernhilfen und haben keine rechtliche oder ähnlich erhebliche Wirkung für dich.',
  },
  s20: {
    title: '20. Mindestalter',
    body: 'Focus-Konten richten sich an Personen ab 16 Jahren. Wenn du unter 16 bist, darfst du Focus mit einem Konto nur mit Einwilligung deiner Eltern oder Erziehungsberechtigten nutzen (Art. 8 DSGVO).',
  },
  s21: {
    title: '21. Änderungen dieser Datenschutzerklärung',
    body: 'Wir können diese Datenschutzerklärung anpassen, wenn sich Focus oder die Rechtslage ändert. Die aktuelle Fassung ist immer unter [APP-DOMAIN]/privacy abrufbar.',
  },
}
