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
      actual: '#8fb59c',
      goal: '#efe6d6',
      last: '#8fb59c',
      ochre: '#d8a957',
      slate: '#9fb0c0',
      ink: 'rgba(246, 240, 230, 0.7)',
      band: 'rgba(143, 181, 156, 0.18)',
      paper: '#1b1713',
      likely: '#2c4638',
      likelyText: '#ffffff',
    }
  }
  return {
    actual: '#2c4638',
    goal: '#221c16',
    last: '#2c4638',
    ochre: '#a8741f',
    slate: '#4f6475',
    ink: 'rgba(34, 28, 22, 0.7)',
    band: 'rgba(44, 70, 56, 0.12)',
    paper: '#efe6d6',
    likely: '#2c4638',
    likelyText: '#ffffff',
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
