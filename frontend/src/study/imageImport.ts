import type { StudyModule } from '../modules/module.types'
import { CATEGORIES, moduleNameKey, parseOrganizer, type OrganizerDocument, type OrganizerModule } from './organizer'
import { sameCatalogName, STUDY_CATALOGS, suggestStudyCatalog, type StudyCatalog } from './studyCatalog'

export type OcrWord = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }
export type OcrLine = OcrWord & { words?: OcrWord[]; blockId?: string }
export type ImportRow = {
  key: string; name: string; credits: string; semester: string; category: '' | OrganizerModule['category']
  action: 'add' | 'skip' | 'match'; targetId: string; focusModuleId: string; evidence: string; warnings: string[]
  catalogModuleId?: string; attachOriginal?: boolean
}
export const blankImportRow = (key: string): ImportRow => ({ key, name: '', credits: '', semester: '', category: '', action: 'add', targetId: '', focusModuleId: '', evidence: 'Manuell ergänzt', warnings: [] })
const cpPattern = /\b(\d{1,2}(?:[.,]\d)?)\s*(?:CP|ECTS|LP)\b/gi
function heading(text: string): number | null {
  const match = text.trim().match(/^(?:(\d{1,2})\.?\s*(?:Fachsemester|Semester)|(?:Fachsemester|Semester)\s*(\d{1,2}))\s*$/i)
  const number = Number(match?.[1] ?? match?.[2])
  return number >= 1 && number <= 60 ? number : null
}
function categoryOf(text: string): ImportRow['category'] {
  const found: ImportRow['category'][] = []
  if (/\bWahlpflicht(?:modul|bereich)?\b/i.test(text)) found.push('elective')
  if (/(?<!Wahl)\bPflicht(?:modul|bereich)?\b/i.test(text)) found.push('required')
  if (/\bStudium\s+Generale\b/i.test(text)) found.push('general')
  if (/\bProjekt(?:modul)?\b/i.test(text)) found.push('project')
  if (/\b(?:Thesis|Bachelorarbeit|Masterarbeit)\b/i.test(text)) found.push('thesis')
  return found.length === 1 ? found[0] : ''
}
/** Group adjacent spatial lines before producing candidates; never infer performance from marks. */
export function recognizeModuleRows(lines: readonly OcrLine[]): ImportRow[] {
  const headers = lines.flatMap(line => {
    const candidates = [line, ...(line.words ?? []).flatMap((word, i, words) => {
      if (!words[i + 1]) return []
      const next = words[i + 1]
      return [{ text: `${word.text} ${next.text}`, confidence: Math.min(word.confidence, next.confidence),
        bbox: { x0: word.bbox.x0, y0: Math.min(word.bbox.y0, next.bbox.y0), x1: next.bbox.x1, y1: Math.max(word.bbox.y1, next.bbox.y1) } }]
    })]
    return candidates.flatMap(candidate => {
      const number = heading(candidate.text)
      return number && candidate.confidence >= 75 ? [{ number, ...candidate.bbox }] : []
    })
  }).filter((h, i, all) => all.findIndex(other => other.number === h.number && Math.abs(other.x0 - h.x0) < 5) === i)
  // Only a distinct, single header band is usable as semester columns.
  const columns = headers.length >= 2 && new Set(headers.map(h => h.number)).size === headers.length
    && Math.max(...headers.map(h => h.y0)) - Math.min(...headers.map(h => h.y0)) < 70
    ? [...headers].sort((a, b) => a.x0 - b.x0) : []
  const fragments: (OcrLine & { column: number | null })[] = []
  for (const line of lines) {
    if (!line.text.trim() || heading(line.text) || headers.some(h => line.bbox.y0 <= h.y1 && line.bbox.y1 >= h.y0)) continue
    // Split a physical OCR line at inferred column boundaries, retaining word positions.
    const groups: OcrLine[] = columns.length && line.words?.length ? columns.flatMap((col, index) => {
      const center = (col.x0 + col.x1) / 2
      const left = index ? ((columns[index - 1].x0 + columns[index - 1].x1) / 2 + center) / 2 : -Infinity
      const right = index < columns.length - 1 ? ((columns[index + 1].x0 + columns[index + 1].x1) / 2 + center) / 2 : Infinity
      const words = line.words!.filter(w => (w.bbox.x0 + w.bbox.x1) / 2 >= left && (w.bbox.x0 + w.bbox.x1) / 2 < right)
      return words.length ? [{ text: words.map(w => w.text).join(' '), confidence: Math.min(...words.map(w => w.confidence)), words,
        bbox: { x0: Math.min(...words.map(w => w.bbox.x0)), x1: Math.max(...words.map(w => w.bbox.x1)), y0: line.bbox.y0, y1: line.bbox.y1 } }] : []
    }) : [line]
    for (const group of groups) {
      const low = group.confidence < 75
      const center = (group.bbox.x0 + group.bbox.x1) / 2
      const ordered = columns.map(col => ({ col, distance: Math.abs(center - (col.x0 + col.x1) / 2) })).sort((a, b) => a.distance - b.distance)
      const spacing = columns.length > 1 ? Math.min(...columns.slice(1).map((c, i) => (c.x0 + c.x1 - columns[i].x0 - columns[i].x1) / 2)) : 0
      const column = !low && ordered.length > 1 && ordered[0].distance < spacing * .4 && group.bbox.y0 > ordered[0].col.y1 ? ordered[0].col.number : null
      fragments.push({ ...group, column })
    }
  }
  const grouped: typeof fragments = []
  for (const fragment of [...fragments].sort((a, b) => (a.column ?? 0) - (b.column ?? 0) || a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0)) {
    const previous = grouped.at(-1)
    const height = Math.max(1, fragment.bbox.y1 - fragment.bbox.y0)
    const gap = previous ? fragment.bbox.y0 - previous.bbox.y1 : Infinity
    const overlap = previous ? Math.min(previous.bbox.x1, fragment.bbox.x1) - Math.max(previous.bbox.x0, fragment.bbox.x0) : 0
    const align = previous && Math.abs(previous.bbox.x0 - fragment.bbox.x0) < height * 3
    const previousHasCp = previous && [...previous.text.matchAll(cpPattern)].length > 0
    // A CP marker closes a tile. A clear vertical gap or different column starts another.
    if (previous && previous.column === fragment.column && !previousHasCp && gap >= -height * .3 && gap <= height * 1.25 && (overlap > 0 || align)) {
      previous.text = `${previous.text}\n${fragment.text}`
      previous.confidence = Math.min(previous.confidence, fragment.confidence)
      previous.bbox = { x0: Math.min(previous.bbox.x0, fragment.bbox.x0), y0: previous.bbox.y0, x1: Math.max(previous.bbox.x1, fragment.bbox.x1), y1: fragment.bbox.y1 }
    } else grouped.push({ ...fragment, bbox: { ...fragment.bbox } })
  }
  const rows: ImportRow[] = []
  for (const group of grouped) {
      const joined = group.text.replace(/([\p{L}])-\s*\n\s*(?=[\p{Ll}])/gu, '$1').replace(/\s+/g, ' ')
      const matches = [...joined.matchAll(cpPattern)]
      const name = joined.replace(cpPattern, '').replace(/^[\s|:;✓✔✗✘×]+|[\s|:;]+$/g, '').trim()
      if (!/[\p{L}]{3}/u.test(name)) continue
      const creditRange = /\d+(?:[.,]\d+)?\s*[-–—]\s*\d+(?:[.,]\d+)?\s*(?:CP|ECTS|LP)\b/i.test(joined)
      const validCp = !creditRange && matches.length === 1 && Number(matches[0][1].replace(',', '.')) > 0 && Number(matches[0][1].replace(',', '.')) <= 60
      const low = group.confidence < 75
      const column = group.column
      const warnings = ['Räumlich gruppierter OCR-Vorschlag. Bitte mit dem Original vergleichen.']
      if (low) warnings.push('Schlecht lesbar: CP, Kategorie und Semester bitte manuell prüfen.')
      if (!validCp || low) warnings.push('CP nicht eindeutig erkannt.')
      if (!column) warnings.push('Semester nicht sicher aus der Spaltenposition ableitbar.')
      if (creditRange) warnings.push('CP-Spanne: möglicher übergreifender Studienbereich, kein konkretes Modul. Nicht als feste CP übernehmen.')
      rows.push({ ...blankImportRow(`ocr-${rows.length}`), name, credits: validCp && !low ? matches[0][1].replace(',', '.') : '',
        action: validCp && !low ? 'add' : 'skip',
        semester: column ? String(column) : '', category: low ? '' : categoryOf(joined), evidence: group.text, warnings })
  }
  return rows
}

