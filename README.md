# webapp-focus

A focus timer with student accounts. The frontend is a Vite app. The backend is a TypeScript Node ESM process that listens on `127.0.0.1:3001`.

## Node.js

`.nvmrc` is `26.13.0`. That is the newest 26.x LTS release listed in [the Node distribution index](https://nodejs.org/dist/index.json) (v26.13.0, 2026-10-28, codename Lithium). The [11 November 2026 security release](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases) was announced for 22.x, 24.x, and 26.x, but it was not in the index yet, so this pin stays on the newest listed 26.x build.

`backend/package.json` allows Node `>=22.5`, which is the first version with `node:sqlite`. `node:sqlite` needs `--experimental-sqlite` on 22.5.0 through 22.12.x and on 23.0.0 through 23.3.x. The flag is unnecessary from 22.13.0 and from 23.4.0 onward. `npm run dev`, `npm start`, and `npm test` add the flag only on the versions that still require it.

## Backend setup

```sh
cd backend
npm install
npm run dev
```

`npm start` runs the same server without the file watcher. `npm test` runs the backend tests. `npm run check` is `tsc --noEmit`.

The API listens on `http://127.0.0.1:3001`. The Vite dev server proxies `/api` to it.

## Environment

| Variable | Meaning |
| --- | --- |
| `DB_DRIVER` | `sqlite` is the default and the only implemented value. Any other value stops startup with an error that names the driver. |
| `SQLITE_PATH` | Filesystem path of the SQLite database. Overrides `DATABASE_URL`. Relative paths are resolved from the process working directory. |
| `DATABASE_URL` | Used when `SQLITE_PATH` is unset. A plain path, a `file:` URL, or a `sqlite:` URL such as `sqlite:///var/lib/app.db`. A `postgres:` URL is rejected while the driver is sqlite. |

When neither path is set, the file is `backend/data/app.db`. `backend/data/` is gitignored, so the database, its WAL sidecars, and the imported JSON file stay out of git.

The SQLite adapter turns on `PRAGMA foreign_keys`, sets `PRAGMA journal_mode = WAL`, and sets a 5 second busy timeout. Those statements live only in the adapter.

## Migrations

SQL files in `backend/migrations` are applied in filename order at startup. Each file runs inside a transaction, and that same transaction records the version in `schema_migrations` (`version` TEXT primary key, `applied_at` ISO-8601 text). A version that is already recorded is not executed again, so a second startup is a no-op.

To add a migration, create the next numbered file, for example `backend/migrations/0004_topics.sql`. Do not edit a file that has already been applied to a shared database. Use standard SQL: text UUID primary keys supplied by the application, ISO-8601 timestamps, explicit foreign keys, and `INSERT ... ON CONFLICT ... DO UPDATE` when a write must be idempotent. Do not use SQLite-only syntax (`AUTOINCREMENT`, `INSERT OR REPLACE`, `STRICT`, `WITHOUT ROWID`, or `rowid`). Repositories use `?` placeholders only.

Current files:

- `0001_identity.sql` — `accounts` and `login_sessions`
- `0002_focus_sessions.sql` — `focus_sessions`
- `0003_notes.sql` — `notes` metadata, ready for the notes module to use

`0003_notes.sql` does not add a notes repository. The table matches the notes document shape: text ids, `student_id` referencing `accounts`, nullable `topic_id` with no topics table yet, integer `0`/`1` for `thumb_available` and `preview_pdf_available`, and ISO-8601 `created_at`, `updated_at`, and nullable `deleted_at`.

## Legacy focus sessions

If `backend/data/focus-sessions.json` exists and `focus_sessions` is empty, startup imports every row and renames the file to `backend/data/focus-sessions.json.imported`. It does not delete the file. A later startup does not insert those rows again. If the table already has rows, the JSON file is left in place.

Rows in that file can name a student id that was never stored, because accounts used to live only in memory. The importer turns foreign keys off for that write, then turns them back on. Stopping one of those rows updates status and elapsed time and does not rewrite `student_id`, so the stop still succeeds. New sessions are inserted with foreign keys on, so a signed-in student id must exist in `accounts`.

## Moving to Postgres

Postgres itself is not implemented. `DB_DRIVER=postgres` fails on purpose. A later driver should implement the same `SqlDatabase` port:

- Translate `?` placeholders to `$1`, `$2`, and so on.
- Keep the repository SQL. It is standard: text ids, ISO-8601 text timestamps, integer `0`/`1` instead of a boolean type, named foreign keys, `ON DELETE CASCADE`, and `ON CONFLICT (id) DO UPDATE SET ... excluded.column`.
- Do not copy the SQLite adapter's `PRAGMA` statements. Postgres enforces foreign keys without a pragma. Pooling and `statement_timeout` belong in the Postgres adapter.
- Apply the same numbered files, or generate equivalent DDL, and record them in `schema_migrations`.
- Before enforcing `focus_sessions.student_id`, delete or backfill rows whose student id is not in `accounts`. Do not set those ids to null: that would turn a private session into an anonymous one. The one-time JSON import is the only writer that can leave such rows behind.
