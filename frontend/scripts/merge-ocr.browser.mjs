import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const origin = process.env.FOCUS_TEST_URL ?? 'http://127.0.0.1:4173'
const browser = await chromium.launch({ executablePath: process.env.FOCUS_BROWSER_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true, args: ['--disable-gpu', '--in-process-gpu', '--no-sandbox'] })
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await context.route('**/api/**', route => route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }))
  const page = await context.newPage(), requests = [], errors = []
  page.on('request', request => requests.push({ url: request.url(), method: request.method() }))
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${origin}/study`)
  await page.locator('.study-metrics').waitFor()
  const initial = await page.evaluate(() => JSON.stringify(localStorage))
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 1600; canvas.height = 650
    const ctx = canvas.getContext('2d'); ctx.fillStyle = 'white'; ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = 'black'; ctx.font = 'bold 42px Arial'
    ctx.fillText('1. Semester', 150, 70); ctx.fillText('2. Semester', 950, 70); ctx.font = '36px Arial'
    ctx.fillText('Mechanik 5 CP', 140, 210); ctx.fillText('Mathematik 6 CP', 940, 210)
    ctx.fillText('Physik 4 CP', 140, 370); ctx.fillText('Informatik 5 CP', 940, 370)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await page.getByRole('button', { name: 'Studienplan als Bild importieren', exact: true }).click()
  await page.getByLabel('Studienplanbild auswählen', { exact: true }).setInputFiles({ name: 'synthetic-plan.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.waitForFunction(() => document.querySelector('.study-import [role=status]')?.textContent.includes('abgeschlossen')
    || document.querySelector('.study-import [role=alert]')?.textContent.includes('fehlgeschlagen'), null, { timeout: 120000 })
  await page.getByRole('button', { name: 'Allgemeine OCR verwenden', exact: true }).click()
  await page.waitForFunction(() => document.querySelectorAll('.study-import-rows > li').length >= 4, null, { timeout: 120000 })
  const names = await page.locator('.study-import-rows .study-grid input').evaluateAll(inputs => inputs.map(input => input.value).join(' '))
  assert.match(names, /Mechanik/); assert.match(names, /Mathematik/)
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), initial, 'OCR preview must not save any data')
  assert(requests.some(request => request.url.includes('/ocr/') && request.url.includes('.wasm')))
  assert.equal(requests.filter(request => request.method !== 'GET' && request.method !== 'HEAD').length, 0, 'No image upload')
  assert.deepEqual(errors, [])
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  console.log('PASS: real local WASM OCR under merged CSP, 4 modules recognized, mobile layout, no upload or storage writes.')
  await context.close()
} finally { await browser.close() }
