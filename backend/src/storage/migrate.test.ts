import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'

import { migrate } from './migrate.js'
import { migrationsDirectory } from './paths.js'
import { openSqliteDatabase, type SqliteDatabase } from './sqlite.js'

const FORBIDDEN = [
  /\bautoincrement\b/i,
  /\binsert\s+or\s+replace\b/i,
  /\binsert\s+or\s+ignore\b/i,
  /\browid\b/i,
  /\bpragma\b/i,
  /\bwithout\s+rowid\b/i,
  /\bstrict\b/i,
]

function withDatabase(run: (db: SqliteDatabase, directory: string) => void): void {
  const directory = mkdtempSync(join(tmpdir(), 'migrate-'))
  const db = openSqliteDatabase(join(directory, 'app.db'))
  try {
    run(db, directory)
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
}

describe('migrations', () => {
  it('uses standard SQL in the numbered files', () => {
    const files = readdirSync(migrationsDirectory).filter((name) => name.endsWith('.sql')).sort()
    assert.deepEqual(files, [
      '0001_identity.sql',
      '0002_focus_sessions.sql',
      '0003_notes.sql',
      '0004_focus_capabilities.sql',
      '0005_note_library.sql',
      '0006_note_study.sql',
      '0007_brain_dump.sql',
      '0008_check_ins.sql',
      '0009_weekly_reflections.sql',
      '0010_transition_warnings.sql',
      '0011_auth_rate_limits.sql',
      '0012_check_in_updated_at.sql',
      '0013_focus_stop_reason.sql',
      '0014_focus_page_track.sql',
      '0015_social_identities.sql',
      '0016_study_links.sql',
      '0017_account_email_verified.sql',
      '0018_guest_accounts.sql',
      '0019_password_reset_tokens.sql',
      '0020_study_modules.sql',
      '0021_planning_settings.sql',
      '0022_learning_activity.sql',
      '0023_study_organizer.sql',
      '0024_flashcard_workspaces.sql',
    ])
    const sql = files.map((name) => readFileSync(join(migrationsDirectory, name), 'utf8')).join('\n')
    for (const pattern of FORBIDDEN) {
      assert.equal(pattern.test(sql), false, pattern.source)
    }
  })

  it('applies every migration on a fresh database and does nothing on a re-run', () => {
    withDatabase((db) => {
      const first = migrate(db, migrationsDirectory)
      assert.deepEqual(first, [
        '0001_identity',
        '0002_focus_sessions',
        '0003_notes',
        '0004_focus_capabilities',
        '0005_note_library',
        '0006_note_study',
        '0007_brain_dump',
        '0008_check_ins',
        '0009_weekly_reflections',
        '0010_transition_warnings',
        '0011_auth_rate_limits',
        '0012_check_in_updated_at',
        '0013_focus_stop_reason',
        '0014_focus_page_track',
        '0015_social_identities',
        '0016_study_links',
        '0017_account_email_verified',
        '0018_guest_accounts',
        '0019_password_reset_tokens',
        '0020_study_modules',
        '0021_planning_settings',
        '0022_learning_activity',
        '0023_study_organizer',
        '0024_flashcard_workspaces',
      ])
      const applied = db.all('SELECT version, applied_at FROM schema_migrations ORDER BY version')
      assert.deepEqual(
        applied.map((row) => row.version),
        [
          '0001_identity',
          '0002_focus_sessions',
          '0003_notes',
          '0004_focus_capabilities',
          '0005_note_library',
          '0006_note_study',
          '0007_brain_dump',
          '0008_check_ins',
          '0009_weekly_reflections',
          '0010_transition_warnings',
          '0011_auth_rate_limits',
          '0012_check_in_updated_at',
          '0013_focus_stop_reason',
          '0014_focus_page_track',
          '0015_social_identities',
          '0016_study_links',
          '0017_account_email_verified',
          '0018_guest_accounts',
          '0019_password_reset_tokens',
          '0020_study_modules',
          '0021_planning_settings',
          '0022_learning_activity',
          '0023_study_organizer',
          '0024_flashcard_workspaces',
        ],
      )

      const second = migrate(db, migrationsDirectory)
      assert.deepEqual(second, [])
      assert.deepEqual(db.all('SELECT version, applied_at FROM schema_migrations ORDER BY version'), applied)

      const tables = db
        .all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .map((row) => row.name)
      assert.deepEqual(tables, [
        'accounts',
        'auth_rate_limits',
        'brain_dump_items',
        'check_ins',
        'flashcard_workspaces',
        'focus_cancellations',
        'focus_sessions',
        'learning_activity',
        'login_sessions',
        'note_progress',
        'note_share_links',
        'note_study_slices',
        'note_topics',
        'notes',
        'oauth_pending',
        'oauth_states',
        'password_reset_tokens',
        'planning_settings',
        'schema_migrations',
        'social_identities',
        'study_module_sets',
        'study_modules',
        'study_organizer',
        'transition_warning_settings',
        'weekly_reflections',
      ])

      assert.equal(db.get('PRAGMA foreign_keys')?.foreign_keys, 1)
      assert.equal(db.get('PRAGMA busy_timeout')?.timeout, 5000)
      assert.equal(db.get('PRAGMA journal_mode')?.journal_mode, 'wal')
    })
  })

  it('accepts a notes row for an account and rejects a missing account', () => {
    withDatabase((db) => {
      migrate(db, migrationsDirectory)
      db.run(
        `INSERT INTO accounts (
           id, username, username_key, email, email_key, password_hash, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ['student-1', 'Ada', 'ada', 'ada@example.com', 'ada@example.com', 'scrypt$s$k', '2026-06-15T12:00:00.000Z'],
      )
      db.run(
        `INSERT INTO notes (
           id, student_id, topic_id, original_name, stored_name, ext, mime, size_bytes,
           checksum_sha256, status, page_count, thumb_available, preview_pdf_available,
           preview_source, created_at, updated_at, deleted_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'doc-1',
          'student-1',
          null,
          'notes.pdf',
          'original.pdf',
          'pdf',
          'application/pdf',
          12,
          'ab',
          'processing',
          null,
          0,
          0,
          null,
          '2026-06-15T12:00:00.000Z',
          '2026-06-15T12:00:00.000Z',
          null,
        ],
      )
      const saved = db.get('SELECT student_id, thumb_available, deleted_at FROM notes WHERE id = ?', ['doc-1'])
      assert.equal(saved?.student_id, 'student-1')
      assert.equal(saved?.thumb_available, 0)
      assert.equal(saved?.deleted_at, null)
      assert.throws(
        () =>
          db.run(
            `INSERT INTO notes (
               id, student_id, topic_id, original_name, stored_name, ext, mime, size_bytes,
               checksum_sha256, status, page_count, thumb_available, preview_pdf_available,
               preview_source, created_at, updated_at, deleted_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              'doc-2',
              'missing-student',
              null,
              'notes.pdf',
              'original.pdf',
              'pdf',
              'application/pdf',
              12,
              'ab',
              'ready',
              1,
              1,
              1,
              'pdf',
              '2026-06-15T12:00:00.000Z',
              '2026-06-15T12:00:00.000Z',
              null,
            ],
          ),
        /FOREIGN KEY constraint failed/,
      )
    })
  })

  it('adds auth rate limits to a database that already has the earlier migrations', () => {
    withDatabase((db, directory) => {
      const older = join(directory, 'older')
      mkdirSync(older)
      for (const name of readdirSync(migrationsDirectory)) {
        if (name === '0011_auth_rate_limits.sql') continue
        copyFileSync(join(migrationsDirectory, name), join(older, name))
      }
      const first = migrate(db, older)
      assert.equal(first.includes('0011_auth_rate_limits'), false)
      assert.equal(
        db.get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'auth_rate_limits'"),
        undefined,
      )

      const second = migrate(db, migrationsDirectory)
      assert.deepEqual(second, ['0011_auth_rate_limits'])
      const table = db.get(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'auth_rate_limits'",
      )
      assert.equal(table?.name, 'auth_rate_limits')
      const again = migrate(db, migrationsDirectory)
      assert.deepEqual(again, [])
    })
  })

  it('backfills check-in updated_at from created_at on a database that already has rows', () => {
    withDatabase((db, directory) => {
      const older = join(directory, 'older')
      mkdirSync(older)
      for (const name of readdirSync(migrationsDirectory)) {
        if (name === '0012_check_in_updated_at.sql') continue
        copyFileSync(join(migrationsDirectory, name), join(older, name))
      }
      const first = migrate(db, older)
      assert.equal(first.includes('0012_check_in_updated_at'), false)
      assert.equal(db.get("SELECT name FROM pragma_table_info('check_ins') WHERE name = 'updated_at'"), undefined)

      db.run(
        `INSERT INTO accounts (
           id, username, username_key, email, email_key, password_hash, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ['student-1', 'Ada', 'ada', 'ada@example.com', 'ada@example.com', 'scrypt$s$k', '2026-06-15T12:00:00.000Z'],
      )
      db.run(
        `INSERT INTO check_ins (id, student_id, energy, mood, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        ['check-1', 'student-1', 'low', null, null, '2026-11-18T09:00:00.000Z'],
      )
      db.run(
        `INSERT INTO check_ins (id, student_id, energy, mood, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        ['check-2', 'student-1', 'great', 'calm', 'ready', '2026-11-18T21:20:00.000Z'],
      )

      const second = migrate(db, migrationsDirectory)
      assert.deepEqual(second, ['0012_check_in_updated_at'])
      const rows = db.all('SELECT id, created_at, updated_at FROM check_ins ORDER BY id')
      assert.deepEqual(
        rows.map((row) => [row.id, row.updated_at]),
        [
          ['check-1', '2026-11-18T09:00:00.000Z'],
          ['check-2', '2026-11-18T21:20:00.000Z'],
        ],
      )
      assert.equal(rows.every((row) => row.updated_at === row.created_at), true)
      assert.equal(db.get('SELECT COUNT(*) AS n FROM check_ins WHERE updated_at IS NULL')?.n, 0)

      const again = migrate(db, migrationsDirectory)
      assert.deepEqual(again, [])
      assert.deepEqual(db.all('SELECT id, created_at, updated_at FROM check_ins ORDER BY id'), rows)
    })
  })

  it('adds the stop reason and page history to a database that already has a focus session', () => {
    withDatabase((db, directory) => {
      const older = join(directory, 'older')
      mkdirSync(older)
      for (const name of readdirSync(migrationsDirectory)) {
        if (name === '0013_focus_stop_reason.sql' || name === '0014_focus_page_track.sql') continue
        copyFileSync(join(migrationsDirectory, name), join(older, name))
      }
      migrate(db, older)
      db.run(
        `INSERT INTO focus_sessions (
           id, mode, duration_seconds, started_at, status, stopped_at, elapsed_seconds, student_id, capability_hash
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ['run-1', 'work', 300, '2026-06-14T12:00:00.000Z', 'running', null, null, null, null],
      )

      const applied = migrate(db, migrationsDirectory)
      assert.deepEqual(applied, ['0013_focus_stop_reason', '0014_focus_page_track'])
      const saved = db.get(
        'SELECT id, status, stop_reason, resume_generation, page_track FROM focus_sessions WHERE id = ?',
        ['run-1'],
      )
      assert.equal(saved?.id, 'run-1')
      assert.equal(saved?.status, 'running')
      assert.equal(saved?.stop_reason, null)
      assert.equal(saved?.resume_generation, 0)
      assert.equal(saved?.page_track, null)
    })
  })

  it('adds optional study links without changing existing rows', () => {
    withDatabase((db, directory) => {
      const older = join(directory, 'older')
      mkdirSync(older)
      for (const name of readdirSync(migrationsDirectory)) {
        if (name === '0016_study_links.sql') continue
        copyFileSync(join(migrationsDirectory, name), join(older, name))
      }
      migrate(db, older)
      db.run(
        `INSERT INTO accounts (
           id, username, username_key, email, email_key, password_hash, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ['student-1', 'Ada', 'ada', 'ada@example.com', 'ada@example.com', 'scrypt$s$k', '2026-06-15T12:00:00.000Z'],
      )
      db.run(
        `INSERT INTO focus_sessions (
           id, mode, duration_seconds, started_at, status, stopped_at, elapsed_seconds, student_id
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ['run-1', 'work', 300, '2026-06-14T12:00:00.000Z', 'stopped', '2026-06-14T12:05:00.000Z', 300, 'student-1'],
      )
      db.run(
        `INSERT INTO check_ins (id, student_id, energy, mood, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ['check-1', 'student-1', 'okay', null, null, '2026-11-18T09:00:00.000Z', '2026-11-18T09:00:00.000Z'],
      )

      const applied = migrate(db, migrationsDirectory)
      assert.deepEqual(applied, ['0016_study_links'])
      const session = db.get('SELECT id, module_id, task_id FROM focus_sessions WHERE id = ?', ['run-1'])
      assert.equal(session?.id, 'run-1')
      assert.equal(session?.module_id, null)
      assert.equal(session?.task_id, null)
      const check = db.get('SELECT id, module_id, task_id FROM check_ins WHERE id = ?', ['check-1'])
      assert.equal(check?.id, 'check-1')
      assert.equal(check?.module_id, null)
      assert.equal(check?.task_id, null)
      assert.equal(db.get("SELECT name FROM pragma_table_info('notes') WHERE name = 'module_id'")?.name, 'module_id')
      assert.equal(db.get("SELECT name FROM pragma_table_info('note_topics') WHERE name = 'task_id'")?.name, 'task_id')
    })
  })

  it('marks existing accounts unverified and keeps their email keys', () => {
    withDatabase((db, directory) => {
      const older = join(directory, 'older')
      mkdirSync(older)
      for (const name of readdirSync(migrationsDirectory)) {
        if (
          name === '0017_account_email_verified.sql' ||
          name === '0018_guest_accounts.sql' ||
          name === '0019_password_reset_tokens.sql' ||
          name === '0020_study_modules.sql' ||
          name === '0021_planning_settings.sql' ||
          name === '0022_learning_activity.sql' ||
          name === '0023_study_organizer.sql' ||
          name === '0024_flashcard_workspaces.sql'
        ) {
          continue
        }
        copyFileSync(join(migrationsDirectory, name), join(older, name))
      }
      migrate(db, older)
      db.run(
        `INSERT INTO accounts (
           id, username, username_key, email, email_key, password_hash, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ['student-1', 'Ada', 'ada', 'ada@example.com', 'ada@example.com', 'scrypt$s$k', '2026-06-15T12:00:00.000Z'],
      )
      db.run(
        `INSERT INTO login_sessions (token_hash, account_id, expires_at, created_at)
         VALUES (?, ?, ?, ?)`,
        ['a'.repeat(64), 'student-1', '2026-06-29T12:00:00.000Z', '2026-06-15T12:00:00.000Z'],
      )

      const applied = migrate(db, migrationsDirectory)
      assert.deepEqual(applied, [
        '0017_account_email_verified',
        '0018_guest_accounts',
        '0019_password_reset_tokens',
        '0020_study_modules',
        '0021_planning_settings',
        '0022_learning_activity',
        '0023_study_organizer',
        '0024_flashcard_workspaces',
      ])
      const saved = db.get(
        'SELECT id, email, email_key, email_verified FROM accounts WHERE id = ?',
        ['student-1'],
      )
      assert.equal(saved?.id, 'student-1')
      assert.equal(saved?.email, 'ada@example.com')
      assert.equal(saved?.email_key, 'ada@example.com')
      assert.equal(saved?.email_verified, 0)
      assert.equal(db.get('SELECT account_id FROM login_sessions WHERE account_id = ?', ['student-1'])?.account_id, 'student-1')
      assert.equal(db.get('PRAGMA foreign_keys')?.foreign_keys, 1)
      assert.equal(db.get('SELECT is_guest FROM accounts WHERE id = ?', ['student-1'])?.is_guest, 0)
      assert.equal(db.get('SELECT last_active_at, expires_at FROM accounts WHERE id = ?', ['student-1'])?.last_active_at, null)

      const again = migrate(db, migrationsDirectory)
      assert.deepEqual(again, [])
    })
  })
})
