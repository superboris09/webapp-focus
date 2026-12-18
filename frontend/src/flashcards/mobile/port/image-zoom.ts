export const MAX_IMAGE_ZOOM = 5
export const DOUBLE_TAP_ZOOM = 2.5

export function clampZoom(scale: number): number {
  'worklet'
  if (!Number.isFinite(scale)) {
    return 1
  }

  return Math.min(MAX_IMAGE_ZOOM, Math.max(1, scale))
}

export function scaleAfterDoubleTap(scale: number): number {
  'worklet'
  return scale > 1 ? 1 : DOUBLE_TAP_ZOOM
}
