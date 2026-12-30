import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Each test worker uses a fresh file; never modify the application's session history.
process.env.FOCUS_SESSION_FILE = join(mkdtempSync(join(tmpdir(), 'focus-http-test-')), 'sessions.json')
process.env.NOTES_ROOT = join(mkdtempSync(join(tmpdir(), 'focus-notes-test-')), 'notes')
process.env.FLASHCARDS_ROOT = join(mkdtempSync(join(tmpdir(), 'focus-flashcards-test-')), 'flashcards')
process.env.NOTES_ORPHAN_SWEEP = '0'
