# webapp-focus

Focus keeps a signed-in student's subjects, week, study organizer and flashcards on the account, together with the focus timer, Notes, Brain Dump, check-ins and weekly reflection. Signed-out use stays in the browser. Existing local learning data is not automatically assigned to an account. The frontend is a Vite app. The backend is a TypeScript Node ESM process that listens on `127.0.0.1:3001`.

## Node.js

`.nvmrc` is `26.15.1`. This repo already targets the 26.x line, and [v26.15.1](https://nodejs.org/dist/v26.15.1/) (2026-12-17, codename Lithium) is the newest patched 26.x build. It fixes [CVE-2026-143945](https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability), a critical `JSON.parse` memory-corruption issue that affects every earlier 26.x release. Node 24 is not affected.

`backend/package.json` requires Node `>=24.22.3`. That is the 24.x build from the [11 November 2026 security release](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases), which updates the bundled SQLite to 3.54.1. On that range `node:sqlite` does not need `--experimental-sqlite`, so `npm run dev`, `npm start`, and `npm test` invoke Node directly.

`backend/.npmrc` and `frontend/.npmrc` set `min-release-age=7`. npm 11.10 and newer then install a version only when it has been published for more than 7 days. The frontend exempts only the existing, exactly pinned `fflate 0.8.4` used by batu's importers; upgrades must be reviewed rather than bypassing the policy.

## Checks

GitHub Actions runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml) for pull requests and pushes on `boris` and `batu`, and for manual runs.

On a pull request, each row is one check. Green means it passed. Red means it failed: open the row and read the log before merging. A cancelled row means a newer commit started a fresh run, so read the newest one.

| Check | How to read it |
| --- | --- |
| Backend: build and tests (Node from .nvmrc) | Installs the backend with the Node version in `.nvmrc`, checks the types, builds, and runs the tests. It then starts the built server on a temporary database, waits until `GET /api/health` returns `{"status":"ok"}`, stops the server, and checks that every migration file was applied to that new database. |
| Backend: build and tests (Node 24) | The same backend checks on Node `24.x`. That selects the newest 24.x release, which is 24.22.3 or newer and meets the backend minimum of `>=24.22.3`. |
| Frontend: build and tests (Node from .nvmrc) | Installs the frontend with the Node version in `.nvmrc`, checks the types, runs the tests, and builds the site. The frontend has no typecheck script, so this step runs `tsc --noEmit` on `tsconfig.app.json` and `tsconfig.node.json`. |
| Frontend: build and tests (Node 24) | The same frontend checks on Node 24. |
| Dependency advisories | Runs `npm audit --audit-level=high` in `backend/` and `frontend/`. Moderate advisories are printed and do not fail the check. A high or critical advisory fails this check. |

npm downloads are cached from both `backend/package-lock.json` and `frontend/package-lock.json`. After these checks have run once, the repository settings can require them before a merge into `boris`.

## Backend setup

Frontend checks: run `npm test` and `npm run build` in `frontend/`. With `npm run preview -- --port 4173` running, `npm run test:merge:browser` checks all feature routes and account changes against its own temporary SQLite/Notes backend. `npm run test:merge:ocr:browser` checks actual local OCR under the production CSP. Both use isolated browser profiles. Flashcard regression scripts remain available as `test:flashcards:*:browser`.

Timer history and Notes viewer statistics remain separate from confirmed Timetable learning allocations. Performance can still roll linked Pomodoro, notes, and check-in rows into a timetable subject or task when the student chooses one. Flashcard ratings do not generate learning minutes. Backend tests redirect Notes files and legacy JSON imports to temporary test directories.

```sh
cd backend
npm install
npm run dev
```

`npm run dev` runs the TypeScript entry with tsx and a file watcher. `npm run build` compiles to `backend/dist` with `tsc`. `npm start` and `npm run start:prod` run `node dist/main.js`. `npm test` runs the backend tests. `npm run check` is `tsc --noEmit`. Test files are excluded from the production compile.

The API listens on `http://127.0.0.1:3001` unless `HOST` or `PORT` is set. `GET /api/health` returns `{ "status": "ok" }`. The Vite dev server proxies `/api` to it.

