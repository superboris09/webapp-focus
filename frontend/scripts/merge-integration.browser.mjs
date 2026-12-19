import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'

const origin = process.env.FOCUS_TEST_URL ?? 'http://127.0.0.1:4173'
const api = 'http://127.0.0.1:14317'
const directory = await mkdtemp(join(tmpdir(), 'focus-merge-integration-'))
const orphanFile = join(directory, 'notes', '00000000-0000-4000-8000-0000000000aa', '00000000-0000-4000-8000-0000000000bb', 'original.txt')
await mkdir(dirname(orphanFile), { recursive: true })
await writeFile(orphanFile, 'Keep this synthetic pre-existing file')
const bundle = await build({ stdin: { contents: `export {backupFixture} from './src/flashcards/testFixtures';
 export {FlashcardsRepository} from './src/flashcards/repository';
 export {emptyOrganizer} from './src/study/organizer';
 export {emptyActivityDocument} from './src/timetable/learning-activity/types';
 export {emptyPlanningSettings} from './src/timetable/planning/types';`, resolveDir: process.cwd() },
 bundle: true, write: false, platform: 'browser', format: 'iife', globalName: 'mergeTest' })
const backendEnv = { ...process.env, HOST: '127.0.0.1', PORT: '14317', DB_DRIVER: 'sqlite', SQLITE_PATH: join(directory, 'app.db'),
   FOCUS_SESSION_FILE: join(directory, 'legacy.json'), NOTES_ROOT: join(directory, 'notes') }
delete backendEnv.NOTES_ORPHAN_SWEEP
const backend = spawn(process.execPath, ['dist/main.js'], { cwd: resolve('../backend'), windowsHide: true,
 env: backendEnv, stdio: ['ignore', 'pipe', 'pipe'] })
