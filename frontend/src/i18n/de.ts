import type { WidenMessages } from './types'
import type { en } from './en'
import { account } from './de/account'
import { auth } from './de/auth'
import { brainDump } from './de/brainDump'
import { checkIn } from './de/checkIn'
import { common } from './de/common'
import { dashboard } from './de/dashboard'
import { errors } from './de/errors'
import { flashcards } from './de/flashcards'
import { home } from './de/home'
import { impressum } from './de/impressum'
import { legal } from './de/legal'
import { modules } from './de/modules'
import { nav } from './de/nav'
import { privacy } from './de/privacy'
import { notes } from './de/notes'
import { performance } from './de/performance'
import { reflection } from './de/reflection'
import { study } from './de/study'
import { terms } from './de/terms'
import { timer } from './de/timer'
import { timetable } from './de/timetable'
import { transition } from './de/transition'

export const de: WidenMessages<typeof en> = {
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
}
