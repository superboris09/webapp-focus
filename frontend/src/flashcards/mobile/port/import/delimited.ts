export type Delimiter = ',' | ';' | '\t'

export type DelimitedRecord = {
  line: number
  cells: string[]
}

export type DelimitedTable = {
  delimiter: Delimiter
  hasHeader: boolean
  columns: string[]
  records: DelimitedRecord[]
}

const FRONT_HEADERS = new Set(['front', 'vorderseite', 'frage', 'question', 'term'])
const BACK_HEADERS = new Set(['back', 'rückseite', 'rueckseite', 'antwort', 'answer', 'definition'])
const LABEL_HEADERS = new Set([
  ...FRONT_HEADERS,
  ...BACK_HEADERS,
  'tags',
  'tag',
  'notiztyp',
  'deck',
  'karte',
  'card',
  'extra',
  'hinweis',
  'beispiel',
  'example',
  'note',
  'notiz',
])

export function readDelimitedTable(text: string, filename: string): { table: DelimitedTable | null; error: string | null } {
  const source = stripBom(text)

  if (source.includes('\u0000')) {
    return {
      table: null,
      error: 'Die Datei scheint UTF-16 zu sein. Bitte speichere sie als UTF-8 und wähle sie erneut.',
    }
  }

  const delimiter = detectDelimiter(source, filename)
  const parsed = parseDelimited(source, delimiter)

  if (parsed.error) {
    return { table: null, error: parsed.error }
  }

  if (parsed.records.length === 0) {
    return { table: null, error: 'Die Datei enthält keine Karten.' }
  }

  const width = Math.max(...parsed.records.map((record) => record.cells.length))

  if (width < 2) {
    return {
      table: null,
      error: 'Die Datei braucht mindestens zwei Spalten, getrennt durch Komma, Semikolon oder Tabulator.',
    }
  }

  const padded = parsed.records.map((record) => ({
    line: record.line,
    cells: padCells(record.cells, width),
  }))
  const hasHeader = looksLikeHeader(padded[0]?.cells ?? [])
  const headerCells = hasHeader ? (padded[0]?.cells ?? []) : []
  const columns = hasHeader
    ? headerCells.map((cell, index) => cell.trim() || `Spalte ${index + 1}`)
    : Array.from({ length: width }, (_, index) => `Spalte ${index + 1}`)

  return {
    table: {
      delimiter,
      hasHeader,
      columns,
      records: hasHeader ? padded.slice(1) : padded,
    },
    error: null,
  }
}

export function defaultColumnMapping(columns: string[]): { front: number; back: number } {
  const names = columns.map((column) => foldHeader(column))
  const front = names.findIndex((name) => FRONT_HEADERS.has(name))
  const back = names.findIndex((name) => BACK_HEADERS.has(name))

  if (front >= 0 && back >= 0 && front !== back) {
    return { front, back }
  }

  return { front: 0, back: columns.length > 1 ? 1 : 0 }
}

export function parseDelimited(
  text: string,
  delimiter: Delimiter
): { records: DelimitedRecord[]; error: string | null } {
  const source = stripBom(text)
  const records: DelimitedRecord[] = []
  let cells: string[] = []
  let field = ''
  let inQuotes = false
  let line = 1
  let recordLine = 1

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index] ?? ''

    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"'
          index += 1
          continue
        }

        inQuotes = false
        continue
      }

      if (char === '\n') {
        line += 1
      } else if (char === '\r' && source[index + 1] !== '\n') {
        line += 1
      }

      field += char
      continue
    }

    if (char === '"' && field.length === 0) {
      inQuotes = true
      continue
    }

    if (char === delimiter) {
      cells.push(field)
      field = ''
      continue
    }

    if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') {
        index += 1
      }

      cells.push(field)
      field = ''

      if (!isBlankRow(cells)) {
        records.push({ line: recordLine, cells })
      }

      cells = []
      line += 1
      recordLine = line
      continue
    }

    field += char
  }

  if (inQuotes) {
    return { records, error: 'Ein Anführungszeichen in der Datei ist nicht geschlossen.' }
  }

  if (field.length > 0 || cells.length > 0) {
    cells.push(field)

    if (!isBlankRow(cells)) {
      records.push({ line: recordLine, cells })
    }
  }

  return { records, error: null }
}

export function detectDelimiter(text: string, filename: string): Delimiter {
  const extension = filename.trim().toLowerCase().split('.').pop() ?? ''
  const candidates: Delimiter[] = extension === 'tsv' ? ['\t', ',', ';'] : [',', ';', '\t']
  let best: Delimiter = candidates[0] ?? ','
  let bestScore = Number.NEGATIVE_INFINITY

  for (const candidate of candidates) {
    const parsed = parseDelimited(text, candidate)
    const sample = parsed.records.slice(0, 40)

    if (sample.length === 0) {
      continue
    }

    const widths = sample.map((record) => record.cells.length)
    const average = widths.reduce((sum, width) => sum + width, 0) / widths.length
    const variance =
      widths.reduce((sum, width) => sum + (width - average) ** 2, 0) / widths.length
    const score = average * 10 - variance

    if (score > bestScore) {
      best = candidate
      bestScore = score
    }
  }

  return best
}

function looksLikeHeader(cells: string[]): boolean {
  const names = cells.map((cell) => foldHeader(cell)).filter((name) => name.length > 0)

  return names.length >= 2 && names.every((name) => LABEL_HEADERS.has(name))
}

function foldHeader(value: string): string {
  return value.normalize('NFC').trim().toLocaleLowerCase('de')
}

function padCells(cells: string[], width: number): string[] {
  const padded = cells.slice(0, width)

  while (padded.length < width) {
    padded.push('')
  }

  return padded
}

function isBlankRow(cells: string[]): boolean {
  return cells.every((cell) => cell.trim().length === 0)
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}
