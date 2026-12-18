import type { ReactNode } from 'react'
import type { LearningBlock } from '../learning-blocks/types'
import { displayDate } from '../learning-blocks/calendar'
import CompactList from '../ui/CompactList'

export type MissingFeedbackBlock = Pick<LearningBlock, 'id' | 'moduleId' | 'date' | 'startTime' | 'endTime'> & { moduleName?: string }
export default function MissingFeedbackList({ blocks, moduleName, onOpen, disabled, renderEditor }: {
  blocks: readonly MissingFeedbackBlock[]; moduleName: (id: string) => string; onOpen: (id: string) => void; disabled: boolean; renderEditor?: (id: string) => ReactNode
}) {
  return <CompactList items={blocks} label="offenen Rückmeldungen" className="feedback-list" disabled={disabled} renderItem={block => <li key={block.id}>
    <div className="feedback-row">
      <div><strong>{block.moduleName ?? moduleName(block.moduleId)}</strong><span>Geplant: <time dateTime={block.date}>{displayDate(block.date)}</time> · {block.startTime}–{block.endTime}</span><span className="session-status">Rückmeldung offen</span></div>
      <button type="button" disabled={disabled} onClick={() => onOpen(block.id)}>Rückmeldung erfassen</button>
    </div>
    {renderEditor?.(block.id)}
  </li>} />
}
