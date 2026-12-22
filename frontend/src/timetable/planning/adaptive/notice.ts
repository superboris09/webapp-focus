import { t } from '../../../i18n/translate'
import type { AdaptivePlan } from './types'
import { sessionStatus } from '../../sessions/selectors'
import { normalizeStudySessions } from '../../sessions/validation'

/** Presentation only: never generates changes or modifies the planning result. */
export function adaptiveNotice(analysis: AdaptivePlan | null) {
  let missingFeedback = 0
  if (analysis) {
    const sessions = normalizeStudySessions(analysis.input.sessions ?? [], { planningInstant: analysis.input.planningInstant })
    for (const block of analysis.input.existingBlocks) {
      if (block.date < analysis.plan.weekStart || block.date > analysis.plan.weekEnd) continue
      try {
        if (sessionStatus(block, sessions, analysis.input.planningInstant, analysis.plan.timeZone) === 'feedback-open') missingFeedback++
      } catch { /* Invalid time data is reported by the planning controller. */ }
    }
  }
  const kind = !analysis ? 'none'
    : analysis.needsAttention && analysis.changes.length > 0 ? 'changes'
    : analysis.needsAttention && analysis.protectedConflicts.length > 0 ? 'conflict'
    : analysis.needsAttention && analysis.plan.unplannedMinutes > 0 ? 'shortfall'
    : missingFeedback > 0 ? 'feedback' : 'none'
  const title = { changes: t('timetable.adaptive.noticeChanges'), shortfall: t('timetable.adaptive.noticeShortfall'),
    conflict: t('timetable.adaptive.noticeConflict'), feedback: t('timetable.adaptive.noticeFeedback'), none: t('timetable.adaptive.noticeNone') }[kind]
  return { kind, title, missingFeedback }
}
