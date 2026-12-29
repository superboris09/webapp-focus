import { useI18n } from '../i18n'
import { chipSelected, toggleChip } from './present'

type ReflectionPromptProps = {
  legend: string
  name: string
  value: string
  chips: readonly string[]
  onChange: (value: string) => void
}

export default function ReflectionPrompt({
  legend,
  name,
  value,
  chips,
  onChange,
}: ReflectionPromptProps) {
  const { t } = useI18n()
  const fieldId = `reflection-${name}`

  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="reflection-chips" role="group" aria-label={t('reflection.quickPicks', { legend })}>
        {chips.map((chip) => {
          const pressed = chipSelected(value, chip)
          return (
            <button
              key={chip}
              type="button"
              className="reflection-chip"
              aria-pressed={pressed}
              onClick={() => onChange(toggleChip(value, chip))}
            >
              {chip}
            </button>
          )
        })}
      </div>
      <label className="reflection-field" htmlFor={fieldId}>
        <span className="sr-only">{legend}</span>
        <textarea id={fieldId} value={value} rows={3} onChange={(event) => onChange(event.target.value)} />
      </label>
    </fieldset>
  )
}
