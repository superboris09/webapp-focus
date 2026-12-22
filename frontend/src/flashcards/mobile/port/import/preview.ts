import { parseCardHtml } from '../../html'
import { t } from '../../../../i18n/translate'

export function previewCardText(value: string, maxLength = 160): string {
  let parsed: ReturnType<typeof parseCardHtml> | null = null

  try {
    parsed = parseCardHtml(value)
  } catch {
    parsed = null
  }

  if (parsed?.ok && parsed.text.length === 0 && parsed.images.length > 0) {
    return t('flashcards.previewText.imageCard')
  }

  const text = (parsed?.ok ? parsed.text : value).replace(/\s+/gu, ' ').trim()
  const withImage = parsed?.ok && parsed.images.length > 0 ? t('flashcards.previewText.withImage', { text }) : text
  const chars = Array.from(withImage)

  if (chars.length <= maxLength) {
    return withImage.length > 0 ? withImage : '—'
  }

  return `${chars.slice(0, maxLength).join('')}…`
}