## Environment

| Variable | Meaning |
| --- | --- |
| `HOST` | Bind address. Defaults to `127.0.0.1`. |
| `PORT` | Bind port. Defaults to `3001`. |
| `DB_DRIVER` | `sqlite` is the default and the only implemented value. Any other value stops startup with an error that names the driver. |
| `SQLITE_PATH` | Filesystem path of the SQLite database. Overrides `DATABASE_URL`. Relative paths are resolved from the process working directory. |
| `DATABASE_URL` | Used when `SQLITE_PATH` is unset. A plain path, a `file:` URL, or a `sqlite:` URL such as `sqlite:///var/lib/app.db`. A `postgres:` URL is rejected while the driver is sqlite. |
| `TRUST_PROXY` | How many reverse proxies sit in front of the app. Unset or `0` uses the connection address and ignores `X-Forwarded-For` and `X-Forwarded-Proto`. `1` trusts one proxy and uses the client address and the HTTPS flag that proxy added. |
| `NOTES_ROOT` | Optional directory for Notes files. Tests use a temporary directory, never real uploads. |
| `NOTES_ORPHAN_SWEEP` | Startup cleanup is disabled by default. Set `1` only after verifying that the database and Notes directory belong together. |
| `FOCUS_SESSION_FILE` | Optional path for the legacy timer JSON import. Isolated tests set a temporary path. A successful import archives the source as `.imported`. |
| `PUBLIC_BASE_URL` | Public site origin used to build OAuth redirect URIs. Local development defaults to `http://127.0.0.1:5173` when this is unset. Production leaves social login off until this is set. `APP_PUBLIC_URL` is accepted as an alias. |
| `GOOGLE_CLIENT_ID` | Google OAuth client id. Google login stays hidden unless this, `GOOGLE_CLIENT_SECRET`, and a public base URL are all set. |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret. Never commit it. |
| `FACEBOOK_APP_ID` | Meta app id. Facebook login stays hidden unless this, `FACEBOOK_APP_SECRET`, and a public base URL are all set. |
| `FACEBOOK_APP_SECRET` | Meta app secret. Never commit it. |
| `RESEND_API_KEY` | Resend API key for password-reset email. Leave empty in local development to print the reset URL instead. |
| `MAIL_FROM` | Sender address for password-reset email, for example `Focus <noreply@example.com>`. Required together with `RESEND_API_KEY` before mail is sent. |

When neither path is set, the file is `backend/data/app.db`. `backend/data/` is gitignored, so the database, its WAL sidecars, and the imported JSON file stay out of git.

A public HTTPS launch needs `TRUST_PROXY=1` and a proxy that sends `X-Forwarded-Proto: https`. That is what marks the session cookie Secure. If `NODE_ENV` is `production` and `TRUST_PROXY` is unset, the server logs a warning at startup and the cookie is left without Secure. Local HTTP development leaves `TRUST_PROXY` unset on purpose.

The SQLite adapter turns on `PRAGMA foreign_keys`, sets `PRAGMA journal_mode = WAL`, and sets a 5 second busy timeout. Those statements live only in the adapter.

## Sign-in and sign-up

A new student can create an account with a username, email, and password, or continue with Google or Facebook when those providers are configured. A returning student logs in with the username chosen at sign-up, or with Google or Facebook.

A visitor can also choose **Continue as Guest**. That creates an ephemeral account (`POST /api/auth/guest`) with a session-only cookie. Guest data is deleted when the visitor exits guest mode, when a new tab finds a leftover guest cookie without the matching tab marker, and when idle or expired guest cleanup runs. Guest accounts cannot sign in with a password or OAuth.

A student who signed up with a password can request a reset from **Forgot password?** on the login page. `POST /api/forgot-password` always answers the same way, whether or not that email has an account. The email link opens `/reset-password` and expires after 30 minutes. A successful reset replaces the password, signs out every existing session, and marks the email verified. Guest accounts cannot use this flow.

Social login uses the authorization-code flow on the server. The browser never stores a Google or Facebook token. After the provider returns, the app sets the same httpOnly session cookie as password login. A first-time social user must pick a username before the account is created.

