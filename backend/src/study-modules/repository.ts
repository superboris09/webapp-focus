import type { StudyModule } from './domain.js'

export type StudyModuleSet = {
  revision: number
  modules: StudyModule[]
}

export interface StudyModuleRepository {
  load(studentId: string): StudyModuleSet
  find(studentId: string, id: string): StudyModule | null
  findAny(id: string): { studentId: string; module: StudyModule } | null
  insert(studentId: string, module: StudyModule, nextRevision: number, updatedAt: string): void
  update(studentId: string, module: StudyModule, nextRevision: number, updatedAt: string): boolean
  remove(studentId: string, id: string, nextRevision: number, updatedAt: string): boolean
  replaceAll(studentId: string, modules: StudyModule[], expectedRevision: number, nextRevision: number, updatedAt: string): boolean
}
