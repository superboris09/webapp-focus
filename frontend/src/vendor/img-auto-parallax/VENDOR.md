# Vendored img-auto-parallax

Pinned commit: `bfc2dd2f7f1ab68004345fcf22385235e0f42a53`
Release: `v0.3.2` (2026-12-03)
Upstream: https://github.com/antfu/img-auto-parallax
License: MIT, see `LICENSE.md` in this folder. Copyright Anthony Fu.

This is a source copy, not an npm dependency. The published package is newer than the 7-day `min-release-age` in `frontend/.npmrc`, so it is not installed from the registry.

## What is included

The WebGL parallax renderer and the helpers it needs to draw a photo from a precomputed depth map:

- `webgl.ts` — the parallax shader and renderer
- `fit.ts` — object-fit math
- `preprocess.ts`, `depth-map.ts`, `storage.ts`, `utils.ts` — decode a depth image and smooth the pointer
- `element.ts`, `define.ts` — a small `<img-auto-parallax>` host around that renderer

`element.ts` and `define.ts` are written for this app. They call the vendored renderer. They are not a second copy of the upstream custom element.

## What was left out, and why

The default upstream path estimates depth in the browser:

- Depth Anything V2 Small, about 19 MB, bundled as `depth-anything-v2-small-q4f16.onnx`
- FastDepth, about 5 MB, bundled as `fastdepth-320x256.onnx`
- If the GPU has no `shader-f16`, a further 27 MB file is fetched from `huggingface.co`
- The MiDaS preset fetches about 64 MB from `vgpu.sh`
- `onnxruntime-web` loads multi-megabyte WebAssembly, and `vgpu` is the WebGPU runtime

That is a heavy download, and the Hugging Face and vgpu.sh URLs are third-party network calls. None of those files or packages are in this app. Nothing here fetches them.

Upstream documents another path: pass `src-depth` and use the WebGL renderer. The page then needs the photo and a small depth image, and it does not load a model, ONNX Runtime, or WebAssembly. This copy is that path.

The depth images under `frontend/src/assets/guide/` were made on this machine. Each one is a small grayscale PNG where the middle of the picture is a little nearer than the edges. They are not the output of the neural model. That keeps the model, and any download of it, out of the site. The renderer is still the library's WebGL parallax shader, at a low strength so the demo text stays readable.

## Runtime cost

The guide section renders a normal `<img>` first. The renderer is loaded with a dynamic `import()` only after a photo is near the viewport, and only when motion is allowed, data saver is off, the device is not low-power, and WebGL exists. If that import throws, or the renderer cannot start, the `<img>` stays. `prefers-reduced-motion` never starts the canvas. There is no extra work on the first load of the hero, and no request leaves this site.
