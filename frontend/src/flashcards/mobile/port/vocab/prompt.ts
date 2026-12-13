import { parseCardHtml } from '../../html'
import { foldCardText, type DuplicateCard } from '../import/duplicates'

const QUOTED = /^["'„“«](.+)["'“”»]$/u

const PROMPTS: readonly RegExp[] = [
  /^was bedeutet\s+(.+?)(?:\s+auf deutsch)?\s*[?!.]?\s*$/u,
  /^was ist die bedeutung von\s+(.+?)\s*[?!.]?\s*$/u,
  /^was ist die übersetzung von\s+(.+?)\s*[?!.]?\s*$/u,
  /^wie übersetzt man\s+(.+?)\s*[?!.]?\s*$/u,
  /^wie sagt man\s+(.+?)\s+auf türkisch\s*[?!.]?\s*$/u,
  /^wie sagt man\s+(.+?)\s*[?!.]?\s*$/u,
  /^was heißt\s+(.+?)\s*[?!.]?\s*$/u,
  /^was heisst\s+(.+?)\s*[?!.]?\s*$/u,
  /^wie heißt\s+(.+?)\s*[?!.]?\s*$/u,
  /^wie heisst\s+(.+?)\s*[?!.]?\s*$/u,
  /^übersetze:?\s+(.+?)\s*[?!.]?\s*$/u,
]

export function extractVocabTerm(card: DuplicateCard): string | null {
  if ((card.images ?? []).some((image) => image.side === 'front')) {
    return null
  }

  let parsed: ReturnType<typeof parseCardHtml> | null = null

  try {
    parsed = parseCardHtml(card.front)
  } catch {
    return null
  }

  if (!parsed?.ok || parsed.images.length > 0) {
    return null
  }

  const text = foldCardText(parsed.text)

  if (text.length === 0) {
    return null
  }

  for (const pattern of PROMPTS) {
    const match = pattern.exec(text)
    const captured = match?.[1]

    if (captured) {
      return cleanTerm(captured)
    }
  }

  if (/[?!.]/u.test(text)) {
    return null
  }

  return cleanTerm(text)
}

function cleanTerm(value: string): string | null {
  let term = value.trim()
  const quoted = QUOTED.exec(term)

  if (quoted?.[1]) {
    term = quoted[1].trim()
  }

  if (term.length === 0 || Array.from(term).length > 80) {
    return null
  }

  if (/[?!.;:]/u.test(term)) {
    return null
  }

  const words = term.split(' ').filter((word) => word.length > 0)

  if (words.length === 0 || words.length > 5) {
    return null
  }

  return words.join(' ')
}
