// Real browser smoke test. Requires an installed Chromium browser; installs nothing.
// Usage: node scripts/check-study-browser.mjs http://127.0.0.1:5181 [actual-plan.png]
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, basename, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:5181').origin
const suppliedImage = process.argv[3] ? resolve(process.argv[3]) : null
if (suppliedImage && !existsSync(suppliedImage)) throw new Error('Supplied test image does not exist')
const binary = process.env.STUDY_TEST_BROWSER ?? [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find(existsSync)
if (!binary) throw new Error('No installed browser found. Set STUDY_TEST_BROWSER; no browser was installed.')
const directory = mkdtempSync(join(tmpdir(), 'focus-study1.1-browser-'))
const port = 19381
const browser = spawn(binary, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', `--user-data-dir=${directory}`, `--remote-debugging-port=${port}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
let ws
let nextId = 0
const pending = new Map()
const requests = []
const exceptions = []
// Independent realistic fixture: six columns, wrapped names and separate CP rows.
const catalogFixture = [
  [['Einführung in den Maschinenbau', 2], ['Grundlagen der Digitalisierung', 4], ['Mathematik für den Maschinenbau I', 8], ['Technische Mechanik I (Statik)', 6], ['Technologie der Fertigungsverfahren', 6], ['Werkstoffkunde I', 4]],
  [['Chemie für den Maschinenbau', 4], ['Einführung in die Elektrotechnik', 6], ['Mathematik für den Maschinenbau II', 8], ['Technische Mechanik II (Elastostatik)', 6], ['Rechnergestütztes Konstruieren', 4], ['Werkstoffkunde II', 4]],
  [['Maschinenelemente und Mechatronik I', 8], ['Physik für den Maschinenbau', 4], ['Mathematik für den Maschinenbau III', 4], ['Technische Mechanik III (Dynamik)', 6], ['Technische Thermodynamik I', 6], ['Werkstoffkunde III', 2]],
  [['Maschinenelemente und Mechatronik II', 8], ['Messtechnik, Sensorik und Statistik', 6], ['Mathematische Grundlagen des Maschinellen Lernens', 4], ['Technische Strömungslehre', 6], ['Technische Thermodynamik II', 4]],
  [['Product Design Project', 4], ['Praktikum Digitalisierung', 2], ['Systemtheorie und Regelungstechnik', 6], ['Wärme- und Stoffübertragung', 4]],
  [['Ingenieurwissenschaft und Gesellschaft – Vorlesung', 2], ['Ingenieurwissenschaft und Gesellschaft – Seminar', 2], ['Einführung in wissenschaftliches Arbeiten und Schreiben', 2], ['Numerische Simulationsmethoden', 4], ['Bachelor-Thesis', 12]],
]
async function waitFor(action, label, timeout = 30_000) {
  const until = Date.now() + timeout
  while (Date.now() < until) {
    try { const value = await action(); if (value) return value } catch { /* endpoint/page may still be loading */ }
    await delay(100)
  }
  throw new Error(`Timed out: ${label}`)
}
function send(method, params = {}) {
  const id = ++nextId
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)) }, 120_000)
    pending.set(id, { resolve, reject, timeout })
    ws.send(JSON.stringify({ id, method, params }))
  })
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
  return result.result.value
}
const click = text => evaluate(`(() => { const button = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(text)}); if (!button || button.matches(':disabled')) throw Error('Button unavailable: ' + ${JSON.stringify(text)}); button.click(); return true })()`)
const stored = () => evaluate(`JSON.parse(localStorage.getItem('focus.study.organizer'))`)
async function chooseGeneralOcr() {
  await waitFor(() => evaluate(`document.querySelector('.study-import [role="status"]')?.textContent.includes('abgeschlossen')`), 'identification finished', 100_000)
  assert.equal(await evaluate(`document.querySelectorAll('.study-import-rows > li').length`), 0, 'Unknown image must not automatically create fragment records')
  assert(await evaluate(`document.querySelector('.study-catalog-fallback').textContent.includes('Keine eindeutige')`))
  await click('Allgemeine OCR verwenden')
}
async function upload(path) {
  const { root } = await send('DOM.getDocument')
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '.study-import input[type=file]' })
  await send('DOM.setFileInputFiles', { nodeId, files: [path] })
}
async function setField(selector, value) {
  await evaluate(`(() => { const field = document.querySelector(${JSON.stringify(selector)}); if (!field) throw Error('Missing field'); const proto = field.tagName === 'SELECT' ? HTMLSelectElement.prototype : field.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(field, ${JSON.stringify(value)}); field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); })()`)
}
try {
  await waitFor(async () => (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) })).ok, 'browser startup')
  console.log('Browser: Chromium debugging endpoint ready')
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT', signal: AbortSignal.timeout(3000) })).json()
  ws = new WebSocket(tab.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }) })
  ws.addEventListener('message', event => {
    const item = JSON.parse(event.data)
    if (item.id && pending.has(item.id)) {
      const promise = pending.get(item.id); pending.delete(item.id); clearTimeout(promise.timeout)
      if (item.error) promise.reject(new Error(JSON.stringify(item.error))); else promise.resolve(item.result)
    }
    if (item.method === 'Page.javascriptDialogOpening') void send('Page.handleJavaScriptDialog', { accept: true })
    if (item.method === 'Network.requestWillBeSent') requests.push({ url: item.params.request.url, method: item.params.request.method })
    if (item.method === 'Runtime.exceptionThrown') exceptions.push(item.params.exceptionDetails.text)
  })
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable')
  await send('Page.navigate', { url: `${origin}/study` })
  console.log('Browser: opening study page')
  await waitFor(() => evaluate(`!!document.querySelector('.study-metrics')`), 'organizer loaded')
  const original = await evaluate(`(() => { localStorage.setItem('focus.demo.modules', JSON.stringify({ version: 1, modules: [] })); return { modules: localStorage.getItem('focus.demo.modules'), activities: localStorage.getItem('focus.demo.learningBlocks') } })()`)
  const fixture = await evaluate(`(() => {
    const canvas = document.createElement('canvas'); canvas.width = 1600; canvas.height = 650;
    const c = canvas.getContext('2d'); c.fillStyle = 'white'; c.fillRect(0, 0, 1600, 650); c.fillStyle = 'black'; c.font = 'bold 42px Arial';
    c.fillText('1. Semester', 150, 70); c.fillText('2. Semester', 950, 70); c.font = '36px Arial';
    c.fillText('Mechanik 5 CP', 140, 210); c.fillText('Mathematik 6 CP', 940, 210);
    c.fillText('Physik 4 CP', 140, 370); c.fillText('Informatik 5 CP', 940, 370);
    return { png: canvas.toDataURL('image/png').split(',')[1], jpeg: canvas.toDataURL('image/jpeg', .95).split(',')[1], webp: canvas.toDataURL('image/webp', .95).split(',')[1] }; })()`)
  const imagePath = join(directory, 'study-plan.png')
  writeFileSync(imagePath, Buffer.from(fixture.png, 'base64'))
  await click('Studienplan als Bild importieren')
  await upload(imagePath)
  console.log('Browser: real local OCR running …')
  await chooseGeneralOcr()
  await waitFor(() => evaluate(`document.querySelectorAll('.study-import-rows > li').length >= 4`), 'real OCR preview', 100_000)
  const recognized = await evaluate(`Array.from(document.querySelectorAll('.study-import-rows > li')).map(li => ({ name: li.querySelector('input').value, values: [...li.querySelectorAll('input')].map(i => i.value) }))`)
  console.log('Browser OCR preview:', JSON.stringify(recognized))
  assert.equal(await stored(), null, 'Preview must not write organizer storage')
  // Explicitly confirm categories; OCR must leave missing categories unresolved.
  await evaluate(`document.querySelectorAll('.study-import-rows > li').forEach(li => { const select = [...li.querySelectorAll('select')].find(s => [...s.options].some(o => o.text.includes('Unbekannt'))); if (select) { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'required'); select.dispatchEvent(new Event('change', { bubbles: true })); } })`)
  await delay(150)
  await click('Geprüften Import bestätigen und speichern')
  await waitFor(async () => (await stored())?.modules.length >= 4, 'confirmed import persisted')
  const saved = await stored()
  assert(saved.modules.every(m => m.status === 'open'))
  assert(saved.modules.some(m => m.name.includes('Mechanik') && m.credits === 5 && m.semester === 1))
  assert(saved.modules.some(m => m.name.includes('Mathematik') && m.semester === 2))
  assert.equal(await evaluate(`document.querySelectorAll('#study-graph .study-module-tile').length`), saved.modules.length)
  console.log('Browser: confirmed import and column positions passed')
  await evaluate(`document.querySelector('.study-module-tile').click()`)
  await waitFor(() => evaluate(`!!document.querySelector('[aria-label="Modul bearbeiten"] form')`), 'tile editor')
  const statusSelector = '[aria-label="Modul bearbeiten"] .study-grid select'
  await evaluate(`(() => { const field = [...document.querySelectorAll(${JSON.stringify(statusSelector)})].find(s => [...s.options].some(o => o.value === 'passed')); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(field, 'passed'); field.dispatchEvent(new Event('change', { bubbles: true })); })()`)
  await click('Modul speichern')
  await waitFor(() => evaluate(`!!document.querySelector('.study-tile-passed')`), 'passed tile updates')
  assert.match(await evaluate(`document.querySelector('.study-metrics').innerText`), /5 CP/)
  const afterStatus = await stored()
  await send('Page.reload')
  await waitFor(() => evaluate(`!!document.querySelector('.study-tile-passed')`), 'reload preserves passed status')
  assert.deepEqual(await stored(), afterStatus)
  await click('Studienplan als Bild importieren'); await upload(imagePath)
  await chooseGeneralOcr()
  await waitFor(() => evaluate(`document.querySelectorAll('.study-import-rows > li').length >= 4`), 'reimport preview', 100_000)
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('.study-import-rows > li > label select')).every(s => s.value === 'skip')`), true)
  await click('Import abbrechen')
  assert.deepEqual(await stored(), afterStatus)
  console.log('Browser: status/CP update, reload, duplicate reimport and cancel passed')
  for (const format of ['jpeg', 'webp']) {
    const path = join(directory, `study-plan.${format}`)
    writeFileSync(path, Buffer.from(fixture[format], 'base64'))
    await click('Studienplan als Bild importieren'); await upload(path)
    await chooseGeneralOcr()
    await waitFor(() => evaluate(`document.querySelectorAll('.study-import-rows > li').length >= 4`), `${format} OCR`, 100_000)
    assert.equal(await evaluate(`Array.from(document.querySelectorAll('.study-import-rows > li > label select')).every(s => s.value === 'skip')`), true)
    await click('Import abbrechen')
    assert.deepEqual(await stored(), afterStatus)
  }
  await click('Studienplan als Bild importieren'); await upload(imagePath)
  await waitFor(() => evaluate(`Array.from(document.querySelectorAll('.study-import button')).some(b => b.textContent === 'Erkennung abbrechen')`), 'cancel control')
  await click('Erkennung abbrechen')
  await waitFor(() => evaluate(`document.querySelector('.study-import [role="status"]')?.textContent.includes('abgebrochen')`), 'OCR cancellation')
  await delay(800)
  assert.equal(await evaluate(`document.querySelectorAll('.study-import-rows > li').length`), 0)
  await click('Import abbrechen')
  assert.deepEqual(await stored(), afterStatus)
  console.log('Browser: PNG/JPEG/WebP OCR and cancellation during recognition passed')
  // Manual correction remains available even when a decoder rejects the image.
  const brokenPath = join(directory, 'broken.png'); writeFileSync(brokenPath, 'not an image')
  await click('Studienplan als Bild importieren'); await upload(brokenPath)
  await waitFor(() => evaluate(`document.querySelector('.study-import [role="alert"]')?.textContent.includes('fehlgeschlagen')`), 'honest OCR error')
  await click('Allgemeine OCR verwenden')
  await click('Eintrag manuell ergänzen')
  await setField('.study-import-rows input', 'Manuelle Korrektur')
  assert.equal(await evaluate(`document.querySelector('.study-import-rows input').value`), 'Manuelle Korrektur')
  await click('Import abbrechen')
  assert.deepEqual(await stored(), afterStatus)
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.study-plan-graph')).gridAutoFlow`), 'row')
  assert(await evaluate(`document.documentElement.scrollWidth <= window.innerWidth`), 'No horizontal page overflow on mobile')
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.study-plan-graph')).gridAutoFlow`), 'column')
  const intact = await evaluate(`({ modules: localStorage.getItem('focus.demo.modules'), activities: localStorage.getItem('focus.demo.learningBlocks') })`)
  assert.deepEqual(intact, original)
  assert.equal(requests.filter(r => /^https?:/.test(r.url) && !r.url.startsWith(origin + '/')).length, 0, 'No external requests')
  assert.equal(requests.filter(r => r.method === 'POST').length, 0, 'No image upload/API writes')
  assert.deepEqual(exceptions, [])
  console.log('Browser: OCR error/manual fallback, mobile/desktop layout, original data and same-origin-only requests passed')
  const multiline = await evaluate(`(() => {
    const canvas = document.createElement('canvas'); canvas.width = 1600; canvas.height = 600;
    const c = canvas.getContext('2d'); c.fillStyle = 'white'; c.fillRect(0, 0, 1600, 600); c.fillStyle = 'black'; c.font = 'bold 38px Arial';
    c.fillText('3. Semester', 100, 60); c.fillText('6. Semester', 900, 60); c.font = '34px Arial';
    ['Maschinenelemente', 'und Mechatronik I', '8 CP'].forEach((t, i) => c.fillText(t, 80, 180 + i * 42));
    ['Ingenieur-', 'wissenschaft', 'und Gesellschaft', 'Vorlesung', '2 CP'].forEach((t, i) => c.fillText(t, 880, 180 + i * 42));
    return canvas.toDataURL('image/png').split(',')[1]; })()`)
  const multilinePath = join(directory, 'multiline.png'); writeFileSync(multilinePath, Buffer.from(multiline, 'base64'))
  await click('Studienplan als Bild importieren'); await upload(multilinePath)
  await chooseGeneralOcr()
  await waitFor(() => evaluate(`document.querySelector('.study-import [role="status"]')?.textContent.includes('abgeschlossen')`), 'multiline OCR', 100_000)
  const blocks = await evaluate(`Array.from(document.querySelectorAll('.study-import-summary strong')).map(s => s.textContent)`)
  assert.equal(blocks.length, 2)
  assert.match(blocks[0], /^Maschinenelemente und Mechatronik(?: I)?$/)
  assert.equal(blocks[1], 'Ingenieurwissenschaft und Gesellschaft Vorlesung')
  console.log('Browser multiline OCR:', JSON.stringify(blocks), '(raw OCR spelling is never silently invented)')
  await click('TU Darmstadt · Maschinenbau · PO 2021 prüfen')
  assert.equal(await evaluate(`document.querySelectorAll('.study-import-rows > li').length`), 32)
  assert(await evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Geprüften Import bestätigen und speichern').matches(':disabled')`))
  assert.deepEqual(await stored(), afterStatus)
  await click('Import abbrechen'); assert.deepEqual(await stored(), afterStatus)
  console.log('Browser: wrapped names and hyphenated words produce two complete blocks, no word-fragment modules')
  const fixtureData = await evaluate(`(() => {
    const data = ${JSON.stringify(catalogFixture)};
    const canvas = document.createElement('canvas'); canvas.width = 2400; canvas.height = 1900;
    const c = canvas.getContext('2d'); c.fillStyle = 'white'; c.fillRect(0, 0, 2400, 1900);
    c.fillStyle = 'black'; c.font = 'bold 36px Arial'; c.fillText('TU Darmstadt – Bachelor Maschinenbau Sustainable Engineering – PO 2021', 40, 50);
    data.forEach((modules, semester) => {
      const x = semester * 400 + 20; c.fillStyle = 'black'; c.font = 'bold 32px Arial'; c.fillText((semester + 1) + '. Semester', x + 30, 110);
      modules.forEach(([name, cp], i) => {
        const top = 145 + i * 245; c.fillStyle = i % 2 ? '#eef4f9' : '#f6efe3'; c.fillRect(x, top, 360, 225); c.strokeStyle = '#555'; c.strokeRect(x, top, 360, 225);
        c.fillStyle = 'black'; c.font = '28px Arial'; let text = '', y = top + 40;
        for (const word of name.split(' ')) { if (c.measureText(text + word).width > 315 && text) { c.fillText(text.trim(), x + 15, y); y += 35; text = ''; } text += word + ' '; }
        c.fillText(text.trim(), x + 15, y); c.fillText(cp + ' CP', x + 15, top + 205);
      });
    });
    c.font = '28px Arial'; c.fillText('Wahlpflichtbereich 16–19 CP', 1630, 1780); c.fillText('Studium Generale 3–6 CP', 1630, 1830);
    return canvas.toDataURL('image/png').split(',')[1]; })()`)
  const catalogPath = suppliedImage ?? join(directory, 'tu-darmstadt-realistic.png')
  if (suppliedImage) console.log('Browser catalog test uses supplied non-synthetic image:', basename(suppliedImage), 'SHA256:', createHash('sha256').update(readFileSync(suppliedImage)).digest('hex'))
  else writeFileSync(catalogPath, Buffer.from(fixtureData, 'base64'))
  const beforeCatalog = await stored()
  await evaluate(`(() => {
    const d = JSON.parse(localStorage.getItem('focus.study.organizer'));
    d.modules.push({ id: crypto.randomUUID(), name: 'Maschinenelemente und Mechatronik I', credits: 8, status: 'passed', semester: null, category: 'required', focusModuleId: null });
    localStorage.setItem('focus.study.organizer', JSON.stringify(d));
    localStorage.setItem('focus.demo.modules', JSON.stringify({ version: 1, modules: [{ id: crypto.randomUUID(), name: 'Mathematik für den Maschinenbau I', creditPoints: 8, examDate: null, examAttempt: 1, difficulty: 'medium', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }] }));
  })()`)
  await send('Page.reload'); await waitFor(() => evaluate(`!!document.querySelector('.study-metrics')`), 'seeded organizer')
  const seeded = await stored()
  const focusBefore = await evaluate(`localStorage.getItem('focus.demo.modules')`)
  await click('Studienplan als Bild importieren'); await upload(catalogPath)
  console.log(suppliedImage ? 'Browser: supplied study-plan image OCR running …' : 'Browser: realistic six-column catalog OCR running …')
  await waitFor(() => evaluate(`document.querySelector('.study-import [role="status"]')?.textContent.includes('abgeschlossen')`), 'study-plan OCR finished', 100_000)
  if (suppliedImage) {
    const rawText = await evaluate(`document.querySelector('.study-import textarea').value`)
    console.log('Supplied image OCR text:', JSON.stringify(rawText))
    assert(await evaluate(`!!document.querySelector('[aria-label="Katalogvorschlag"]')`), 'Supplied original image must identify the catalog automatically')
    console.log('Catalog identification evidence:', await evaluate(`document.querySelector('.study-catalog-suggestion > p').textContent`))
  }
  await waitFor(() => evaluate(`!!document.querySelector('[aria-label="Katalogvorschlag"]')`), 'catalog suggestion', 100_000)
  assert.deepEqual(await stored(), seeded)
  assert.equal(await evaluate(`document.querySelectorAll('.study-import-rows > li').length`), 32, 'Immediately show 32 canonical records instead of OCR fragments')
  assert(await evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Geprüften Import bestätigen und speichern').matches(':disabled')`))
  const canonical = await evaluate(`Array.from(document.querySelectorAll('.study-import-rows > li')).map(li => { const inputs = li.querySelectorAll('.study-grid input'); return [inputs[0].value, Number(inputs[1].value), Number(inputs[2].value)] })`)
  assert.deepEqual(canonical, catalogFixture.flatMap((modules, i) => modules.map(([name, cp]) => [name, cp, i + 1])))
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Bestätigten Katalog verwenden').disabled`), true)
  const confirmCatalog = async () => {
    await evaluate(`document.querySelectorAll('.study-catalog-suggestion input[type=checkbox]').forEach(input => input.click())`)
    await click('Bestätigten Katalog verwenden')
  }
  await confirmCatalog()
  assert.equal(await evaluate(`document.querySelectorAll('.study-import-rows > li').length`), 32)
  await click('Eindeutige vorhandene Organizer-Module zuordnen und fehlende Ursprungssemester ergänzen')
  await click('Geprüften Import bestätigen und speichern')
  await waitFor(async () => (await stored())?.requirementGroups?.length === 2, 'catalog persisted')
  const imported = await stored()
  const catalogModules = imported.modules.filter(m => m.catalogModuleId)
  assert.equal(catalogModules.length, 32); assert.equal(catalogModules.reduce((sum, m) => sum + m.credits, 0), 158)
  assert(catalogModules.every(m => m.semester === null), 'Catalog recommendations must not populate the actual personal semester plan')
  assert.equal(imported.modules.length, beforeCatalog.modules.length + 32)
  assert.deepEqual(imported.modules.slice(0, beforeCatalog.modules.length), beforeCatalog.modules)
  assert.equal(catalogModules.find(m => m.name === 'Maschinenelemente und Mechatronik I').originalSemester, 3)
  assert(catalogModules.find(m => m.name === 'Mathematik für den Maschinenbau I').focusModuleId)
  assert.equal(await evaluate(`localStorage.getItem('focus.demo.modules')`), focusBefore)
  await click('Studienplan als Bild importieren'); await upload(catalogPath)
  await waitFor(() => evaluate(`!!document.querySelector('[aria-label="Katalogvorschlag"]')`), 'catalog reimport', 100_000)
  await confirmCatalog()
  assert.equal(await evaluate(`Array.from(document.querySelectorAll('.study-import-rows > li > label select')).every(s => s.value === 'skip')`), true)
  await click('Geprüften Import bestätigen und speichern')
  await waitFor(() => evaluate(`!document.querySelector('.study-import')`), 'catalog reimport accepted')
  assert.deepEqual((await stored()).modules, imported.modules)
  assert.deepEqual((await stored()).requirementGroups, imported.requirementGroups)
  await evaluate(`Array.from(document.querySelectorAll('.study-module-tile')).find(b => b.textContent.includes('Einführung in den Maschinenbau')).click()`)
  await waitFor(() => evaluate(`!!document.querySelector('[aria-label="Modul bearbeiten"]')`), 'catalog tile editor')
  await evaluate(`(() => { const select = [...document.querySelectorAll('[aria-label="Modul bearbeiten"] select')].find(s => [...s.options].some(o => o.value === 'passed')); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, 'passed'); select.dispatchEvent(new Event('change', { bubbles: true })); })()`)
  await click('Modul speichern')
  await waitFor(() => evaluate(`!!Array.from(document.querySelectorAll('.study-plan-column[aria-label="Fachsemester 1"] .study-tile-passed')).find(b => b.textContent.includes('Einführung in den Maschinenbau'))`), 'passed stays in original semester')
  const completed = (await stored()).modules.find(m => m.name === 'Einführung in den Maschinenbau')
  assert.equal(completed.originalSemester, 1); assert.equal(completed.semester, null)
  const final = await stored(); await send('Page.reload')
  await waitFor(() => evaluate(`!!document.querySelector('.study-requirements')`), 'catalog after reload')
  assert.deepEqual(await stored(), final)
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  assert(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), 'Compact import/graph must fit mobile')
  assert.equal(requests.filter(r => /^https?:/.test(r.url) && !r.url.startsWith(origin + '/')).length, 0)
  console.log('Browser: catalog proposal/PO gate, 32 modules/158 CP + 2 groups, explicit matches, Focus links, idempotent reimport and original-semester persistence passed')
  console.log('All browser smoke checks passed (isolated temporary browser profile).')
} finally {
  if (ws?.readyState === WebSocket.OPEN) {
    try { await send('Browser.close') } catch { /* Browser.close can close the socket before acknowledgement. */ }
    ws.close()
  }
  browser.kill()
  for (const promise of pending.values()) { clearTimeout(promise.timeout); promise.reject(new Error('Browser closed')) }
  // Only this script's verified temporary profile may be removed; never a user browser profile.
  if (dirname(directory) === tmpdir() && basename(directory).startsWith('focus-study1.1-browser-')) {
    await delay(500)
    try { rmSync(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }) } catch { console.log('Temporary browser profile remains:', directory) }
  }
}
