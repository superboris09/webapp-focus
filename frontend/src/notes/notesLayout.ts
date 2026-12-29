import { useEffect, useState } from 'react'
import {
  SIDEBAR_STORAGE_KEY,
  sidebarStateFromStored,
  type NoteDocument,
  type ReadingProgress,
  type SidebarState,
} from './notesModel'

export function applyProgress(
  id: string,
  progress: ReadingProgress,
  setDocuments: (update: (current: NoteDocument[]) => NoteDocument[]) => void,
  setOpened: (update: (current: NoteDocument | null) => NoteDocument | null) => void,
) {
  const merge = (document: NoteDocument): NoteDocument => (document.id === id ? { ...document, progress } : document)
  setDocuments((current) => current.map(merge))
  setOpened((current) => (current && current.id === id ? { ...current, progress } : current))
}

export function readSidebar(): SidebarState {
  try {
    return sidebarStateFromStored(localStorage.getItem(SIDEBAR_STORAGE_KEY))
  } catch {
    return 'open'
  }
}

export function writeSidebar(state: SidebarState) {
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, state)
  } catch {
    /* Private mode can reject the write. The toggle still works for this visit. */
  }
}

export function useMinWidth(px: number) {
  const query = `(min-width: ${px}px)`
  const [matches, setMatches] = useState(() => (typeof window === 'undefined' ? true : window.matchMedia(query).matches))
  useEffect(() => {
    if (typeof window === 'undefined') return
    const media = window.matchMedia(query)
    const apply = () => setMatches(media.matches)
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [query])
  return matches
}