export function importDuplicates(row: ImportRow, document: OrganizerDocument) {
  const name = moduleNameKey(row.name)
  const catalogModule = STUDY_CATALOGS.flatMap(c => c.modules).find(m => m.id === row.catalogModuleId)
  return document.modules.filter(m => (name && moduleNameKey(m.name) === name) || (row.focusModuleId && m.focusModuleId === row.focusModuleId)
    || (row.catalogModuleId && m.catalogModuleId === row.catalogModuleId) || (catalogModule && sameCatalogName(m.name, catalogModule)))
}
export function initialImportRows(rows: ImportRow[], document: OrganizerDocument): ImportRow[] {
  const seen = new Set<string>()
  return rows.map(row => {
    const key = moduleNameKey(row.name)
    const duplicate = importDuplicates(row, document).length > 0 || seen.has(key)
    seen.add(key)
    return duplicate ? { ...row, action: 'skip', warnings: [...row.warnings, 'Mögliches Duplikat: zunächst übersprungen.'] } : row
  })
}
export type ImportResult = { document: OrganizerDocument; added: number; matched: number; skipped: number }
/** Pure preparation. Every row is validated before the repository's one controlled write. */
export function prepareImageImport(source: OrganizerDocument, rows: readonly ImportRow[], focusModules: readonly StudyModule[], createId: () => string): ImportResult {
  if (!rows.length || rows.length > 500) throw new Error('Bitte zwischen 1 und 500 Einträge prüfen.')
  const modules = [...source.modules]
  let added = 0, matched = 0, skipped = 0
  for (const [index, row] of rows.entries()) {
    const fail = (text: string): never => { throw new Error(`Eintrag ${index + 1}: ${text}`) }
    if (row.action === 'skip') { skipped++; continue }
    if (row.action === 'match') {
      if (!source.modules.some(m => m.id === row.targetId)) fail('Bitte einen bestehenden Organizer-Eintrag ausdrücklich auswählen.')
      if (row.attachOriginal && row.semester && row.catalogModuleId) {
        const index = modules.findIndex(m => m.id === row.targetId)
        const current = modules[index]
        const originalSemester = current.originalSemester ?? Number(row.semester)
        modules[index] = { ...current, originalSemester, ...(current.catalogModuleId ? {} : { catalogModuleId: row.catalogModuleId }) }
      }
      matched++; continue
    }
    if (row.action !== 'add') fail('Ungültige Importaktion.')
    if (importDuplicates(row, { ...source, modules }).length) fail('Mögliches Duplikat. Bitte überspringen oder ausdrücklich einem bestehenden Eintrag zuordnen.')
    if (row.focusModuleId && !focusModules.some(m => m.id === row.focusModuleId)) fail('Das zugeordnete Focus-Modul ist nicht verfügbar.')
    if (!row.category || !Object.hasOwn(CATEGORIES, row.category)) fail('Kategorie fehlt. Bitte auswählen.')
    if (!row.credits.trim()) fail('CP fehlen. Bitte korrigieren oder überspringen.')
    if (!/^\d{1,2}(?:[.,]\d)?$/.test(row.credits.trim())) fail('CP sind ungültig.')
    if (row.semester.trim() && !/^\d{1,2}$/.test(row.semester.trim())) fail('Semester ist ungültig.')
    modules.push({ id: createId(), focusModuleId: row.focusModuleId || null, name: row.name.trim(), credits: Number(row.credits.replace(',', '.')),
      semester: row.semester.trim() ? Number(row.semester) : null, originalSemester: row.semester.trim() ? Number(row.semester) : null,
      ...(row.catalogModuleId ? { catalogModuleId: row.catalogModuleId } : {}), category: row.category as OrganizerModule['category'], status: 'open' })
    added++
  }
  return { document: parseOrganizer({ ...source, modules }), added, matched, skipped }
}

