import type { WidenMessages } from './types'
import type { en } from './en'
import { auth } from './de/auth'
import { common } from './de/common'
import { dashboard } from './de/dashboard'
import { errors } from './de/errors'
import { home } from './de/home'
import { nav } from './de/nav'

export const de: WidenMessages<typeof en> = {
  nav,
  common,
  errors,
  auth,
  home,
  dashboard,
}
