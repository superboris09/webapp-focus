export const NOTE_DRAG_TYPE = 'application/x-focus-documents'

export function writeDragIds(transfer: DataTransfer, ids: readonly string[]) {
  const payload = JSON.stringify(ids)
  transfer.setData(NOTE_DRAG_TYPE, payload)
  transfer.setData('text/plain', payload)
  transfer.effectAllowed = 'move'
}

export function readDragIds(transfer: DataTransfer): string[] {
  const raw = transfer.getData(NOTE_DRAG_TYPE) || transfer.getData('text/plain')
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) return parsed
  } catch {
    /* not a note drag */
  }
  return []
}

export function dragHasFiles(transfer: DataTransfer): boolean {
  return Array.from(transfer.types).includes('Files')
}

export function dragHasNotes(transfer: DataTransfer): boolean {
  return Array.from(transfer.types).includes(NOTE_DRAG_TYPE)
}
