import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'

// Run against a built Vite preview. Uses an isolated browser context and synthetic data only.
const bundle = await build({ stdin: { contents: "export {backupFixture} from './src/flashcards/testFixtures'; export {storageNameFor} from './src/flashcards/mobile/images'", resolveDir: process.cwd() }, bundle: true, write: false, platform: 'node', format: 'esm' })
const { backupFixture, storageNameFor } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)
const backup = backupFixture()
const browser = await chromium.launch({
  executablePath: process.env.FOCUS_BROWSER_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true, args: ['--disable-gpu', '--in-process-gpu', '--no-sandbox'],
})
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await context.addInitScript(() => {
    if (location.protocol !== 'http:' || localStorage.getItem('focus-browser-fixture-initialized')) return
    localStorage.setItem('focus-browser-fixture-initialized', '1')
    localStorage.setItem('focus.demo.modules', JSON.stringify({ version: 1, modules: [{
      id: '00000000-0000-4000-8000-000000000001', name: 'Testmodul', examDate: null, creditPoints: 5,
      examAttempt: 1, difficulty: 'medium', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
    }] }))
    localStorage.setItem('focus-browser-history-sentinel', 'unverändert')
  })
  await context.route('**/api/**', route => route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }))
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  console.log('Edge ready; loading Focus preview')
  const errors = [], writes = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => { if (request.url().includes('/api/') && !['GET', 'HEAD'].includes(request.method())) writes.push(request.url()) })
  await page.goto(`${process.env.FOCUS_TEST_URL ?? 'http://127.0.0.1:4173'}/flashcards`, { waitUntil: 'domcontentloaded' })
  await page.getByLabel('JSON-Backup auswählen', { exact: false }).waitFor()
  await page.waitForFunction(() => !document.querySelector('input[type=file]').disabled)
  console.log('Page loaded; selecting synthetic backup')
  const initialStorage = await page.evaluate(() => JSON.stringify(localStorage))
  const generated = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 2; canvas.height = 2
    canvas.getContext('2d').fillRect(0, 0, 2, 2)
    return [canvas.toDataURL('image/jpeg'), canvas.toDataURL('image/webp')]
  })
  for (const [index, mimeType, extension, dataBase64] of [
    [2, 'image/jpeg', 'jpg', generated[0].split(',')[1]],
    [3, 'image/webp', 'webp', generated[1].split(',')[1]],
    [4, 'image/gif', 'gif', 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'],
  ]) {
    const originalName = `generated.${extension}`
    backup.media.push({ id: index, mimeType, originalName, storageName: storageNameFor(new Uint8Array(Buffer.from(dataBase64, 'base64')), extension), dataBase64 })
    backup.cardMedia.push({ cardId: 1, side: 'back', mediaId: index })
    backup.cards[0].back += `<img src="${originalName}">`
  }
  const upload = async value => {
    const panel = page.locator('.cards-import-panel')
    if (!await panel.evaluate(element => element.open)) await panel.locator(':scope > summary').click()
    await page.locator('input[type=file]').first().setInputFiles({ name: 'synthetic-v3.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) })
  }
  await upload(backup)
  await page.getByLabel('Importvorschau').waitFor()
  console.log('Preview validated, including decoded image')
  const importButton = page.getByRole('button', { name: 'Jetzt vollständig importieren' })
  assert.equal(await importButton.isDisabled(), true)
  const readArchives = () => page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('focus-flashcards-v1')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction(['archives', 'imports'], 'readonly')
      const a = tx.objectStore('archives').getAll(), b = tx.objectStore('imports').getAll()
      tx.oncomplete = () => { resolve({ archives: a.result, imports: b.result }); db.close() }
      tx.onabort = () => { reject(tx.error); db.close() }
    }
  }))
  assert.equal((await readArchives()).archives.length, 0)
  await page.getByLabel('Dieses Backup vollständig in Karteikarten übernehmen.').check()
  await importButton.click()
  await page.getByText('Backup vollständig importiert.', { exact: false }).waitFor()
  const saved = await readArchives()
  assert.equal(saved.archives.length, 1)
  assert.deepEqual(saved.archives[0].backup, backup)
  assert.deepEqual(JSON.parse(saved.archives[0].source), backup)
  await page.getByRole('button', { name: /Mechanik.*3 Karten/ }).click()
  await page.getByRole('heading', { name: 'Mechanik', exact: true }).waitFor()
  await page.getByText('Modulzuordnung und Sicherung', { exact: true }).click()
  await page.getByLabel('Focus-Modul (optional)').selectOption('00000000-0000-4000-8000-000000000001')
  await page.getByText('Zuordnung lokal gespeichert.').waitFor()
  await page.getByRole('button', { name: 'Alle Karten ansehen' }).click()
  const image = page.getByRole('img', { name: 'pixel.png' })
  await image.scrollIntoViewIfNeeded()
  await page.waitForFunction(() => [...document.querySelectorAll('img')].some(img => img.alt === 'pixel.png' && img.complete && img.naturalWidth === 1))
  await page.reload()
  await page.getByRole('button', { name: /Mechanik.*3 Karten/ }).waitFor()
  const reexport = structuredClone(backup)
  reexport.exportedAt = '2026-12-12T10:00:00Z'; reexport.cards.reverse()
  await upload(reexport)
  await page.getByText('Dieser Datenbestand wurde bereits importiert.', { exact: false }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Jetzt vollständig importieren' }).count(), 0)
  await page.getByRole('button', { name: 'Vorschau schließen' }).click()
  const changed = structuredClone(backup); changed.schedules[0].dueAt += 1
  await upload(changed)
  await page.getByText('IDs oder Stapelnamen überschneiden sich', { exact: false }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Jetzt vollständig importieren' }).count(), 0)
  await page.getByRole('button', { name: 'Vorschau schließen' }).click()
  const missingMedia = structuredClone(backup); missingMedia.media = []
  await upload(missingMedia)
  await page.getByRole('alert').filter({ hasText: /Bild/ }).waitFor()
  const brokenMedia = structuredClone(backup), bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])
  brokenMedia.media[0].dataBase64 = Buffer.from(bytes).toString('base64')
  brokenMedia.media[0].storageName = storageNameFor(bytes, 'png')
  await upload(brokenMedia)
  await page.getByRole('alert').filter({ hasText: /beschädigt/ }).waitFor()
  const before = await readArchives()
  assert.deepEqual(before.archives[0].backup, backup)
  assert.equal(before.archives.length, 1)
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), initialStorage)
  assert.deepEqual(writes, [])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: /Mechanik.*3 Karten/ }).click()
  await page.getByRole('heading', { name: 'Mechanik', exact: true }).waitFor()
  await page.getByText('Modulzuordnung und Sicherung', { exact: true }).click()
  await page.waitForFunction(() => [...document.querySelectorAll('select')].some(select => select.value === '00000000-0000-4000-8000-000000000001'))
  assert.equal(await page.getByLabel('Focus-Modul (optional)').inputValue(), '00000000-0000-4000-8000-000000000001')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  assert.deepEqual(errors, [])
  console.log('PASS: real Edge: confirmation, complete IndexedDB roundtrip, PNG/JPEG/WebP/GIF decoding, reload, duplicate re-export, conflict, missing/corrupt media, module link, unchanged Focus storage, mobile layout.')
  await context.close()
} finally { await browser.close() }
