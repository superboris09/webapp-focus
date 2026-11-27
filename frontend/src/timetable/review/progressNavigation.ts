export const progressViews = ['overview', 'feedback', 'review', 'history'] as const
export type ProgressView = typeof progressViews[number]
export function progressView(value: string | null): ProgressView {
  return progressViews.find(view => view === value) ?? 'overview'
}
