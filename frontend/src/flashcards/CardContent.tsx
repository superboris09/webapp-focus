import type { ReactNode } from 'react'
import { parseCardHtml, type CardInline } from './mobile/html'
import type { MobileBackup } from './preview'
import ZoomImage from './ZoomImage'
import { useI18n } from '../i18n'

/** Render the mobile allowlisted AST as React nodes. Never inject backup HTML. */
export default function CardContent({ html, backup, cardId, side }: {
  html: string; backup: MobileBackup; cardId: number; side: 'front' | 'back'
}) {
  const { t } = useI18n()
  const parsed = parseCardHtml(html)
  if (!parsed.ok) return <p>{html}</p>
  const links = new Set(backup.cardMedia.filter(link => link.cardId === cardId && link.side === side).map(link => link.mediaId))
  const images = new Map(backup.media.filter(file => links.has(file.id)).map(file => [file.originalName, file]))
  function inline(item: CardInline, key: number): ReactNode {
    if (item.type === 'break') return <br key={key} />
    if (item.type === 'image') {
      const file = images.get(item.name)
      return file ? <ZoomImage key={key} src={`data:${file.mimeType};base64,${file.dataBase64}`} name={file.originalName} /> : <span key={key}>{t('flashcards.content.imageMissing', { name: item.name })}</span>
    }
    return <span key={key} style={{ fontWeight: item.bold ? 'bold' : undefined, fontStyle: item.italic ? 'italic' : undefined,
      textDecoration: item.underline ? 'underline' : undefined, color: item.color }}>{item.text}</span>
  }
  return <div className="cards-content">{parsed.blocks.map((block, index) => {
    if (block.type === 'paragraph') return <p key={index}>{block.inlines.map(inline)}</p>
    const List = block.ordered ? 'ol' : 'ul'
    return <List key={index}>{block.items.map((items, i) => <li key={i}>{items.map(inline)}</li>)}</List>
  })}{[...images.values()].filter(file => !parsed.images.includes(file.originalName)).map(file =>
    <figure key={file.id}><ZoomImage src={`data:${file.mimeType};base64,${file.dataBase64}`} name={file.originalName} /><figcaption>{t('flashcards.content.extraImage', { name: file.originalName })}</figcaption></figure>)}</div>
}
