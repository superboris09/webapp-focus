export function browserSupportsWebGL(): boolean {
  if (typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    if (gl === null) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

/**
 * Reduced motion still starts the clock when a context exists. A throw from
 * context creation is contained here so the signup form stays mounted.
 */
export function runClock(
  reduced: boolean,
  deps: {
    supported: () => boolean
    start: (reduced: boolean) => () => void
  },
): () => void {
  try {
    if (!deps.supported()) return () => {}
    return deps.start(reduced)
  } catch (error) {
    console.error(error)
    return () => {}
  }
}
