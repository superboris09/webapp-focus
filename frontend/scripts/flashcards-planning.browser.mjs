import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const bundle = await build({ stdin: { contents: `export {backupFixture} from './src/flashcards/testFixtures';
  export {FlashcardsRepository} from './src/flashcards/repository';
  export {emptyActivityDocument} from './src/timetable/learning-activity/types';`, resolveDir: process.cwd() },
  bundle: true, write: false, platform: 'browser', format: 'iife', globalName: 'focusTest' })
const tools = bundle.outputFiles[0].text
const url = process.env.FOCUS_TEST_URL ?? 'http://127.0.0.1:4173'
const browser = await chromium.launch({ executablePath: process.env.FOCUS_BROWSER_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true, args: ['--disable-gpu', '--in-process-gpu', '--no-sandbox'] })
const artifacts = await mkdtemp(join(tmpdir(), 'focus-flashcards-planning-'))
try {
  // A new, isolated browser profile: never opens the user's real IndexedDB or localStorage.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Berlin' })
  await context.route('**/api/**', route => route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }))
  await context.route('**/fixture-origin', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Synthetic fixture</title>' }))
  const page = await context.newPage(), errors = [], writes = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => { if (request.url().includes('/api/') && !['GET', 'HEAD'].includes(request.method())) writes.push(request.url()) })
  const now = new Date('2027-01-15T11:00:00Z').getTime()
  await page.clock.install({ time: new Date(now) })
  await page.goto(`${url}/fixture-origin`)
  await page.addScriptTag({ content: tools })
  const source = await page.evaluate(async now => {
    const backup = focusTest.backupFixture()
    backup.decks[0].name = 'Energie und Klimaschutz (Test)'
    for (const [id, name] of [[3, 'Verwaister Stapel'], [4, 'Freier Stapel']]) {
      backup.decks.push({ ...backup.decks[0], id, name })
      backup.settings.push({ ...backup.settings[0], deckId: id })
      backup.cards.push({ ...backup.cards[0], id: id + 2, deckId: id, front: `Frage ${id}`, back: `Antwort ${id}` })
      backup.schedules.push({ ...backup.schedules[0], cardId: id + 2 })
    }
    backup.schedules[1].dueAt = now - 1000
    backup.schedules[2].dueAt = now + 30000
    backup.schedules[3].dueAt = now + 86400000
    const repo = new focusTest.FlashcardsRepository(), prepared = await repo.prepare('planning-test.json', JSON.stringify(backup))
    await repo.importBackup(prepared.preview, prepared.preview.fingerprint)
    const importId = prepared.preview.fingerprint, moduleId = '00000000-0000-4000-8000-000000000001'
    for (const deckId of [1, 2]) await repo.setModuleLink({ importId, deckId, moduleId })
    await repo.setModuleLink({ importId, deckId: 3, moduleId: '00000000-0000-4000-8000-000000000002' })
    const timestamp = new Date(now - 86400000).toISOString()
    localStorage.setItem('focus.demo.modules', JSON.stringify({ version: 1, modules: [{ id: moduleId, name: 'Energietechnik', examDate: null,
      creditPoints: 6, examAttempt: 1, difficulty: 'medium', createdAt: timestamp, updatedAt: timestamp }] }))
    const activity = focusTest.emptyActivityDocument()
    activity.revision = 1; activity.updatedAt = timestamp
    activity.blocks.push({ id: '00000000-0000-4000-8000-000000000003', moduleId, date: '2027-01-15', startTime: '12:00', endTime: '13:00',
      goal: 'Wiederholung Energie', source: 'manual', createdAt: timestamp, updatedAt: timestamp })
    localStorage.setItem('focus.demo.learningBlocks', JSON.stringify(activity))
    return importId
  }, now)
  const snapshot = () => page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('focus-flashcards-v1')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction(Array.from(db.objectStoreNames), 'readonly'), data = {}
      for (const name of db.objectStoreNames) { const rows = tx.objectStore(name).getAll(); rows.onsuccess = () => { data[name] = rows.result } }
      tx.oncomplete = () => { db.close(); resolve({ data, local: JSON.stringify(localStorage) }) }
      tx.onabort = () => { db.close(); reject(tx.error) }
    }
  }))
  const initial = await snapshot()
  await page.goto(`${url}/timetable`)
  const all = page.getByRole('region', { name: 'Karteikarten', exact: true })
  await all.getByText('Freier Stapel', { exact: true }).waitFor()
  assert.equal(await all.locator('li').count(), 4)
  assert.equal(await page.getByRole('region', { name: 'Passende Karteikarten', exact: true }).locator('li').count(), 2)
  assert.match(await all.innerText(), /1 jetzt fällig · 1 heute später fällig/)
  assert.match(await all.innerText(), /Ohne Modulzuordnung/)
  assert.match(await all.innerText(), /Nicht mehr verfügbares Modul/)
  assert.deepEqual(await snapshot(), initial, 'Today must not initialize learning rows or modify Focus data')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await page.screenshot({ path: join(artifacts, 'today-mobile.png'), fullPage: true })
  // Real clock crossing a due instant refreshes the count, with no schedule write.
  await page.clock.fastForward(31000)
  await all.getByText('2 jetzt fällig · 0 heute später fällig · 1 neue Karten heute verfügbar', { exact: true }).waitFor()
  assert.deepEqual(await snapshot(), initial)
  await page.goto(`${url}/timetable/calendar`)
  const entry = page.getByRole('button', { name: /Energietechnik.*12:00/ }).first()
  await entry.click()
  const matching = page.getByRole('region', { name: 'Passende Karteikarten', exact: true })
  await matching.getByText('Spanisch', { exact: true }).waitFor()
  assert.equal(await matching.locator('li').count(), 2)
  assert.deepEqual(await snapshot(), initial, 'Calendar details must be read-only')
  await matching.getByRole('link', { name: 'Jetzt wiederholen', exact: true }).click()
  await page.getByRole('button', { name: 'Antwort anzeigen', exact: true }).waitFor()
  const started = await snapshot(), visit = started.data.learning.find(state => state.deckId === 1).visit.id
  assert.equal(started.data.learning.find(state => state.deckId === 1).sessions.length, 0)
  await page.reload()
  await page.getByRole('button', { name: 'Antwort anzeigen', exact: true }).waitFor()
  assert.equal((await snapshot()).data.learning.find(state => state.deckId === 1).visit.id, visit)
  await page.getByRole('button', { name: 'Antwort anzeigen', exact: true }).click()
  await page.getByRole('button', { name: 'Gut', exact: true }).click()
  await page.getByRole('button', { name: 'Unterbrechen und zurück', exact: true }).click()
  await page.getByRole('link', { name: 'Zurück zu Heute', exact: true }).click()
  await all.getByRole('link', { name: 'Sitzung fortsetzen', exact: true }).waitFor()
  const rated = await snapshot()
  assert.equal(rated.data.learning.find(state => state.deckId === 1).reviews.length, 1)
  assert.equal(rated.data.learning.find(state => state.deckId === 1).sessions.length, 1)
  assert.equal(rated.local, initial.local, 'No automatic minutes, feedback, goal or calendar write')
  assert.deepEqual(rated.data.archives, initial.data.archives)
  await all.getByRole('link', { name: 'Sitzung fortsetzen', exact: true }).click()
  await page.getByRole('button', { name: 'Antwort anzeigen', exact: true }).waitFor()
  assert.equal((await snapshot()).data.learning.find(state => state.deckId === 1).visit.id, visit)
  await page.goBack()
  await all.getByRole('link', { name: 'Sitzung fortsetzen', exact: true }).waitFor()
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.screenshot({ path: join(artifacts, 'today-desktop.png'), fullPage: true })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  const beforeStale = await snapshot()
  await page.goto(`${url}/flashcards?import=missing&deck=1&study=review`)
  await page.getByRole('alert').filter({ hasText: 'nicht mehr verfügbar' }).waitFor()
  const stale = await snapshot()
  assert.deepEqual(stale, beforeStale, 'A stale direct link must not initialize or change any deck')
  assert.equal(stale.data.learning.find(state => state.deckId === 1).reviews.length, 1)
  assert.equal(stale.local, initial.local)
  await page.goto(`${url}/flashcards?import=${source}&deck=-1`)
  await page.getByRole('alert').filter({ hasText: 'ungültig' }).waitFor()
  assert.deepEqual(await snapshot(), stale)
  assert.deepEqual(errors, []); assert.deepEqual(writes, [])
  console.log(JSON.stringify({ passed: true, checks: ['Today read-only', 'calendar module filtering', 'unlinked/orphan modules', 'due refresh', 'direct start',
    'reload/back/resume same visit', 'rating exactly once', 'no Focus writes', 'stale/invalid links', 'mobile/desktop layout'], screenshots: artifacts }))
  await context.close()
} finally { await browser.close() }
