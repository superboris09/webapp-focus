import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { readDatabaseConfig } from './config.js'

const fallback = '/tmp/webapp-focus/app.db'

describe('database config', () => {
  it('defaults to sqlite and the given file', () => {
    assert.deepEqual(readDatabaseConfig({}, fallback), { driver: 'sqlite', filename: fallback })
    assert.deepEqual(readDatabaseConfig({ DB_DRIVER: '   ' }, fallback), { driver: 'sqlite', filename: fallback })
  })

  it('prefers SQLITE_PATH, then a sqlite DATABASE_URL', () => {
    assert.equal(
      readDatabaseConfig({ SQLITE_PATH: '/var/app.db', DATABASE_URL: 'sqlite:///ignored.db' }, fallback).filename,
      '/var/app.db',
    )
    assert.equal(readDatabaseConfig({ DATABASE_URL: 'sqlite:///var/lib/app.db' }, fallback).filename, '/var/lib/app.db')
    const filePath = join(tmpdir(), 'focus-config-test', 'app.db')
    assert.equal(readDatabaseConfig({ DATABASE_URL: pathToFileURL(filePath).href }, fallback).filename, filePath)
    assert.equal(readDatabaseConfig({ DATABASE_URL: 'data/app.db' }, fallback).filename, 'data/app.db')
  })

  it('rejects an unimplemented driver and a non-sqlite URL', () => {
    assert.throws(
      () => readDatabaseConfig({ DB_DRIVER: 'postgres' }, fallback),
      /DB_DRIVER=postgres is not implemented\. The only supported driver is sqlite\./,
    )
    assert.throws(
      () => readDatabaseConfig({ DATABASE_URL: 'postgres://localhost/focus' }, fallback),
      /postgres: scheme/,
    )
  })
})
