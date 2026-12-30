export type StoredDocument = {
  revision: number
  updatedAt: string | null
  document: string
}

export interface LearningDocumentRepository {
  load(studentId: string): StoredDocument | null
  save(
    studentId: string,
    expectedRevision: number,
    nextRevision: number,
    updatedAt: string | null,
    document: string,
  ): boolean
}
