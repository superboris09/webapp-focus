import type { WidenMessages } from '../types'
import type { impressum as EnImpressum } from '../en/impressum'

export const impressum: WidenMessages<typeof EnImpressum> = {
  kicker: 'Impressum',
  title: 'IMPRESSUM',
  ddg: 'Angaben gemäß § 5 DDG',
  operatorName: 'Focus GbR',
  represented: 'vertreten durch die Gesellschafter: Boris Dasgupta und [VOLLSTÄNDIGER NAME VON BATU]',
  street: '[STRASSE UND HAUSNUMMER ODER C/O-ANSCHRIFT EINES IMPRESSUMSSERVICE]',
  postal: '[PLZ, z. B. 61440] Oberursel (Taunus)',
  country: 'Deutschland',
  contactTitle: 'Kontakt',
  email: 'E-Mail: [KONTAKT-E-MAIL]',
  secondChannelNote: '[ZWEITER SCHNELLER KONTAKTWEG – EINE DER BEIDEN ZEILEN VERWENDEN:]',
  phone: 'Telefon: [TELEFONNUMMER]',
  or: 'ODER',
  contactForm: 'Kontaktformular: [APP-DOMAIN]/contact',
  vatNote: '[NUR WENN VORHANDEN – SONST DIESEN ABSCHNITT LÖSCHEN:]',
  vat: 'Umsatzsteuer-Identifikationsnummer gemäß § 27a UStG: [UST-IDNR.]',
  registerNote: '[NUR WENN FOCUS IN EINEM REGISTER EINGETRAGEN IST, z. B. ALS UG ODER GMBH – SONST LÖSCHEN:]',
  registerEntry: 'Registereintrag: Eintragung im [REGISTERGERICHT]',
  registerNumber: 'Registernummer: [HRB-NUMMER]',
  editorialNote:
    '[NUR WENN FOCUS JOURNALISTISCH-REDAKTIONELLE INHALTE ANBIETET, z. B. EINEN BLOG ODER LERNARTIKEL – SONST LÖSCHEN:]',
  editorialTitle: 'Verantwortlich für journalistisch-redaktionelle Inhalte gemäß § 18 Abs. 2 MStV:',
  editorialName: '[VOLLSTÄNDIGER NAME]',
  editorialAddress: '[ANSCHRIFT WIE OBEN]',
  dsaTitle: 'Zentrale Kontaktstelle nach dem EU Digital Services Act (Art. 11 und 12 DSA)',
  dsaContact: 'Für Behörden und für Nutzerinnen und Nutzer: [DSA-KONTAKT-E-MAIL]',
  dsaLanguages: 'Sprachen, in denen Anfragen bearbeitet werden: Deutsch und Englisch',
  dsaReport:
    'Hier können auch rechtswidrige oder rechteverletzende Inhalte gemeldet werden, z. B. über Teilen-Links (/share/n/...) veröffentlichte Inhalte.',
  vsbgTitle: 'Verbraucherstreitbeilegung (§ 36 VSBG)',
  vsbgBody:
    'Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.',
  copyrightTitle: 'Urheberrecht',
  copyrightBody:
    'Die Inhalte und Werke auf diesen Seiten, die vom Betreiber erstellt wurden, unterliegen dem deutschen Urheberrecht. Nutzerinnen und Nutzer behalten die Rechte an den von ihnen hochgeladenen Inhalten.',
  liabilityTitle: 'Haftung für Inhalte und Links',
  liabilityBody:
    'Für eigene Inhalte auf diesen Seiten sind wir nach den allgemeinen Gesetzen verantwortlich. Für Inhalte, die Nutzerinnen und Nutzer hochladen oder über Teilen-Links bereitstellen, sind wir nach den Vorschriften des Digital Services Act verantwortlich, sobald wir von rechtswidrigen Inhalten Kenntnis erlangen. Unsere Website kann Links zu externen Websites Dritter enthalten, auf deren Inhalte wir keinen Einfluss haben. Für diese fremden Inhalte ist stets der jeweilige Anbieter verantwortlich.',
}
