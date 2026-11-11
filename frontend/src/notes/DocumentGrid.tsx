import MacPreviewCard from './MacPreviewCard'
import { writeDragIds } from './noteDrag'
import type { NoteDocument, SelectMode } from './notesModel'

type Props = {
  documents: readonly NoteDocument[]
  selected: readonly string[]
  selecting: boolean
  shareId: string | null
  reduced: boolean
  onOpen: (id: string) => void
  onSelect: (mode: SelectMode, id: string) => void
  onToggleShare: (id: string) => void
  onShareClose: () => void
  onNeedSignIn: () => void
}

export default function DocumentGrid({
  documents,
  selected,
  selecting,
  shareId,
  reduced,
  onOpen,
  onSelect,
  onToggleShare,
  onShareClose,
  onNeedSignIn,
}: Props) {
  return (
    <div className="notes-grid" role="list">
      {documents.map((document) => (
        <div role="listitem" key={document.id}>
          <MacPreviewCard
            document={document}
            selected={selected.includes(document.id)}
            selecting={selecting}
            shareOpen={shareId === document.id}
            reduced={reduced}
            onOpen={() => onOpen(document.id)}
            onSelect={(mode) => onSelect(mode, document.id)}
            onToggleShare={() => onToggleShare(document.id)}
            onShareClose={onShareClose}
            onNeedSignIn={onNeedSignIn}
            onDragStart={(event) => {
              const ids = selected.includes(document.id) && selected.length > 0 ? selected : [document.id]
              writeDragIds(event.dataTransfer, ids)
            }}
          />
        </div>
      ))}
    </div>
  )
}
