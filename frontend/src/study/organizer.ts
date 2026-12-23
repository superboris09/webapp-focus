import { t } from '../i18n/translate'
import { isModuleId, isRecord } from '../modules/module.validation'

export const STATUSES = { open: 'open', enrolled: 'enrolled', exam: 'exam', passed: 'passed', failed: 'failed' } as const
export const CATEGORIES = { required: 'required', elective: 'elective', general: 'general', project: 'project', thesis: 'thesis' } as const
const STATUS_KEYS = { open: 'study.statusOpen', enrolled: 'study.statusEnrolled', exam: 'study.statusExam', passed: 'study.statusPassed', failed: 'study.statusFailed' } as const
const CATEGORY_KEYS = { required: 'study.categoryRequired', elective: 'study.categoryElective', general: 'study.categoryGeneral', project: 'study.categoryProject', thesis: 'study.categoryThesis' } as const
export function statusLabel(status: keyof typeof STATUSES) { return t(STATUS_KEYS[status]) }
export function categoryLabel(category: keyof typeof CATEGORIES) { return t(CATEGORY_KEYS[category]) }
export type StudyProfile = {
  university: string; program: string; regulations: string; regulationsConfirmed: boolean
  currentSemester: number; graduationSemester: number; averageGrade: number | null; totalCredits: number | null
}
export type OrganizerModule = {
  id: string; focusModuleId: string | null; name: string; credits: number
  category: keyof typeof CATEGORIES; status: keyof typeof STATUSES; semester: number | null
  originalSemester?: number | null
  catalogModuleId?: string
}
export type RequirementGroup = { id: string; name: string; minCredits: number; maxCredits: number; catalogId: string }
export type OrganizerDocument = { version: 1 | 2; revision: number; profile: StudyProfile; modules: OrganizerModule[]; requirementGroups?: RequirementGroup[]; confirmedCatalogId?: string }
export const emptyOrganizer = (): OrganizerDocument => ({ version: 2, revision: 0, profile: {
  university: '', program: '', regulations: '', regulationsConfirmed: false,
  currentSemester: 1, graduationSemester: 6, averageGrade: null, totalCredits: null,
}, modules: [] })

