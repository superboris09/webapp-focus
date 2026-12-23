import { beforeEach, describe, expect, it } from 'vitest'
import { resetLanguageForTests } from '../i18n/language'
import { hasSixSemesterColumns, suggestStudyCatalog, type CatalogLayoutLine, TU_DARMSTADT_CATALOG } from './studyCatalog'
import { ORIGINAL_STUDY_PLAN_OCR } from './originalStudyPlanOcr.fixture'
import { catalogPreviewFromOcr } from './imageImport'
import { emptyOrganizer } from './organizer'
import { ocrImageDimensions } from './localOcr'

beforeEach(() => { resetLanguageForTests('de') })

// Controlled geometry for structural unit tests; the end-to-end browser test uses real OCR boxes.
const headings = (): CatalogLayoutLine[] => Array.from({ length: 6 }, (_, index) => ({
  text: `${index + 1}. Semester`, confidence: 95, bbox: { x0: index * 118 + 30, x1: index * 118 + 95, y0: 20, y1: 35 },
}))

describe('Original screenshot regression', () => {
  it('reproduces the old failure without layout and recognizes the same actual OCR with six semester columns', () => {
    expect(suggestStudyCatalog(ORIGINAL_STUDY_PLAN_OCR)).toBeNull()
    const result = suggestStudyCatalog(ORIGINAL_STUDY_PLAN_OCR, headings())
    expect(result?.catalog.id).toBe(TU_DARMSTADT_CATALOG.id)
    expect(result?.reason).toContain('sechs ausgerichtete Semesterspalten')
    expect(result!.matched).toBe(1)
    const preview = catalogPreviewFromOcr(ORIGINAL_STUDY_PLAN_OCR, emptyOrganizer(), [], headings())
    expect(preview?.rows).toHaveLength(32)
    expect(preview!.rows.reduce((sum, row) => sum + Number(row.credits), 0)).toBe(158)
    expect(preview!.rows.map(row => [row.name, Number(row.credits), Number(row.semester)])).toEqual(TU_DARMSTADT_CATALOG.modules.map(module => [module.name, module.credits, module.semester]))
  })
  it('never identifies a catalog from semester headings or repeated subject fragments alone', () => {
    expect(suggestStudyCatalog(headings().map(line => line.text).join('\n'), headings())).toBeNull()
    expect(suggestStudyCatalog('Werkstoffkunde I Werkstoffkunde II Werkstoffkunde III '.repeat(10), headings())).toBeNull()
    expect(suggestStudyCatalog('Mathematik Physik Maschinenbau Chemie Mechanik Statik Thermodynamik', headings())).toBeNull()
    expect(suggestStudyCatalog(`PO 2027\n${ORIGINAL_STUDY_PLAN_OCR}`, headings())).toBeNull()
  })
})

describe('Semester structure evidence', () => {
  it('requires six different, ordered, aligned and regularly spaced numbered headings', () => {
    expect(hasSixSemesterColumns(headings())).toBe(true)
    expect(hasSixSemesterColumns(headings().slice(0, 5))).toBe(false)
    expect(hasSixSemesterColumns(headings().map(line => ({ ...line, text: '1. Semester' })))).toBe(false)
    expect(hasSixSemesterColumns(headings().map((line, i) => ({ ...line, bbox: { ...line.bbox, y0: i * 60, y1: i * 60 + 15 } })))).toBe(false)
    expect(hasSixSemesterColumns([...headings()].reverse())).toBe(true)
    expect(hasSixSemesterColumns(headings().map((line, i) => ({ ...line, text: `${6 - i}. Semester` })))).toBe(false)
    expect(hasSixSemesterColumns(headings().map(line => ({ ...line, confidence: 20 })))).toBe(false)
  })
  it('also recognizes headings in one combined OCR line using word positions', () => {
    const words = headings().flatMap(line => [
      { ...line, text: line.text.split(' ')[0], bbox: { ...line.bbox, x1: line.bbox.x0 + 10 } },
      { ...line, text: 'Semester', bbox: { ...line.bbox, x0: line.bbox.x0 + 15 } },
    ])
    expect(hasSixSemesterColumns([{ text: words.map(word => word.text).join(' '), confidence: 95, bbox: { x0: 0, x1: 720, y0: 20, y1: 35 }, words }])).toBe(true)
  })
})

describe('Bounded preparation for small screenshots', () => {
  it('enlarges the actual screenshot threefold without changing aspect ratio', () => {
    expect(ocrImageDimensions(720, 709)).toEqual({ width: 2160, height: 2127 })
    expect(ocrImageDimensions(3600, 2545)).toEqual({ width: 3600, height: 2545 })
    const sized = ocrImageDimensions(1500, 1000)
    expect(sized.width).toBeLessThanOrEqual(2200)
    expect(sized.width * sized.height).toBeLessThanOrEqual(6_000_000)
    expect(() => ocrImageDimensions(0, 10)).toThrow()
    expect(() => ocrImageDimensions(Number.NaN, 10)).toThrow()
  })
})
