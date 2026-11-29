import { moduleNameKey, type OrganizerModule, type RequirementGroup } from './organizer'

export type CatalogModule = { id: string; name: string; credits: number; semester: number; category: OrganizerModule['category']; aliases: string[] }
export type StudyCatalog = {
  id: string; university: string; program: string; regulations: string; checkedAt: string
  totalCredits: number; sources: { title: string; url: string; pages: string }[]
  differences: string[]; modules: CatalogModule[]; groups: RequirementGroup[]
}
const catalogId = 'tu-darmstadt-mb-se-po2021-2021-IV'
const module = (semester: number, id: string, name: string, credits: number, aliases: string[] = [], category: OrganizerModule['category'] = 'required'): CatalogModule => ({ id: `${catalogId}/${id}`, name, credits, semester, aliases, category })

/** Verified against Anhang I, Stand 04.02.2021, pages 7–9 (PDF indices 6–8).
 * Version-specific catalog, not a claim about future PO amendments or individual eligibility.
 */
export const TU_DARMSTADT_CATALOG: StudyCatalog = {
  id: catalogId, university: 'TU Darmstadt', program: 'Bachelor Maschinenbau – Sustainable Engineering', regulations: 'PO 2021', checkedAt: '2026-11-29', totalCredits: 180,
  sources: [
    { title: 'Offizielle Ordnung / Anhang I (Stand 04.02.2021)', url: 'https://www.maschinenbau.tu-darmstadt.de/media/maschinenbau/dokumente_2/studieren_1/neue_pruefungsordnungen_2021/Bachelor_MB_SB_2021-IV.pdf', pages: 'PDF-Seiten 7–9; 180 CP: Seite 3' },
    { title: 'Offizielle Übersichtsgrafik (23.02.2021)', url: 'https://www.maschinenbau.tu-darmstadt.de/media/maschinenbau/responsives_design/studies/studienplaene/Bachelor_MB_Handout_dt.pdf', pages: 'Seite 1' },
  ],
  differences: [
    'Die Grafik nennt „EMB – Projektarbeit“; die Prüfungsordnung nennt das 2-CP-Modul „Einführung in den Maschinenbau“.',
    'Die Grafik nennt „Mathematische Methoden des Maschinellen Lernens“; übernommen wird „Mathematische Grundlagen des Maschinellen Lernens“ aus der Prüfungsordnung (4 CP).',
    '„Ingenieurwissenschaft und Gesellschaft“ ist in der Prüfungsordnung in Vorlesung und Seminar mit jeweils 2 CP getrennt. Daher 32 konkrete Module statt 31 zusammengefasster Grafikkacheln.',
    'Semester sind Empfehlungen, keine Angebots- oder Zulassungsregeln. Katalogstand 2021-IV; individuelle Gültigkeit der PO muss bestätigt werden.',
  ],
  modules: [
    module(1, '16-98-3011', 'Einführung in den Maschinenbau', 2, ['EMB – Projektarbeit', 'EMB Projektarbeit']),
    module(1, '16-98-4111', 'Grundlagen der Digitalisierung', 4),
    module(1, '04-00-0114', 'Mathematik für den Maschinenbau I', 8),
    module(1, '16-64-5190', 'Technische Mechanik I (Statik)', 6),
    module(1, '16-09-5010', 'Technologie der Fertigungsverfahren', 6),
    module(1, '16-08-4241', 'Werkstoffkunde I', 4),
    module(2, '07-00-0045', 'Chemie für den Maschinenbau', 4),
    module(2, '18-sl-3010', 'Einführung in die Elektrotechnik', 6),
    module(2, '04-00-0115', 'Mathematik für den Maschinenbau II', 8),
    module(2, '16-61-3011', 'Technische Mechanik II (Elastostatik)', 6),
    module(2, '16-07-5020', 'Rechnergestütztes Konstruieren', 4),
    module(2, '16-08-4251', 'Werkstoffkunde II', 4),
    module(3, '16-24-5010', 'Maschinenelemente und Mechatronik I', 8),
    module(3, '05-91-3025', 'Physik für den Maschinenbau', 4),
    module(3, '04-00-0116', 'Mathematik für den Maschinenbau III', 4),
    module(3, '16-25-5120', 'Technische Mechanik III (Dynamik)', 6),
    module(3, '16-14-5010', 'Technische Thermodynamik I', 6),
    module(3, '16.08.4272', 'Werkstoffkunde III', 2),
    module(4, '16-05-5020', 'Maschinenelemente und Mechatronik II', 8),
    module(4, '16-11-3132', 'Messtechnik, Sensorik und Statistik', 6),
    module(4, '04-10-0598', 'Mathematische Grundlagen des Maschinellen Lernens', 4, ['Mathematische Methoden des Maschinellen Lernens']),
    module(4, '16-11-5010', 'Technische Strömungslehre', 6),
    module(4, '16-71-4042', 'Technische Thermodynamik II', 4),
    module(5, '16-98-3023', 'Product Design Project', 4),
    module(5, '16-98-4123', 'Praktikum Digitalisierung', 2),
    module(5, '16-23-5010', 'Systemtheorie und Regelungstechnik', 6),
    module(5, '16-14-5030', 'Wärme- und Stoffübertragung', 4),
    module(6, '02-11-3163', 'Ingenieurwissenschaft und Gesellschaft – Vorlesung', 2),
    module(6, '16-98-4163', 'Ingenieurwissenschaft und Gesellschaft – Seminar', 2),
    module(6, '16-98-4103', 'Einführung in wissenschaftliches Arbeiten und Schreiben', 2),
    module(6, '16-19-4013', 'Numerische Simulationsmethoden', 4, ['Numerische Simulations-Methoden']),
    module(6, 'thesis', 'Bachelor-Thesis', 12, ['Bachelor Thesis'], 'thesis'),
  ],
  groups: [
    { id: `${catalogId}/elective`, name: 'Wahlpflichtbereich', minCredits: 16, maxCredits: 19, catalogId },
    { id: `${catalogId}/general`, name: 'Studium Generale', minCredits: 3, maxCredits: 6, catalogId },
  ],
}
export const STUDY_CATALOGS: readonly StudyCatalog[] = [TU_DARMSTADT_CATALOG]
export const catalogNameKey = (name: string) => moduleNameKey(name).replace(/-\s*/g, '').replace(/[–—()]/g, ' ').replace(/\s+/g, ' ').trim()
export function sameCatalogName(name: string, module: CatalogModule) {
  return [module.name, ...module.aliases].some(alias => catalogNameKey(alias) === catalogNameKey(name))
}
/** Identification only: tolerate line breaks, hyphenation, accents and OCR's 1/2/3 for I/II/III.
 * None of these transformations ever supplies imported names, credits or semesters.
 */
