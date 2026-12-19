// UI-only browser checks, with a temporary profile. No user browser storage is opened.
// Start Vite/preview, then: node scripts/check-study-ui-browser.mjs http://127.0.0.1:5182
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:5182').origin
const binary = process.env.STUDY_TEST_BROWSER ?? ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync)
if (!binary) throw new Error('No installed Chromium browser. No browser was installed.')
const directory = mkdtempSync(join(tmpdir(), 'focus-study-ui-'))
const artifacts = fileURLToPath(new URL('../node_modules/.cache/study-ui/', import.meta.url))
mkdirSync(artifacts, { recursive: true })
const port = 19382
const browser = spawn(binary, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', `--user-data-dir=${directory}`, `--remote-debugging-port=${port}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let ws, counter = 0
const pending = new Map(), exceptions = []
async function waitFor(action, label) {
  const until = Date.now() + 30_000
  while (Date.now() < until) {
    try { const result = await action(); if (result) return result } catch { /* loading */ }
    await delay(100)
  }
  throw new Error(`Timed out: ${label}`)
}
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++counter
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)) }, 15_000)
    pending.set(id, { resolve, reject, timeout }); ws.send(JSON.stringify({ id, method, params }))
  })
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
  return result.result.value
}
const stored = () => evaluate(`JSON.parse(localStorage.getItem('focus.study.organizer'))`)
const click = text => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(text)} && b.getClientRects().length); if (!b || b.matches(':disabled')) throw Error('Button unavailable: ' + ${JSON.stringify(text)}); b.click(); })()`)
async function changeEditor(label, value) {
  await evaluate(`(() => { const label = [...document.querySelectorAll('[aria-label="Modul bearbeiten"] label')].find(l => l.querySelector('span')?.textContent === ${JSON.stringify(label)}); const field = label?.querySelector('select'); if (!field) throw Error('Missing editor field'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(field, ${JSON.stringify(value)}); field.dispatchEvent(new Event('change', { bubbles: true })); })()`)
}
async function screenshot(name) {
  await evaluate(`document.getElementById('study-workspace').scrollIntoView()`)
  await delay(150)
  const result = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(artifacts, name), Buffer.from(result.data, 'base64'))
}
async function checkFit() {
  assert(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), 'Page must not overflow horizontally')
  const clipped = await evaluate(`Array.from(document.querySelectorAll('.study-module-tile, .study-view-switch button, [aria-label="Modul bearbeiten"] input, [aria-label="Modul bearbeiten"] select')).filter(e => e.getClientRects().length && (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 2)).map(e => e.textContent.trim().slice(0, 100))`)
  assert.deepEqual(clipped, [], 'Visible tiles and controls must not clip their content')
}
try {
  await waitFor(async () => (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) })).ok, 'browser')
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT', signal: AbortSignal.timeout(3000) })).json()
  ws = new WebSocket(tab.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }) })
  ws.addEventListener('message', event => {
    const item = JSON.parse(event.data)
    if (pending.has(item.id)) { const p = pending.get(item.id); pending.delete(item.id); clearTimeout(p.timeout); if (item.error) p.reject(new Error(JSON.stringify(item.error))); else p.resolve(item.result) }
    if (item.method === 'Runtime.exceptionThrown') exceptions.push(item.params.exceptionDetails.text)
    if (item.method === 'Page.javascriptDialogOpening') void send('Page.handleJavaScriptDialog', { accept: true })
  })
  await send('Page.enable'); await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1050, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: `${origin}/study` })
  await waitFor(() => evaluate(`!!document.querySelector('.study-metrics')`), 'study loaded')
  await click('Studienplan als Bild importieren')
  await click('TU Darmstadt · Maschinenbau · PO 2021 prüfen')
  await evaluate(`document.querySelectorAll('.study-catalog-suggestion input[type=checkbox]').forEach(e => e.click())`)
  await click('Bestätigten Katalog verwenden'); await click('Geprüften Import bestätigen und speichern')
  await waitFor(async () => (await stored())?.modules.length === 32, 'catalog fixture')
  await evaluate(`(() => { const d = JSON.parse(localStorage.getItem('focus.study.organizer')); d.profile.currentSemester = 7; d.profile.graduationSemester = 9; d.profile.totalCredits = 180; d.modules = d.modules.map((m, i) => ({ ...m, status: i < 4 ? 'passed' : i === 4 ? 'enrolled' : i === 5 ? 'exam' : i === 6 ? 'failed' : 'open', semester: i < 4 ? null : i === 4 ? 7 : i === 5 ? 8 : i === 6 ? 9 : null })); localStorage.setItem('focus.study.organizer', JSON.stringify(d)); })()`)
  await send('Page.reload'); await waitFor(() => evaluate(`!!document.querySelector('#study-graph .study-module-tile')`), 'seeded overview')
  const before = await stored()
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#study-graph .study-plan-column')).map(e => e.getAttribute('aria-label'))`), [1, 2, 3, 4, 5, 6].map(n => `Fachsemester ${n}`))
  assert(await evaluate(`!document.getElementById('study-overview-panel').hidden && document.getElementById('study-semesters').hidden`))
  assert(await evaluate(`document.querySelector('#study-graph .study-semester-progress').textContent.includes('20 von 30 CP bestanden')`))
  assert.equal(await evaluate(`document.querySelectorAll('#study-graph .study-module-tile').length`), 32)
  assert(await evaluate(`!document.querySelector('#study-graph').textContent.includes('Außerhalb') && !document.querySelector('#study-graph').textContent.includes('Tatsächlich geplant')`))
  const columnY = await evaluate(`Array.from(document.querySelectorAll('#study-graph .study-plan-column')).map(e => Math.round(e.getBoundingClientRect().top))`)
  assert.equal(new Set(columnY).size, 1, 'Desktop must show six columns side by side')
  assert(await evaluate(`document.querySelector('.study-plan-graph').scrollWidth <= document.querySelector('.study-plan-graph').clientWidth + 2`))
  const statusColors = await evaluate(`Object.fromEntries(['open', 'enrolled', 'exam', 'passed', 'failed'].map(status => { const e = document.querySelector('#study-graph .study-tile-' + status); const c = getComputedStyle(e); return [status, [c.backgroundColor, c.borderLeftColor, c.borderLeftWidth, c.borderTopStyle]] }))`)
  assert.notEqual(statusColors.passed[0], statusColors.failed[0])
  assert.equal(statusColors.exam[3], 'dashed'); assert.equal(statusColors.enrolled[2], '5px')
  await checkFit(); await screenshot('overview-desktop.png')
  await click('Meine Semesterplanung')
  assert(await evaluate(`document.getElementById('study-overview-panel').hidden && !document.getElementById('study-semesters').hidden`))
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('#study-semesters .study-semesters > section')).map(e => e.getAttribute('aria-label'))`), [7, 8, 9].map(n => `Fachsemester ${n}`))
  assert(await evaluate(`!document.querySelector('#study-semesters').textContent.includes('Einführung in den Maschinenbau')`))
  assert.deepEqual(await stored(), before, 'Switching views must not write or migrate user data')
  await evaluate(`Array.from(document.querySelectorAll('#study-semesters .study-module-tile')).find(b => b.textContent.includes('Einführung in die Elektrotechnik')).click()`)
  await waitFor(() => evaluate(`!!document.querySelector('[aria-label="Modul bearbeiten"]')`), 'planning editor')
  assert(await evaluate(`document.querySelector('[aria-label="Modul bearbeiten"]').textContent.includes('Tatsächlich geplant: noch offen')`))
  await changeEditor('Geplantes Fachsemester', '9'); await click('Modul speichern')
  await waitFor(async () => (await stored()).modules.find(m => m.name === 'Einführung in die Elektrotechnik').semester === 9, 'explicit semester save')
  const planned = await stored()
  assert.equal(planned.modules.find(m => m.name === 'Einführung in die Elektrotechnik').originalSemester, 2)
  assert.equal(await evaluate(`document.querySelector('#study-semesters [aria-label="Fachsemester 9"] > strong').textContent`), '10 CP')
  assert.deepEqual(planned.profile, before.profile)
  assert.deepEqual(planned.modules.filter(m => m.name !== 'Einführung in die Elektrotechnik'), before.modules.filter(m => m.name !== 'Einführung in die Elektrotechnik'))
  await screenshot('planning-desktop.png')
  await click('Studienübersicht')
  for (const status of ['open', 'exam', 'failed', 'passed', 'enrolled']) {
    await evaluate(`Array.from(document.querySelectorAll('#study-graph .study-module-tile')).find(b => b.textContent.includes('Technologie der Fertigungsverfahren')).click()`)
    await waitFor(() => evaluate(`!!document.querySelector('[aria-label="Modul bearbeiten"]')`), 'status editor')
    await changeEditor('Status', status); await click('Modul speichern')
    await waitFor(async () => (await stored()).modules.find(m => m.name === 'Technologie der Fertigungsverfahren').status === status, 'status saved')
    const tile = await evaluate(`(() => { const e = Array.from(document.querySelectorAll('#study-graph .study-module-tile')).find(b => b.textContent.includes('Technologie der Fertigungsverfahren')); const c = getComputedStyle(e); return { classes: e.className, column: e.closest('.study-plan-column').getAttribute('aria-label'), colors: [c.backgroundColor, c.borderLeftColor, c.borderLeftWidth, c.borderTopStyle], text: document.querySelector('#study-graph .study-semester-progress').textContent }; })()`)
    assert(tile.classes.includes(`study-tile-${status}`)); assert.equal(tile.column, 'Fachsemester 1')
    assert.deepEqual(tile.colors, statusColors[status]); assert(tile.text.includes(`${status === 'passed' ? 26 : 20} von 30 CP bestanden`))
  }
  const final = await stored()
  await send('Page.reload'); await waitFor(() => evaluate(`!!document.querySelector('#study-graph .study-module-tile')`), 'reload')
  assert.deepEqual(await stored(), final)
  for (const width of [390, 320]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true })
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.study-plan-graph')).gridAutoFlow`), 'row')
    await checkFit(); await screenshot(`overview-mobile-${width}.png`)
    await click('Meine Semesterplanung'); await checkFit(); await screenshot(`planning-mobile-${width}.png`)
    await evaluate(`document.querySelector('#study-semesters .study-module-tile').click()`)
    await waitFor(() => evaluate(`!!document.querySelector('[aria-label="Modul bearbeiten"]')`), 'mobile editor')
    await checkFit(); await click('Abbrechen')
    await click('Studienübersicht')
    assert.deepEqual(await stored(), final)
  }
  assert.deepEqual(exceptions, [])
  console.log('Passed: historical semesters 1–6, personal semesters 7–9, compact tiles, 20/30 and 26/30 CP, unchanged status colors/symbol classes, explicit assignment, live updates, reload, no writes on view switches, desktop 1440 and mobile 390/320.')
  console.log('Screenshots:', artifacts)
} finally {
  if (ws?.readyState === WebSocket.OPEN) { try { await send('Browser.close') } catch { /* closing */ } ws.close() }
  browser.kill()
  for (const p of pending.values()) clearTimeout(p.timeout)
  if (dirname(directory) === tmpdir() && basename(directory).startsWith('focus-study-ui-')) {
    await delay(500)
    try { rmSync(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }) } catch { console.log('Temporary test profile remains:', directory) }
  }
}