let backendLog = ''
backend.stdout.on('data', data => { backendLog += data }); backend.stderr.on('data', data => { backendLog += data })
let browser, page
try {
  let ready = false
  for (let attempt = 0; attempt < 100; attempt++) {
    if (backend.exitCode !== null) throw new Error(`Isolated backend exited: ${backendLog}`)
    try { if ((await fetch(`${api}/api/health`)).ok) { ready = true; break } } catch {}
    await delay(100)
  }
  assert(ready, backendLog)
  assert.equal(await readFile(orphanFile, 'utf8'), 'Keep this synthetic pre-existing file', 'Default startup must not sweep existing Notes files')
  browser = await chromium.launch({ executablePath: process.env.FOCUS_BROWSER_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    headless: true, args: ['--disable-gpu', '--in-process-gpu', '--no-sandbox'] })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Berlin' })
  await context.route('**/api/**', async route => {
    const requestUrl = new URL(route.request().url()), target = new URL(api)
    requestUrl.port = target.port
    await route.fulfill({ response: await route.fetch({ url: requestUrl.href }) })
  })
  page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${origin}/timetable`)
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  await page.evaluate(async () => {
    const repo = new mergeTest.FlashcardsRepository(), prepared = await repo.prepare('synthetic-merge.json', JSON.stringify(mergeTest.backupFixture()))
    await repo.importBackup(prepared.preview, prepared.preview.fingerprint)
    const organizer = mergeTest.emptyOrganizer()
    organizer.modules.push({ id: '00000000-0000-4000-8000-000000000001', name: 'Geschütztes Testmodul', credits: 6,
      category: 'required', status: 'passed', semester: 1, focusModuleId: null })
    localStorage.setItem('focus.study.organizer', JSON.stringify(organizer))
    localStorage.setItem('focus.demo.modules', JSON.stringify({ version: 1, modules: [] }))
    localStorage.setItem('focus.demo.learningBlocks', JSON.stringify(mergeTest.emptyActivityDocument()))
    localStorage.setItem('focus.demo.planningSettings', JSON.stringify({ version: 1, revision: 1, updatedAt: new Date().toISOString(), settings: mergeTest.emptyPlanningSettings() }))
  })
  const protectedSnapshot = () => page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('focus-flashcards-v1')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result, data = {}, tx = db.transaction(Array.from(db.objectStoreNames), 'readonly')
      for (const name of db.objectStoreNames) { const rows = tx.objectStore(name).getAll(); rows.onsuccess = () => { data[name] = rows.result } }
      tx.oncomplete = () => { db.close(); resolve({ data, local: Object.fromEntries(['focus.study.organizer', 'focus.demo.modules', 'focus.demo.learningBlocks', 'focus.demo.planningSettings'].map(key => [key, localStorage.getItem(key)])) }) }
      tx.onabort = () => { db.close(); reject(tx.error) }
    }
  }))
  const original = await protectedSnapshot()
  const signup = async username => {
    const result = await page.evaluate(async username => {
      const response = await fetch('/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, email: `${username}@example.test`, password: 'Merge-test-passphrase-42', confirmPassword: 'Merge-test-passphrase-42' }) })
      return { status: response.status, body: await response.json() }
    }, username)
    assert.equal(result.status, 201, JSON.stringify(result.body))
  }
  await signup('merge_ada')
  await page.goto(`${origin}/dashboard`)
  await page.locator('.header-student').filter({ hasText: 'merge_ada' }).waitFor()
  assert.equal(await page.locator('#feature-option-timetable').getAttribute('aria-disabled'), null)
  assert.equal(await page.locator('#feature-option-notes').getAttribute('aria-disabled'), null)
  assert.deepEqual(await protectedSnapshot(), original)
  // Actual account isolation: upload a new synthetic file into the temporary backend only.
  const upload = await context.request.post(`${api}/api/notes/documents`, { multipart: { files: {
    name: 'merge-smoke.txt', mimeType: 'text/plain', buffer: Buffer.from('Synthetic isolated note. No personal data.') } } })
  assert.equal(upload.status(), 201, await upload.text())
  const uploaded = await upload.json(), noteId = uploaded.documents[0].id
  await page.goto(`${origin}/notes`)
  await page.getByText('merge-smoke.txt', { exact: true }).first().waitFor()
  for (const path of ['/brain-dump', '/check-in', '/reflection', '/performance', '/study', '/timetable', '/timetable/calendar', '/timetable/progress', '/flashcards']) {
    await page.goto(`${origin}${path}`)
    await page.locator('main, .learning-shell').first().waitFor()
    assert(!(await page.locator('body').innerText()).includes('Page not found'), path)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, path)
  }
  assert.deepEqual(await protectedSnapshot(), original, 'Opening all features cannot rewrite existing learning data')
  await page.getByRole('button', { name: 'Log out', exact: true }).click()
  await page.getByRole('link', { name: 'Log in', exact: true }).waitFor()
  assert.deepEqual(await protectedSnapshot(), original, 'Logout cannot delete local learning data')
  await signup('merge_grace')
  await page.goto(`${origin}/notes`)
  await page.locator('.header-student').filter({ hasText: 'merge_grace' }).waitFor()
  const forbidden = await context.request.get(`${api}/api/notes/documents/${noteId}`)
  assert.equal(forbidden.status(), 404)
  assert.deepEqual(await protectedSnapshot(), original, 'Account switch cannot relabel/reset local learning data')
  await page.getByRole('button', { name: 'Log out', exact: true }).click()
  await page.getByRole('link', { name: 'Log in', exact: true }).waitFor()
  await page.goto(`${origin}/login?next=%2Ftimetable`)
  await page.locator('input[name=email]').fill('merge_ada@example.test')
  await page.locator('input[name=password]').fill('Merge-test-passphrase-42')
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await page.waitForURL('**/timetable')
  await page.locator('.header-student').filter({ hasText: 'merge_ada' }).waitFor()
  assert.deepEqual(await protectedSnapshot(), original)
  // Provider stays mounted through navigation/reload; only its own timer history is written.
  await page.goto(`${origin}/timer`)
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByRole('button', { name: 'Stop', exact: true }).waitFor({ state: 'visible' })
  await page.reload()
  await page.getByRole('button', { name: 'Stop', exact: true }).waitFor({ state: 'visible' })
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  assert.deepEqual(await protectedSnapshot(), original, 'Pomodoro must not book Timetable allocations')
  assert.deepEqual(errors, [])
  await page.screenshot({ path: join(directory, 'merged-timer-mobile.png'), fullPage: true })
  console.log(JSON.stringify({ passed: true, checks: ['all old/new routes', 'signup/login/logout/account switch', 'Notes upload and account isolation',
    'unchanged flashcards stores and local planning/organizer data', 'timer reload', 'no automatic planner minutes', 'safe default Notes startup'], isolatedArtifacts: directory }))
  await context.close()
} catch (error) {
  if (page) {
    await page.screenshot({ path: join(directory, 'failure.png'), fullPage: true }).catch(() => undefined)
    console.error('Browser failure artifacts:', directory, 'Page:', page.url())
  }
  throw error
} finally {
  await browser?.close()
  backend.kill()
}