export function catalogOcrKey(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/ß/g, 'ss')
    .replace(/([a-z])[-‐‑]\s*\n\s*(?!und\b|oder\b|bzw\b)(?=[a-z])/g, '$1').replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/\b(mechatronik|werkstoffkunde|maschinenbau|mechanik|thermodynamik)\s+([123])\b/g,
      (_, name: string, number: string) => `${name} ${['', 'i', 'ii', 'iii'][Number(number)]}`)
}
export type CatalogLayoutLine = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number }; words?: CatalogLayoutLine[] }

/** Six distinct numbered headings must form one horizontal, regularly spaced band.
 * A textual list of semesters or a repeated heading is deliberately insufficient.
 */
export function hasSixSemesterColumns(lines: readonly CatalogLayoutLine[]): boolean {
  const headings = lines.flatMap(line => [line, ...(line.words ?? []).flatMap((word, i, words) => {
    const next = words[i + 1]
    const height = Math.max(word.bbox.y1 - word.bbox.y0, next ? next.bbox.y1 - next.bbox.y0 : 0)
    // Do not join "Semester" in one column with the number in the next column.
    return next && next.bbox.x0 >= word.bbox.x0 && next.bbox.x0 - word.bbox.x1 <= height * 1.5 ? [{ text: `${word.text} ${next.text}`, confidence: Math.min(word.confidence, next.confidence), bbox: {
      x0: word.bbox.x0, x1: next.bbox.x1, y0: Math.min(word.bbox.y0, next.bbox.y0), y1: Math.max(word.bbox.y1, next.bbox.y1),
    } }] : []
  })]).flatMap(line => {
    const match = catalogOcrKey(line.text).match(/^(?:([1-6])\s*semester|semester\s*([1-6]))$/)
    const box = line.bbox
    if (!match || !Number.isFinite(line.confidence) || line.confidence < 60 || !Object.values(box).every(Number.isFinite) || box.x1 <= box.x0 || box.y1 <= box.y0) return []
    return [{ semester: Number(match[1] ?? match[2]), x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2, height: box.y1 - box.y0, width: box.x1 - box.x0 }]
  })
  for (const anchor of headings) {
    const band = headings.filter(h => Math.abs(h.y - anchor.y) <= Math.max(h.height, anchor.height) * .75)
    const selected = [1, 2, 3, 4, 5, 6].map(semester => band.find(h => h.semester === semester))
    if (selected.some(h => !h)) continue
    const columns = selected.filter((h): h is NonNullable<typeof h> => !!h)
    const gaps = columns.slice(1).map((h, i) => h.x - columns[i].x)
    if (Math.min(...gaps) > Math.max(...columns.map(h => h.width)) * .65 && Math.max(...gaps) / Math.min(...gaps) <= 1.8) return true
  }
  return false
}

