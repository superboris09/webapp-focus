/** Share of `whole` that `part` covers, as 0..100. A missing or zero whole is 0. */
export function percentOf(part: number, whole: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0) return 0
  if (part <= 0) return 0
  return Math.min(100, Math.round((part / whole) * 100))
}
