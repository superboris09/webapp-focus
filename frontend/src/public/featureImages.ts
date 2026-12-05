import brainDump from '../assets/guide/brain-dump.webp'
import brainDumpDepth from '../assets/guide/brain-dump.depth.png'
import checkIn from '../assets/guide/check-in.webp'
import checkInDepth from '../assets/guide/check-in.depth.png'
import notes from '../assets/guide/notes.webp'
import notesDepth from '../assets/guide/notes.depth.png'
import performance from '../assets/guide/performance.webp'
import performanceDepth from '../assets/guide/performance.depth.png'
import pomodoro from '../assets/guide/pomodoro.webp'
import pomodoroDepth from '../assets/guide/pomodoro.depth.png'
import reflection from '../assets/guide/reflection.webp'
import reflectionDepth from '../assets/guide/reflection.depth.png'

export type GuideImage = {
  src: string
  depth: string
}

/** Demo screenshots for the features that work today. Locked features have no picture. */
export const FEATURE_IMAGES: Record<string, GuideImage> = {
  pomodoro: { src: pomodoro, depth: pomodoroDepth },
  performance: { src: performance, depth: performanceDepth },
  notes: { src: notes, depth: notesDepth },
  'brain-dump': { src: brainDump, depth: brainDumpDepth },
  'check-in': { src: checkIn, depth: checkInDepth },
  reflection: { src: reflection, depth: reflectionDepth },
}
