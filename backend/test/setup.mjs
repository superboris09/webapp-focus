import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Each test worker uses a fresh file; never modify the application's session history.
process.env.FOCUS_SESSION_FILE = join(mkdtempSync(join(tmpdir(), 'focus-http-test-')), 'sessions.json')
