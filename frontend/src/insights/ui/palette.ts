export interface SeriesPalette {
  actual: string
  goal: string
  last: string
  ochre: string
  slate: string
  ink: string
  band: string
  paper: string
  likely: string
  likelyText: string
}

export function seriesPalette(dark: boolean): SeriesPalette {
  if (dark) {
    return {
      actual: '#69dbb2',
      goal: '#fcf6e4',
      last: '#69dbb2',
      ochre: '#f2cc5a',
      slate: '#8eaa98',
      ink: 'rgba(252, 246, 228, 0.7)',
      band: 'rgba(105, 219, 178, 0.18)',
      paper: '#051a13',
      likely: '#1e5f4a',
      likelyText: '#fcf6e4',
    }
  }
  return {
    actual: '#1e5f4a',
    goal: '#0f3933',
    last: '#1e5f4a',
    ochre: '#7a4f10',
    slate: '#3a8070',
    ink: 'rgba(15, 57, 51, 0.7)',
    band: 'rgba(30, 95, 74, 0.12)',
    paper: '#fcf6e4',
    likely: '#1e5f4a',
    likelyText: '#fcf6e4',
  }
}

export const TONES = ['moss', 'ochre', 'slate', 'ink'] as const
export type Tone = (typeof TONES)[number]

export function toneColor(palette: SeriesPalette, tone: Tone) {
  if (tone === 'ochre') return palette.ochre
  if (tone === 'slate') return palette.slate
  if (tone === 'ink') return palette.ink
  return palette.actual
}
