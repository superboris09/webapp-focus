// Types kept so the vendored helpers still typecheck.
// The model files, ONNX Runtime, and remote model URLs are not included.
// See VENDOR.md.

export interface DepthModelSpec {
  fixedSize?: readonly [number, number]
  multiple?: number
  normalization: 'imagenet' | 'unit'
  output: { kind: 'relative' } | { kind: 'metric'; near: number; far: number }
}
