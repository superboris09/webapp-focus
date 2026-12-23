import { t } from '../../i18n/translate'
import { mondayOf, daysBetween } from './dates'
import { sumModuleHours, toExamInput, writeExamThisTerm } from './examRecommendation'
import { INSIGHTS_CONFIG, type InsightsConfig } from './config'
import type { Chapter, InsightsSnapshot, NextAction, StudyModule } from './types'

const MINUTES = 15 as const

function chapterFor(snapshot: InsightsSnapshot, moduleId: string): Chapter | null {
  const chapters = snapshot.chapters
    .filter((chapter) => chapter.moduleId === moduleId)
    .sort((left, right) => left.order - right.order)
  return (
    chapters.find((chapter) => chapter.status === 'in_progress') ??
    chapters.find((chapter) => chapter.status === 'not_started') ??
    null
  )
}

function shortChapter(title: string) {
  const head = title.split(':')[0]?.trim() ?? title
  return /^chapter\s+\d+/i.test(head) ? head : title
}

function actionMessage(module: StudyModule, daysLeft: number | null, chapter: Chapter | null) {
  const next = chapter
    ? t('performance.nextChapter', { chapter: shortChapter(chapter.title) })
    : t('performance.nextSession')
  if (daysLeft === null) return t('performance.actionPlain', { name: module.name, next })
  return t('performance.actionHelp', { name: module.name, next })
}

function moduleWithMostFocus(snapshot: InsightsSnapshot, today: string): StudyModule | null {
  if (snapshot.modules.length === 0) return null
  const start = mondayOf(today)
  let best = snapshot.modules[0]
  let bestHours = sumModuleHours(snapshot.dailyStudy, best.id, start, today)
  for (const module of snapshot.modules.slice(1)) {
    const hours = sumModuleHours(snapshot.dailyStudy, module.id, start, today)
    if (hours > bestHours) {
      best = module
      bestHours = hours
    }
  }
  return best
}

/** Exactly one next step. `today` is passed in; this does not read the clock. */
export function pickNextAction(
  snapshot: InsightsSnapshot,
  today: string,
  cfg: InsightsConfig = INSIGHTS_CONFIG,
): NextAction {
  const upcoming = snapshot.modules.filter(
    (module) => module.exam && daysBetween(today, module.exam.date) >= 0,
  )

  if (upcoming.length === 0) {
    const module = moduleWithMostFocus(snapshot, today)
    if (!module) {
      return {
        moduleId: null,
        chapterId: null,
        minutes: MINUTES,
        message: t('performance.noSessionsWeek'),
      }
    }
    const chapter = chapterFor(snapshot, module.id)
    return {
      moduleId: module.id,
      chapterId: chapter?.id ?? null,
      minutes: MINUTES,
      message: actionMessage(module, null, chapter),
    }
  }

  const ranked = upcoming
    .map((module) => {
      const recommendation = writeExamThisTerm(toExamInput(snapshot, module.id, today, cfg), cfg)
      return { module, recommendation }
    })
    .sort((left, right) => {
      if (left.recommendation.score !== right.recommendation.score) {
        return left.recommendation.score - right.recommendation.score
      }
      return left.module.exam!.date < right.module.exam!.date ? -1 : left.module.exam!.date > right.module.exam!.date ? 1 : 0
    })

  const chosen = ranked[0]
  const chapter = chapterFor(snapshot, chosen.module.id)
  return {
    moduleId: chosen.module.id,
    chapterId: chapter?.id ?? null,
    minutes: MINUTES,
    message: actionMessage(chosen.module, chosen.recommendation.daysLeft, chapter),
  }
}
