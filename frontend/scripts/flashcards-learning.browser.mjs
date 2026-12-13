import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'

const bundle = await build({ stdin: { contents: "export {backupFixture} from './src/flashcards/testFixtures'; export {storageNameFor} from './src/flashcards/mobile/images'; export {inspectBackup} from './src/flashcards/preview'; export {summarize} from './src/flashcards/repository'", resolveDir: process.cwd() }, bundle: true, write: false, platform: 'node', format: 'esm' })
const { backupFixture, storageNameFor, inspectBackup, summarize } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`)
const url = process.env.FOCUS_TEST_URL ?? 'http://127.0.0.1:4173'
const now = new Date('2026-12-13T11:00:00Z').getTime()
const browser = await chromium.launch({ executablePath: process.env.FOCUS_BROWSER_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--disable-gpu', '--in-process-gpu', '--no-sandbox'] })
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Berlin' })
  await context.route('**/api/**', route => route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }))
  await context.route('**/fixture-origin', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Isolated synthetic fixture</title>' }))
  const page = await context.newPage(), errors = [], writes = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => { if (request.url().includes('/api/') && !['GET', 'HEAD'].includes(request.method())) writes.push(request.url()) })
  await page.clock.install({ time: new Date(now) })
  await page.goto(`${url}/fixture-origin`)
  // Synthetic scale fixture, never the user's real deck or real learning history.
  const images = await page.evaluate(() => Array.from({ length: 206 }, (_, i) => {
    const canvas = document.createElement('canvas'); canvas.width = 2; canvas.height = 2
    const ctx = canvas.getContext('2d'); ctx.fillStyle = `rgb(${i},80,160)`; ctx.fillRect(0, 0, 2, 2)
    return canvas.toDataURL('image/png').split(',')[1]
  }))
  const backup = backupFixture()
  backup.decks = [{ ...backup.decks[0], name: 'Energie und Klimaschutz (synthetischer Test)' }]
  backup.settings = [{ ...backup.settings[0], newCardsPerDay: 2, extraNewToday: 0, extraDayStart: null }]
  backup.cards = Array.from({ length: 324 }, (_, i) => ({ id: i + 1, deckId: 1, front: `<b>Frage ${i + 1}</b>${i < 206 ? `<img src="test-${i}.png">` : ''}`, back: `Antwort ${i + 1}`, createdAt: now - 864000000 + i, topic: null }))
  backup.schedules = backup.cards.map(card => ({ cardId: card.id, dueAt: card.id <= 3 ? now - 1000 : now + 86400000,
    stability: card.id <= 272 ? 5.123456789 : 0, difficulty: card.id <= 272 ? 6.25 : 0, elapsedDays: 2, scheduledDays: 5,
    learningSteps: 0, reps: card.id <= 272 ? 1 : 0, lapses: 0, state: card.id <= 272 ? 2 : 0,
    lastReviewAt: card.id <= 272 ? now - 86400000 : null, introducedAt: card.id === 272 ? now - 10000 : card.id <= 272 ? now - 864000000 : null,
    followUpPending: false }))
  backup.reviews = Array.from({ length: 272 }, (_, i) => ({ id: i + 1, cardId: i + 1, rating: 3, reviewedAt: now - 86400000, studySessionId: i < 260 ? Math.floor(i / 4) + 1 : null }))
  backup.studySessions = Array.from({ length: 65 }, (_, i) => ({ id: i + 1, deckId: 1, startedAt: now - 86400000, cardIds: [1, 2, 3, 4].map(n => i * 4 + n) }))
  backup.media = images.map((dataBase64, i) => ({ id: i + 1, originalName: `test-${i}.png`, mimeType: 'image/png', dataBase64, storageName: storageNameFor(new Uint8Array(Buffer.from(dataBase64, 'base64')), 'png') }))
  backup.cardMedia = backup.media.map(media => ({ cardId: media.id, side: 'front', mediaId: media.id }))
  const preview = await inspectBackup('synthetic-scale-v3.json', JSON.stringify(backup)), importedAt = new Date(now).toISOString()
  const archive = { ...preview, importedAt }, manifest = summarize(preview, importedAt)
  // Seed the actual old schema, then exercise the production v1 -> v2 additive upgrade.
  await page.evaluate(({ archive, manifest }) => new Promise((resolve, reject) => {
    localStorage.setItem('focus-learning-sentinel', 'existing Focus data')
    const request = indexedDB.open('focus-flashcards-v1', 1)
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore('archives', { keyPath: 'fingerprint' }).add(archive)
      db.createObjectStore('imports', { keyPath: 'id' }).add(manifest)
      db.createObjectStore('moduleLinks', { keyPath: ['importId', 'deckId'] })
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => { request.result.close(); resolve() }
  }), { archive, manifest })
  const read = () => page.evaluate(importId => new Promise((resolve, reject) => {
    const request = indexedDB.open('focus-flashcards-v1')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction(['archives', 'learning', 'learningCounters'], 'readonly')
      const original = tx.objectStore('archives').get(importId), state = tx.objectStore('learning').get([importId, 1]), counters = tx.objectStore('learningCounters').get(importId)
      tx.oncomplete = () => { resolve({ original: original.result, state: state.result, counters: counters.result }); db.close() }
      tx.onabort = () => { reject(tx.error); db.close() }
    }
  }), preview.fingerprint)
  await page.goto(`${url}/flashcards`, { waitUntil: 'domcontentloaded' })
  const deckButton = () => page.getByRole('button', { name: /Energie und Klimaschutz.*324 Karten/ })
  await deckButton().waitFor()
  assert.equal(await page.locator('.cards-card').count(), 0)
  const initialStorage = await page.evaluate(() => JSON.stringify(localStorage))
  await deckButton().click()
  await page.getByRole('button', { name: 'Jetzt lernen', exact: true }).click()
  await page.getByRole('button', { name: 'Antwort anzeigen' }).waitFor()
  assert.equal(await page.locator('.cards-learning-card').count(), 1)
  assert.equal(await page.getByLabel('Rückseite', { exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: 'Gut', exact: true }).count(), 0)
  await page.waitForFunction(() => [...document.images].some(img => img.alt === 'test-0.png' && img.complete && img.naturalWidth === 2))
  await page.getByRole('button', { name: 'Antwort anzeigen' }).click()
  await page.getByLabel('Rückseite', { exact: true }).waitFor()
  const firstVisit = (await read()).state.visit.id
  await page.getByRole('button', { name: 'Unterbrechen und zurück' }).click()
  await page.getByRole('button', { name: 'Sitzung fortsetzen', exact: true }).waitFor()
  await page.reload({ waitUntil: 'domcontentloaded' }); await deckButton().click()
  await page.getByRole('button', { name: 'Sitzung fortsetzen', exact: true }).click()
  await page.getByRole('button', { name: 'Gut', exact: true }).waitFor()
  let data = await read()
  assert.equal(data.state.visit.id, firstVisit); assert.equal(data.state.visit.phase, 'revealed')
  assert.equal(data.state.reviews.length, 0); assert.equal(data.state.sessions.length, 0)
  // Two same-frame clicks must still produce only one review.
  await page.getByRole('button', { name: 'Gut', exact: true }).evaluate(button => { button.click(); button.click() })
  await page.getByRole('button', { name: 'Antwort anzeigen' }).waitFor()
  data = await read(); assert.equal(data.state.reviews.length, 1); assert.equal(data.state.sessions.length, 1)
  assert.equal(data.state.visit.currentCardId, 2); assert.equal(data.state.reviews[0].id, 273); assert.equal(data.state.sessions[0].id, 66)
  await page.reload({ waitUntil: 'domcontentloaded' }); await deckButton().click()
  await page.getByRole('button', { name: 'Sitzung fortsetzen', exact: true }).click()
  await page.getByRole('button', { name: 'Antwort anzeigen' }).click()
  await page.getByRole('button', { name: 'Nochmals', exact: true }).click()
  await page.getByRole('button', { name: 'Antwort anzeigen' }).click()
  await page.getByRole('button', { name: 'Einfach', exact: true }).click()
  await page.getByRole('heading', { name: 'Kurze Lernpause' }).waitFor()
  for (let repeat = 0; repeat < 2; repeat++) {
    const storedDue = (await read()).state.updates.find(row => row.cardId === 2).dueAt
    const browserNow = await page.evaluate(() => Date.now())
    await page.clock.fastForward(Math.max(0, storedDue - browserNow) + 100)
    await page.getByRole('button', { name: 'Antwort anzeigen' }).waitFor()
    assert.equal((await read()).state.visit.currentCardId, 2)
    await page.getByRole('button', { name: 'Antwort anzeigen' }).click()
    await page.getByRole('button', { name: 'Nochmals', exact: true }).click()
  }
  await page.getByRole('heading', { name: 'Für jetzt fertig' }).waitFor()
  data = await read(); assert.equal(data.state.reviews.length, 5); assert.equal(data.state.sessions.length, 1)
  assert.deepEqual(data.state.sessions[0].cardIds, [1, 2, 3])
  assert.deepEqual(data.state.visit.failures, [[2, 3]])
  await page.getByRole('button', { name: 'Sitzung beenden', exact: true }).click()
  await page.getByLabel('Lernumfang').selectOption('new')
  await page.getByRole('button', { name: 'Jetzt lernen', exact: true }).click()
  await page.getByRole('button', { name: 'Jetzt selbst abfragen', exact: true }).click()
  await page.getByRole('button', { name: 'Antwort anzeigen' }).waitFor()
  assert.equal((await read()).state.visit.currentCardId, 273)
  await page.getByRole('button', { name: 'Antwort anzeigen' }).click()
  await page.getByRole('button', { name: 'Einfach', exact: true }).click()
  await page.getByRole('heading', { name: 'Für jetzt fertig' }).waitFor()
  data = await read()
  const newSchedule = data.state.updates.find(row => row.cardId === 273)
  assert.equal(newSchedule.dueAt, new Date('2026-12-13T23:00:00Z').getTime())
  assert.equal(newSchedule.followUpPending, true); assert.equal(data.state.reviews.length, 6); assert.equal(data.state.sessions.length, 2)
  assert.deepEqual(data.original, archive)
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), initialStorage)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await page.getByRole('button', { name: 'Sitzung beenden', exact: true }).click()
  await page.getByRole('button', { name: 'Alle Karten ansehen' }).click()
  await page.getByRole('heading', { name: 'Karten ansehen', exact: true }).waitFor()
  assert.equal(await page.locator('.cards-card').count(), 10)
  await page.getByRole('button', { name: 'Nächste Karten' }).click()
  assert.equal(await page.locator('.cards-card').count(), 10)
  assert.deepEqual(errors, []); assert.deepEqual(writes, [])
  console.log('PASS: Edge mobile 390px, synthetic 324 cards / 272 reviews / 65 sessions / 206 images: nondestructive v1 upgrade, front/reveal, images, pause/reload/resume, double click, exact sessions, timed repetitions, 3-failure cap, imported daily cap, next-day rule, separate paginated cards, immutable original and Focus data.')
  await context.close()
} finally { await browser.close() }
