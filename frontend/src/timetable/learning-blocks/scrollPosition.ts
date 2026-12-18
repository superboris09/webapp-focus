/** One timeline viewport, remembered separately for each displayed week. */
export class CalendarScrollPositions {
  private readonly positions = new Map<string, number>()
  remember(week: string, top: number): void {
    if (Number.isFinite(top) && top >= 0) this.positions.set(week, top)
  }
  restore(week: string, viewport: { scrollTop: number }): void {
    viewport.scrollTop = this.positions.get(week) ?? 8 * 48
  }
}
