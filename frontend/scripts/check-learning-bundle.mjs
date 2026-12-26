import { readFile } from 'node:fs/promises'

const root = new URL('../dist/', import.meta.url)
const manifest = JSON.parse(await readFile(new URL('.vite/manifest.json', root), 'utf8'))
const visited = new Set()
function visit(key) {
  if (visited.has(key)) return
  visited.add(key)
  for (const dependency of manifest[key].imports ?? []) visit(dependency)
}
visit('index.html')
for (const key of visited) {
  const file = manifest[key].file
  if (/IntroPage|PaperGradient|three\.module|ParticleField|SpotlightReveal|ScrollFireBeam/.test(file)) throw new Error(`Presentation code is part of the static learning entry: ${file}`)
}
if (!manifest['index.html'].dynamicImports?.includes('src/public/IntroPage.tsx')) throw new Error('The home route must remain a dynamic import.')
const sizes = await Promise.all([...visited].map(async key => ({ file: manifest[key].file, bytes: (await readFile(new URL(manifest[key].file, root))).length })))
process.stdout.write(`${JSON.stringify({ staticEntry: sizes, presentationLoadedDynamically: true }, null, 2)}\n`)
