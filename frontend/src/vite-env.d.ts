/// <reference types="vite/client" />

import type { DetailedHTMLProps, HTMLAttributes } from 'react'

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'img-auto-parallax': DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
        src?: string
        alt?: string
        'src-depth'?: string
        renderer?: string
        strength?: string
        loading?: 'eager' | 'lazy'
        width?: number | string
        height?: number | string
      }
    }
  }
}
