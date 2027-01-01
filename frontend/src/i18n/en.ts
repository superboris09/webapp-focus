import { account } from './en/account'
import { auth } from './en/auth'
import { brainDump } from './en/brainDump'
import { checkIn } from './en/checkIn'
import { common } from './en/common'
import { dashboard } from './en/dashboard'
import { errors } from './en/errors'
import { flashcards } from './en/flashcards'
import { home } from './en/home'
import { impressum } from './en/impressum'
import { legal } from './en/legal'
import { modules } from './en/modules'
import { nav } from './en/nav'
import { privacy } from './en/privacy'
import { notes } from './en/notes'
import { performance } from './en/performance'
import { reflection } from './en/reflection'
import { study } from './en/study'
import { terms } from './en/terms'
import { timer } from './en/timer'
import { timetable } from './en/timetable'
import { transition } from './en/transition'

export const en = {
  nav,
  account,
  common,
  errors,
  auth,
  home,
  terms,
  impressum,
  privacy,
  legal,
  dashboard,
  timer,
  transition,
  performance,
  notes,
  brainDump,
  checkIn,
  reflection,
  flashcards,
  study,
  timetable,
  modules,
} as const
