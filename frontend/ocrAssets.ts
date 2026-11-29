import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { readFileSync, readdirSync } from 'node:fs'
import type { Plugin } from 'vite'

const require = createRequire(import.meta.url)
/** Same-origin OCR assets in dev and production. No runtime CDN fallback is needed. */
export function ocrAssets(): Plugin {
  const core = dirname(require.resolve('tesseract.js-core/package.json'))
  const assets = new Map<string, { path: string; type: string }>([
    ['worker.min.js', { path: require.resolve('tesseract.js/dist/worker.min.js'), type: 'text/javascript' }],
    ['deu.traineddata.gz', { path: join(dirname(require.resolve('@tesseract.js-data/deu/package.json')), '4.0.0_best_int/deu.traineddata.gz'), type: 'application/octet-stream' }],
    ...readdirSync(core).filter(name => name.endsWith('.wasm.js')).map(name => [name, { path: join(core, name), type: 'text/javascript' }] as const),
    ['LICENSE-tesseract-core.txt', { path: join(core, 'LICENSE'), type: 'text/plain' }],
    ['LICENSE-tesseract.txt', { path: join(dirname(require.resolve('tesseract.js/package.json')), 'LICENSE.md'), type: 'text/plain' }],
  ])
  let base = '/'
  return {
    name: 'focus-local-ocr-assets',
    configResolved(config) { base = config.base },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const prefix = `${base}ocr/`
        const pathname = (req.url ?? '').split('?')[0]
        if (!pathname.startsWith(prefix)) return next()
        const asset = assets.get(pathname.slice(prefix.length))
        if (!asset) { res.statusCode = 404; res.end('OCR asset not found'); return }
        try { res.setHeader('Content-Type', asset.type); res.end(readFileSync(asset.path)) }
        catch { res.statusCode = 500; res.end('OCR asset unavailable') }
      })
    },
    generateBundle() {
      for (const [name, asset] of assets) this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: readFileSync(asset.path) })
    },
  }
}