export function suggestStudyCatalog(text: string, lines: readonly CatalogLayoutLine[] = []): { catalog: StudyCatalog; matched: number; reason: string } | null {
  const key = ` ${catalogOcrKey(text)} `
  const compact = key.replace(/\s/g, '')
  const has = (part: string) => compact.includes(catalogOcrKey(part).replace(/\s/g, ''))
  const catalog = TU_DARMSTADT_CATALOG
  const poYears = [...key.matchAll(/\b(?:po|prufungsordnung)\s*(20\d{2})\b/g)].map(match => match[1])
  if (poYears.some(year => year !== '2021')) return null
  const matched = catalog.modules.filter(module => [module.name, ...module.aliases].some(alias => key.includes(` ${catalogOcrKey(alias)} `))).length
  // Repeated I/II/III fragments count once per subject family, never as independent matches.
  const families = [
    has('maschinenelemente') && has('mechatronik'), has('mechanik') && (has('statik') || has('dynamik')),
    has('werkstoffkunde'), has('thermodynamik'), has('strömungslehre'), has('fertigungsverfahren'),
    has('digitalisierung'), has('rechnergestütztes') && has('konstruieren'), has('chemie') && has('maschinenbau'),
    has('physik') && has('maschinenbau'), has('mathematik') && has('maschinenbau'),
    [has('messtechnik'), has('sensorik'), has('statistik')].filter(Boolean).length >= 2,
    has('maschinellen') && has('lernens') && (has('mathematische') || has('grundlagen')),
    has('systemtheorie') && has('regelungstechnik'), has('wärme') && has('stoffübertragung'),
    has('wissenschaftliches') && has('arbeiten') && has('schreiben'), has('ingenieurwissenschaft') && has('gesellschaft'),
    has('product') && has('design') && has('project'), has('bachelor') && has('thesis'),
  ].filter(Boolean).length
  const title = has('maschinenbau') && has('sustainable') && has('engineering')
  const institution = has('darmstadt') || has('darmstädter')
  const anchored = institution || title || poYears.includes('2021')
  const semesterColumns = hasSixSemesterColumns(lines)
  const characteristicFamilies = [
    has('maschinenelemente') && has('mechatronik'), has('werkstoffkunde'), has('fertigungsverfahren'),
    has('rechnergestütztes') && has('konstruieren'), has('systemtheorie') && has('regelungstechnik'),
    has('messtechnik') && has('sensorik'), has('wärme') && has('stoffübertragung'),
  ].filter(Boolean).length
  const layoutMatch = semesterColumns && families >= 6 && characteristicFamilies >= 3
  if (!(anchored && families >= 5) && !(families >= 10 && matched >= 3) && !layoutMatch) return null
  return { catalog, matched, reason: `${families} unabhängige Modulgruppen${matched ? ` und ${matched} vollständige Katalognamen` : ''} erkannt${semesterColumns ? '; sechs ausgerichtete Semesterspalten erkannt' : ''}${institution ? '; Darmstadt erkannt' : ''}${title ? '; Studiengangstitel erkannt' : ''}. OCR dient nur zur Identifikation. Die 32 Module kommen ausschließlich aus dem geprüften Katalog; Studiengang und PO musst du bestätigen.` }
}