A social identity is stored in `social_identities`, keyed by provider and provider user id. The app links a Google identity to an existing account only when Google reports the email as verified. Facebook does not report that flag on the endpoint this app uses, so a Facebook email is never used to merge into an existing account.

When a provider's env vars are unset, that provider's button is hidden. Username and password still work.

Copy [`.env.example`](.env.example) and fill in the values. Redirect URIs:

- Local: `http://127.0.0.1:5173/api/auth/google/callback` and `http://127.0.0.1:5173/api/auth/facebook/callback`
- Production: `https://YOUR_DOMAIN/api/auth/google/callback` and `https://YOUR_DOMAIN/api/auth/facebook/callback`

## Sign-in and sign-up limits

Guessing a password, requesting a reset, or creating a lot of accounts from one place, is slowed down.

| What is limited | Default |
| --- | --- |
| Wrong password for one username from one address | 10 every 15 minutes |
| Wrong password for one username, from every address together | 30 every 15 minutes |
| Wrong password from one address, any username | 50 every 15 minutes |
| Sign-up attempts from one address | 20 every hour |
| Guest session creation from one address | 20 every hour |
| Forgot-password requests from one address | 10 every hour |
| Forgot-password requests for one email | 5 every hour |

A correct password clears the count for that email and that address. The wider counts stay, so one success does not erase a burst of other wrong tries.

The address is the connection the server sees. `X-Forwarded-For` is ignored unless `TRUST_PROXY` is set. A value further to the left than the trusted proxies is not used, so a caller cannot pretend to be someone else.

A limited request gets HTTP 429, a `Retry-After` header, and `{ "error": "rate_limited", "errors": {}, "message": "Too many attempts. Please try again in 15 minutes." }`. The message does not say whether that email has an account. The login and sign-up pages show that same message in the existing form alert.

The counts are stored in SQLite (`auth_rate_limits`, migration `0011_auth_rate_limits`). Restarting the app does not clear an active lockout. Expired rows are deleted, and the table is kept to 10,000 rows. The numbers above live in `backend/src/identity/auth-limits.ts`. The login counters are keyed by username.

A login that fails the field checks, such as a blank password, is not counted. A sign-up body that is JSON is counted even when the fields are wrong. A sign-up body that is not JSON is rejected as a bad request and is not counted.

## Migrations

SQL files in `backend/migrations` are applied in filename order at startup. Each file runs inside a transaction, and that same transaction records the version in `schema_migrations` (`version` TEXT primary key, `applied_at` ISO-8601 text). A version that is already recorded is not executed again, so a second startup is a no-op.

To add a migration, create the next numbered file, for example `backend/migrations/0004_topics.sql`. Do not edit a file that has already been applied to a shared database. Use standard SQL: text UUID primary keys supplied by the application, ISO-8601 timestamps, explicit foreign keys, and `INSERT ... ON CONFLICT ... DO UPDATE` when a write must be idempotent. Do not use SQLite-only syntax (`AUTOINCREMENT`, `INSERT OR REPLACE`, `STRICT`, `WITHOUT ROWID`, or `rowid`). Repositories use `?` placeholders only.

Current files:

- `0001_identity.sql` — `accounts` and `login_sessions`
- `0002_focus_sessions.sql` — `focus_sessions`
- `0003_notes.sql` — `notes` metadata, ready for the notes module to use
- `0015_social_identities.sql` — `social_identities`, `oauth_states`, and `oauth_pending`
- `0018_guest_accounts.sql` — `is_guest`, `last_active_at`, and `expires_at` on `accounts`
- `0019_password_reset_tokens.sql` — hashed one-time password reset tokens
- `0020_study_modules.sql` — signed-in subjects and their revision
- `0021_planning_settings.sql` — one planning-settings document per student
- `0022_learning_activity.sql` — one learning-activity document per student
- `0023_study_organizer.sql` — one study-organizer document per student
- `0024_flashcard_workspaces.sql` — flashcard workspace metadata; bytes live under `backend/data/flashcards`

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
