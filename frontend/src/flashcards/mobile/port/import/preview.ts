import { parseCardHtml } from '../../html'

export function previewCardText(value: string, maxLength = 160): string {
  let parsed: ReturnType<typeof parseCardHtml> | null = null

  try {
    parsed = parseCardHtml(value)
  } catch {
    parsed = null
  }

  if (parsed?.ok && parsed.text.length === 0 && parsed.images.length > 0) {
    return 'Bildkarte'
  }

  const text = (parsed?.ok ? parsed.text : value).replace(/\s+/gu, ' ').trim()
  const withImage = parsed?.ok && parsed.images.length > 0 ? `${text} · mit Bild` : text
  const chars = Array.from(withImage)

  if (chars.length <= maxLength) {
    return withImage.length > 0 ? withImage : '—'
  }

  return `${chars.slice(0, maxLength).join('')}…`
}

