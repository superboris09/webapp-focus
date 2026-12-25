export const impressum = {
  kicker: 'Legal Notice',
  title: 'LEGAL NOTICE (IMPRESSUM)',
  ddg: 'Information pursuant to § 5 DDG (German Digital Services Act)',
  operatorName: 'Focus GbR',
  represented: "represented by its partners: Boris Dasgupta and [BATU'S FULL LEGAL NAME]",
  street: '[STREET AND HOUSE NUMBER, OR C/O ADDRESS OF AN IMPRESSUM SERVICE]',
  postal: '[POSTAL CODE, e.g. 61440] Oberursel (Taunus)',
  country: 'Germany',
  contactTitle: 'Contact',
  email: 'Email: [CONTACT EMAIL]',
  secondChannelNote: '[SECOND FAST CONTACT CHANNEL – USE ONE OF THE TWO LINES:]',
  phone: 'Phone: [PHONE NUMBER]',
  or: 'OR',
  contactForm: 'Contact form: [APP DOMAIN]/contact',
  vatNote: '[ONLY IF YOU HAVE ONE – OTHERWISE DELETE THIS SECTION:]',
  vat: 'VAT identification number pursuant to § 27a UStG: [VAT ID]',
  registerNote: '[ONLY IF FOCUS IS ENTERED IN A REGISTER, e.g. AS A UG OR GMBH – OTHERWISE DELETE:]',
  registerEntry: 'Register entry: registered with [REGISTER COURT]',
  registerNumber: 'Registration number: [HRB NUMBER]',
  editorialNote:
    '[ONLY IF FOCUS OFFERS JOURNALISTIC OR EDITORIAL CONTENT, e.g. A BLOG OR STUDY ARTICLES – OTHERWISE DELETE:]',
  editorialTitle: 'Responsible for journalistic and editorial content pursuant to § 18(2) MStV:',
  editorialName: '[FULL NAME]',
  editorialAddress: '[ADDRESS AS ABOVE]',
  dsaTitle: 'Single point of contact under the EU Digital Services Act (Art. 11 and 12 DSA)',
  dsaContact: 'For authorities and for users: [DSA CONTACT EMAIL]',
  dsaLanguages: 'Languages in which requests are handled: German and English',
  dsaReport:
    'You can also use this address to report illegal or infringing content, for example content published through share links (/share/n/...).',
  vsbgTitle: 'Consumer dispute resolution (§ 36 VSBG)',
  vsbgBody:
    'We are neither willing nor obliged to take part in dispute resolution proceedings before a consumer arbitration board.',
  copyrightTitle: 'Copyright',
  copyrightBody:
    'The content and works on these pages created by the operator are protected by German copyright law. Users keep the rights to the content they upload.',
  liabilityTitle: 'Liability for content and links',
  liabilityBody:
    'We are responsible for our own content on these pages under the general laws. For content that users upload or make available through share links, we are responsible under the rules of the Digital Services Act once we become aware of illegal content. Our website may contain links to external third-party websites whose content we do not control. The respective provider is always responsible for that third-party content.',
} as const

/** English Legal Notice states that the German version is legally binding. */
export const impressumBindingNote =
  'The German version of this legal notice is the legally binding version.'
