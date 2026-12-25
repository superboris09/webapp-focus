import type { WidenMessages } from '../types'
import type { legal as EnLegal } from '../en/legal'

export const legal: WidenMessages<typeof EnLegal> = {
  signupNoticeBefore: 'Mit der Registrierung stimmst du unseren ',
  signupTerms: 'Nutzungsbedingungen (AGB)',
  signupNoticeMid: ' zu und nimmst unsere ',
  signupPrivacy: 'Datenschutzerklärung',
  signupNoticeAfter: ' zur Kenntnis.',
}
