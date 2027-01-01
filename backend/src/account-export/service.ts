import type { StudentView } from '../identity/accounts.js'
import type { DocumentFilter, DocumentView, TopicView } from '../notes/domain.js'
import type { LibraryResult } from '../notes/library.js'
import type { ViewerSlice } from '../planning/study-time.js'

export type AccountExportReaders = {
  studyModules: { list(studentId: string): unknown }
  planningSettings: { load(studentId: string): unknown }
  learningActivity: { load(studentId: string): unknown }
  studyOrganizer: { load(studentId: string): unknown }
  planning: {
    listOwnedFocusHistory(studentId: string): unknown
    listStudyTime(studentId: string): Promise<ViewerSlice[]>
  }
  notes: {
    listTopics(studentId: string): Promise<LibraryResult<TopicView[]>>
    listDocuments(studentId: string, filter: DocumentFilter): Promise<LibraryResult<DocumentView[]>>
  }
  brainDump: { list(studentId: string): unknown }
  checkIn: { list(studentId: string): unknown }
  reflection: { list(studentId: string): unknown }
  transitionWarnings: { read(studentId: string): unknown }
  flashcards: { load(studentId: string): Promise<unknown> }
}

export type AccountExport = {
  exportedAt: string
  account: {
    id: string
    username: string
    email: string
    isGuest: boolean
  }
  subjects: unknown
  planningSettings: unknown
  learningActivity: unknown
  studyOrganizer: unknown
  focusSessions: unknown
  notesStudyTime: Array<Omit<ViewerSlice, 'studentId'>>
  notes: {
    topics: TopicView[]
    documents: DocumentView[]
  }
  brainDump: unknown
  checkIns: unknown
  reflections: unknown
  transitionWarnings: unknown
  flashcards: unknown
}

export function createAccountExport(readers: AccountExportReaders, now: () => Date = () => new Date()) {
  return {
    async collect(student: StudentView): Promise<AccountExport> {
      const [topics, documents, studyTime, flashcards] = await Promise.all([
        readers.notes.listTopics(student.id),
        readers.notes.listDocuments(student.id, { kind: 'all' }),
        readers.planning.listStudyTime(student.id),
        readers.flashcards.load(student.id),
      ])

      return {
        exportedAt: now().toISOString(),
        account: {
          id: student.id,
          username: student.username,
          email: student.email,
          isGuest: student.isGuest,
        },
        subjects: readers.studyModules.list(student.id),
        planningSettings: readers.planningSettings.load(student.id),
        learningActivity: readers.learningActivity.load(student.id),
        studyOrganizer: readers.studyOrganizer.load(student.id),
        focusSessions: readers.planning.listOwnedFocusHistory(student.id),
        notesStudyTime: studyTime.map((slice) => ({
          documentId: slice.documentId,
          sliceId: slice.sliceId,
          createdAt: slice.createdAt,
          updatedAt: slice.updatedAt,
          seconds: slice.seconds,
        })),
        notes: {
          topics: topics.ok ? topics.value : [],
          documents: documents.ok ? documents.value : [],
        },
        brainDump: readers.brainDump.list(student.id),
        checkIns: readers.checkIn.list(student.id),
        reflections: readers.reflection.list(student.id),
        transitionWarnings: readers.transitionWarnings.read(student.id),
        flashcards,
      }
    },
  }
}

export type AccountExportService = ReturnType<typeof createAccountExport>