export function catalogImportRows(catalog: StudyCatalog, source: OrganizerDocument, focusModules: readonly StudyModule[]): ImportRow[] {
  return initialImportRows(catalog.modules.map(module => {
    const focus = focusModules.filter(m => sameCatalogName(m.name, module))
    return { ...blankImportRow(module.id), name: module.name, credits: String(module.credits), semester: String(module.semester),
      category: module.category, catalogModuleId: module.id, focusModuleId: focus.length === 1 ? focus[0].id : '',
      evidence: 'Geprüfter Katalog: PO 2021, Anhang I, Stand 04.02.2021',
      warnings: focus.length === 1 ? [`Focus-Zuordnung vorgeschlagen: ${focus[0].name}. Wird erst mit Import bestätigt.`] : [] }
  }), source)
}
/** Catalog first: OCR supplies identification evidence only, never the catalog's module records. */
export function catalogPreviewFromOcr(text: string, source: OrganizerDocument, focusModules: readonly StudyModule[], lines: readonly OcrLine[] = []) {
  const suggestion = suggestStudyCatalog(text, lines)
  return suggestion ? { suggestion, rows: catalogImportRows(suggestion.catalog, source, focusModules) } : null
}
export function prepareCatalogImport(source: OrganizerDocument, rows: readonly ImportRow[], focusModules: readonly StudyModule[], createId: () => string, catalogId: string, confirmed: boolean): ImportResult {
  const catalog = STUDY_CATALOGS.find(c => c.id === catalogId)
  if (!catalog || !confirmed) throw new Error('Studiengang und PO müssen ausdrücklich bestätigt werden.')
  if (source.confirmedCatalogId && source.confirmedCatalogId !== catalog.id) throw new Error('Ein anderer Katalog ist bereits zugeordnet. Keine automatische Ersetzung.')
  for (const row of rows) {
    const module = catalog.modules.find(m => m.id === row.catalogModuleId)
    if (!module || row.name !== module.name || Number(row.credits) !== module.credits || Number(row.semester) !== module.semester || row.category !== module.category) throw new Error('Katalogzeilen wurden verändert. Bitte allgemeine OCR verwenden oder Katalogvorschau neu erstellen.')
  }
  const result = prepareImageImport(source, rows, focusModules, createId)
  const groups = [...(source.requirementGroups ?? [])]
  for (const group of catalog.groups) {
    const existing = groups.find(g => g.id === group.id)
    if (existing && JSON.stringify(existing) !== JSON.stringify(group)) throw new Error('Vorhandene Anforderungsgruppe weicht ab; keine Überschreibung.')
    if (!existing) groups.push({ ...group })
  }
  const existingIds = new Set(source.modules.map(module => module.id))
  // Catalog semesters are recommendations for the graphic, not a commitment to an actual personal plan.
  const modules = result.document.modules.map(module => existingIds.has(module.id) ? module : { ...module, semester: null })
  return { ...result, document: parseOrganizer({ ...result.document, modules, requirementGroups: groups, confirmedCatalogId: catalog.id }) }
}

export function validateImageFile(file: Pick<File, 'type' | 'size'>) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Bitte ein PNG-, JPG/JPEG- oder WebP-Bild auswählen.')
  if (!file.size || file.size > 15 * 1024 * 1024) throw new Error('Das Bild muss zwischen 1 Byte und 15 MB groß sein.')
}
