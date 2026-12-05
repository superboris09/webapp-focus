export type ParallaxSignals = {
  reducedMotion: boolean
  saveData: boolean
  /** Gigabytes reported by the browser, or null when it does not say. */
  deviceMemory: number | null
  hardwareConcurrency: number | null
  webgl: boolean
}

/**
 * The parallax canvas is an extra. These are the cases where the photo stays a plain image.
 * Low power means 2 GB of memory or fewer, or two CPU cores or fewer.
 */
export function parallaxAllowed(signals: ParallaxSignals): boolean {
  if (signals.reducedMotion || signals.saveData) return false
  if (signals.deviceMemory !== null && signals.deviceMemory <= 2) return false
  if (signals.hardwareConcurrency !== null && signals.hardwareConcurrency <= 2) return false
  return signals.webgl
}

export function readParallaxSignals(): ParallaxSignals {
  const nav = navigator as Navigator & {
    deviceMemory?: number
    connection?: { saveData?: boolean }
  }
  const memory = typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory) ? nav.deviceMemory : null
  const cores =
    typeof navigator.hardwareConcurrency === 'number' && Number.isFinite(navigator.hardwareConcurrency)
      ? navigator.hardwareConcurrency
      : null
  return {
    reducedMotion:
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.classList.contains('reduce-motion'),
    saveData: nav.connection?.saveData === true,
    deviceMemory: memory,
    hardwareConcurrency: cores,
    webgl: probeWebGL(),
  }
}

/** True only when this browser can create a WebGL context. A missing type is not enough. */
function probeWebGL(): boolean {
  if (typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl')
    if (!gl) return false
    const context = gl as WebGLRenderingContext
    context.getExtension?.('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

/** True when the parallax module loaded. A thrown import stays on the plain image. */
export async function loadParallax(importer: () => Promise<unknown>): Promise<boolean> {
  try {
    await importer()
    return true
  } catch {
    return false
  }
}
