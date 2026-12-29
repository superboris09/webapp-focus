import type { FormEvent, RefObject } from 'react'
import { useI18n } from '../i18n'

export default function BrainDumpCapture({
  field,
  inputRef,
  onField,
  onCapture,
}: {
  field: string
  inputRef: RefObject<HTMLTextAreaElement | null>
  onField: (value: string) => void
  onCapture: (typed: string) => void
}) {
  const { t } = useI18n()
  return (
    <form
      className="brain-dump-capture"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        onCapture(field)
      }}
    >
      <label htmlFor="brain-dump-capture">{t('brainDump.captureLabel')}</label>
      <textarea
        id="brain-dump-capture"
        ref={inputRef}
        rows={2}
        value={field}
        placeholder={t('brainDump.capturePlaceholder')}
        aria-keyshortcuts="Shift+B"
        aria-describedby="brain-dump-hint"
        onChange={(event) => onField(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            onCapture(field)
          }
        }}
      />
      <p id="brain-dump-hint" className="brain-dump-hint">
        {t('brainDump.captureHint')}
      </p>
      <button type="submit" className="button button-solid">
        {t('brainDump.saveThought')}
      </button>
    </form>
  )
}
