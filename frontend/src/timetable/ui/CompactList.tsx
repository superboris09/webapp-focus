import { useId, useRef, useState, type ReactNode } from 'react'
import { useI18n } from '../../i18n'

export default function CompactList<T>({ items, renderItem, label, className, pageSize = 5, disabled = false }: {
  items: readonly T[]; renderItem: (item: T) => ReactNode; label: string; className?: string; pageSize?: number; disabled?: boolean
}) {
  const { t } = useI18n()
  const [limit, setLimit] = useState(pageSize)
  const id = useId()
  const heading = useRef<HTMLParagraphElement>(null)
  const list = useRef<HTMLOListElement>(null)
  const visible = Math.min(limit, items.length)
  function reveal(next: number) {
    const firstNew = visible
    setLimit(next)
    requestAnimationFrame(() => {
      const row = list.current?.children.item(firstNew)
      const target = row?.querySelector<HTMLElement>('summary, button, a, input, [tabindex]')
      ;(target ?? heading.current)?.focus()
    })
  }
  return <div className="compact-list">
    <p ref={heading} tabIndex={-1} className="compact-list-count" aria-live="polite">{t('timetable.compact.count', { visible, total: items.length, label })}</p>
    <ol id={id} ref={list} className={className}>{items.slice(0, limit).map(renderItem)}</ol>
    {items.length > pageSize && <div className="module-actions compact-list-actions">
      {limit < items.length && <button type="button" aria-controls={id} disabled={disabled} onClick={() => reveal(limit + pageSize)}>{t('timetable.compact.showMore', { count: Math.min(pageSize, items.length - limit) })}</button>}
      {limit < items.length && <button type="button" className="planning-secondary" aria-controls={id} disabled={disabled} onClick={() => reveal(items.length)}>{t('timetable.compact.showAll')}</button>}
      {limit > pageSize && <button type="button" className="planning-secondary" aria-controls={id} disabled={disabled} onClick={() => {
        setLimit(pageSize); requestAnimationFrame(() => heading.current?.focus())
      }}>{t('timetable.compact.shorten')}</button>}
    </div>}
  </div>
}
