import type { StudyModule } from '../../modules/module.types'
import type { LearningBlock } from './types'
import type { ResolvedCommitment } from '../planning/engine/types'
import type { PreviewBlock } from '../planning/preview'
import { weekDays } from './calendar'
import { t } from '../../i18n/translate'

export type CalendarEntry = {
  kind: 'saved' | 'commitment' | 'proposal'
  key: string
  id: string
  date: string
  startTime: string
  endTime: string
  title: string
  goal: string
  source?: LearningBlock['source']
  lane: number
  lanes: number
}

/** Shared chronological order for grid/list; overlapping protected appointments remain individually reachable. */
export function calendarEntries(week: string, blocks: readonly LearningBlock[], modules: readonly StudyModule[],
  commitments: readonly ResolvedCommitment[] = [], proposals: readonly PreviewBlock[] = []): CalendarEntry[] {
  const days = weekDays(week)
  const name = (id: string) => modules.find(module => module.id === id)?.name ?? t('timetable.deletedModule')
  const entries: CalendarEntry[] = [
    ...blocks.map(block => ({ ...block, kind: 'saved' as const, key: `saved/${block.id}`, title: name(block.moduleId) })),
    ...commitments.map(commitment => ({ ...commitment, id: commitment.occurrenceId, goal: '', kind: 'commitment' as const,
      key: `commitment/${commitment.occurrenceId}` })),
    ...proposals.map(proposal => ({ ...proposal, id: proposal.proposalId, kind: 'proposal' as const, key: `proposal/${proposal.proposalId}`, title: name(proposal.moduleId) })),
  ].filter(entry => entry.date >= days[0] && entry.date <= days[6]).map(entry => ({ ...entry, lane: 0, lanes: 1 }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.key.localeCompare(b.key))
  for (const date of days) {
    let cluster: CalendarEntry[] = [], ends: string[] = [], clusterEnd = ''
    const finish = () => { for (const entry of cluster) entry.lanes = ends.length; cluster = []; ends = []; clusterEnd = '' }
    for (const entry of entries.filter(entry => entry.date === date)) {
      if (cluster.length && entry.startTime >= clusterEnd) finish()
      let lane = ends.findIndex(end => end <= entry.startTime)
      if (lane < 0) lane = ends.length
      ends[lane] = entry.endTime
      entry.lane = lane
      cluster.push(entry)
      if (entry.endTime > clusterEnd) clusterEnd = entry.endTime
    }
    finish()
  }
  return entries
}
