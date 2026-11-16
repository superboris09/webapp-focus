import { addDays, weekDays, weekStart } from './calendar'

export function selectedCalendarDay(week: string, today: string, selectedDate: string): string {
  const days = weekDays(week)
  return days.includes(selectedDate) ? selectedDate : days.includes(today) ? today : week
}

export function adjacentWeek(week: string, offset: number): string | null {
  try { const next = addDays(week, offset); weekDays(next); return next } catch { return null }
}

export default function WeekNavigation({ week, today, onWeekChange, disabled = false, label = 'Kalenderwoche' }: {
  week: string; today: string; onWeekChange: (week: string) => void; disabled?: boolean; label?: string
}) {
  const previous = adjacentWeek(week, -7), next = adjacentWeek(week, 7)
  return <nav className="module-actions week-navigation" aria-label={label}>
    <button type="button" disabled={disabled || !previous} onClick={() => { if (previous && !disabled) onWeekChange(previous) }}>Vorherige Woche</button>
    <button type="button" disabled={disabled} onClick={() => { if (!disabled) onWeekChange(weekStart(today)) }}>Aktuelle Woche</button>
    <button type="button" disabled={disabled || !next} onClick={() => { if (next && !disabled) onWeekChange(next) }}>Nächste Woche</button>
  </nav>
}