function text(value: unknown, label: string, required = false): string {
  if (typeof value !== 'string' || value.trim().length > 160 || (required && !value.trim())) throw new Error(t(required ? 'study.errorTextRequired' : 'study.errorTextMax', { label }))
  return value.trim()
}
function semester(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 60) throw new Error(t('study.errorSemester'))
  return value
}
function credits(value: unknown, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > max || Math.round(value * 10) / 10 !== value) throw new Error(t('study.errorCredits', { max }))
  return value
}
export function normalizeProfile(value: unknown): StudyProfile {
  if (!isRecord(value) || typeof value.regulationsConfirmed !== 'boolean') throw new Error(t('study.errorProfile'))
  const currentSemester = semester(value.currentSemester), graduationSemester = semester(value.graduationSemester)
  if (graduationSemester < currentSemester) throw new Error(t('study.errorGraduationBeforeCurrent'))
  if (value.averageGrade !== null && (typeof value.averageGrade !== 'number' || !Number.isFinite(value.averageGrade) || value.averageGrade <= 0 || value.averageGrade > 100)) throw new Error(t('study.errorGrade'))
  return { university: text(value.university, t('study.fieldUniversity')), program: text(value.program, t('study.fieldProgram')),
    regulations: text(value.regulations, t('study.fieldRegulations')), regulationsConfirmed: value.regulationsConfirmed,
    currentSemester, graduationSemester, averageGrade: value.averageGrade as number | null,
    totalCredits: value.totalCredits === null ? null : credits(value.totalCredits, 1000) }
}
export const moduleNameKey = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de')
export function normalizeOrganizerModule(value: unknown): OrganizerModule {
  if (!isRecord(value) || !isModuleId(value.id) || (value.focusModuleId !== null && !isModuleId(value.focusModuleId))
    || typeof value.category !== 'string' || typeof value.status !== 'string'
    || !Object.hasOwn(CATEGORIES, value.category) || !Object.hasOwn(STATUSES, value.status)) throw new Error(t('study.errorModule'))
  const planned = value.semester === null ? null : semester(value.semester)
  if (value.status === 'passed' && planned !== null) throw new Error(t('study.errorPassedPlanning'))
  return { id: value.id, focusModuleId: value.focusModuleId as string | null, name: text(value.name, t('study.fieldModuleName'), true),
    credits: credits(value.credits, 60), category: value.category as OrganizerModule['category'],
    status: value.status as OrganizerModule['status'], semester: planned,
    ...(Object.hasOwn(value, 'originalSemester') ? { originalSemester: value.originalSemester === null ? null : semester(value.originalSemester) } : {}),
    ...(Object.hasOwn(value, 'catalogModuleId') ? { catalogModuleId: text(value.catalogModuleId, t('study.fieldCatalogModuleId'), true) } : {}) }
}
export function parseOrganizer(value: unknown): OrganizerDocument {
  if (!isRecord(value) || (value.version !== 1 && value.version !== 2) || !Number.isSafeInteger(value.revision) || (value.revision as number) < 0 || !Array.isArray(value.modules)) throw new Error(t('study.errorOrganizerFormat'))
  const profile = normalizeProfile(value.profile), modules = value.modules.map(normalizeOrganizerModule)
  for (const keys of [modules.map(m => m.id), modules.map(m => moduleNameKey(m.name)), modules.flatMap(m => m.focusModuleId ? [m.focusModuleId] : [])]) {
    if (new Set(keys).size !== keys.length) throw new Error(t('study.errorDuplicate'))
  }
  let requirementGroups: RequirementGroup[] | undefined
  if (Object.hasOwn(value, 'requirementGroups')) {
    if (!Array.isArray(value.requirementGroups)) throw new Error(t('study.errorRequirementGroups'))
    requirementGroups = value.requirementGroups.map(group => {
      if (!isRecord(group)) throw new Error(t('study.errorRequirementGroup'))
      const minCredits = credits(group.minCredits, 1000), maxCredits = credits(group.maxCredits, 1000)
      if (minCredits > maxCredits) throw new Error(t('study.errorCreditRange'))
      return { id: text(group.id, t('study.fieldGroupId'), true), name: text(group.name, t('study.fieldGroupName'), true), minCredits, maxCredits, catalogId: text(group.catalogId, t('study.fieldCatalogId'), true) }
    })
    if (new Set(requirementGroups.map(g => g.id)).size !== requirementGroups.length) throw new Error(t('study.errorDuplicateGroups'))
  }
  const catalogKeys = modules.flatMap(m => m.catalogModuleId ? [m.catalogModuleId] : [])
  if (new Set(catalogKeys).size !== catalogKeys.length) throw new Error(t('study.errorDuplicateCatalog'))
  return { version: value.version, revision: value.revision as number, profile, modules,
    ...(requirementGroups ? { requirementGroups } : {}),
    ...(Object.hasOwn(value, 'confirmedCatalogId') ? { confirmedCatalogId: text(value.confirmedCatalogId, t('study.fieldCatalogId'), true) } : {}) }
}
/** Freeze the known original placement before status changes clear only the actual plan. */
export function changeModuleStatus(module: OrganizerModule, status: OrganizerModule['status']): OrganizerModule {
  return { ...module, status, originalSemester: originalSemesterOf(module), semester: status === 'passed' ? null : module.semester }
}
export function originalSemesterOf(module: OrganizerModule): number | null {
  return Object.hasOwn(module, 'originalSemester') ? module.originalSemester ?? null : module.semester
}
const sumCredits = (modules: readonly OrganizerModule[]) => modules.reduce((sum, m) => sum + Math.round(m.credits * 10), 0) / 10
export function studyProgress(document: OrganizerDocument) {
  const passed = sumCredits(document.modules.filter(m => m.status === 'passed'))
  return { passed, recorded: sumCredits(document.modules), open: sumCredits(document.modules.filter(m => m.status !== 'passed')),
    remaining: document.profile.totalCredits === null ? null : Math.max(0, Math.round((document.profile.totalCredits - passed) * 10) / 10),
    percent: document.profile.totalCredits === null ? null : Math.min(100, Math.round(passed / document.profile.totalCredits * 100)) }
}
export function semesterNumbers(profile: StudyProfile) {
  return Array.from({ length: profile.graduationSemester - profile.currentSemester + 1 }, (_, i) => profile.currentSemester + i)
}
export function semesterLoad(modules: readonly OrganizerModule[], number: number) {
  return sumCredits(modules.filter(m => m.status !== 'passed' && m.semester === number))
}
export type SemesterProposal = { source: string; assignments: { id: string; semester: number }[] }
/** Only distributes unassigned modules. No catalog, eligibility or availability assumptions. */
export function proposeSemesters(document: OrganizerDocument): SemesterProposal {
  const numbers = semesterNumbers(document.profile)
  const loads = new Map(numbers.map(n => [n, semesterLoad(document.modules, n)]))
  const assignments = document.modules.filter(m => m.status !== 'passed' && m.semester === null)
    .sort((a, b) => b.credits - a.credits || a.id.localeCompare(b.id)).map(m => {
      const target = [...numbers].sort((a, b) => loads.get(a)! - loads.get(b)! || a - b)[0]
      loads.set(target, loads.get(target)! + m.credits)
      return { id: m.id, semester: target }
    })
  return { source: JSON.stringify(document), assignments }
}
export function acceptSemesterProposal(document: OrganizerDocument, proposal: SemesterProposal): OrganizerDocument {
  if (JSON.stringify(document) !== proposal.source) throw new Error(t('study.errorProposalStale'))
  const expected = proposeSemesters(document)
  if (JSON.stringify(expected) !== JSON.stringify(proposal)) throw new Error(t('study.errorProposalInvalid'))
  return parseOrganizer({ ...document, modules: document.modules.map(m => ({ ...m,
    semester: proposal.assignments.find(a => a.id === m.id)?.semester ?? m.semester })) })
}
