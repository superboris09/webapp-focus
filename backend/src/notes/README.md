# Notes

This module stores a student's documents and builds private previews for them. It is mounted from `src/app.ts` in the same process as identity and planning.

Metadata goes through `NoteRepository`. The process default is `SqliteNoteRepository`. Document rows use the `notes` table from migration `0003_notes.sql`. Topics, reading progress, and share-link hashes use migration `0005_note_library.sql`. Viewer slices use migration `0006_note_study.sql` through `SqliteStudyTimeRepository`. SQL stays in those adapters. The in-memory repositories remain for tests that do not need a database.

Before the process accepts requests, `prepare()` probes preview tools. Startup orphan cleanup is disabled by default in `main.ts`; explicitly set `NOTES_ORPHAN_SWEEP=1` only after verifying that the database and file directory belong together. When enabled, a `{studentId}/{documentId}/` folder is kept only when `repository.get` returns a live row. With SQLite that means a restart keeps uploaded files whose rows are still in the database file, and the sweep deletes only real orphans (including a folder left behind when unlinking failed after a soft delete). `0`, `false`, `off`, and `no` disable cleanup. `NOTES_ROOT` overrides the file directory for isolated tests.

An upload `topicId` must be a topic that student owns. A non-UUID `topicId` is rejected.

Deleting a document marks the metadata row deleted first, so a read is `not_found` immediately, then unlinks the folder. A failed unlink is logged and left for the next startup sweep. The sweep does not follow symlinks, and it only removes a real directory whose resolved path is inside the notes root. Deleting a note also revokes its share links.

Viewer heartbeats and `GET /api/notes/study-week` are planning routes. A heartbeat sends `{ documentId, sliceId, seconds }`, where `seconds` is the running total for that slice. The server keeps the higher value, ignores a jump larger than 120 seconds, and stops a calendar day (Europe/Berlin) at 10 hours. The study week returns `viewerHours` and `lastWeekViewerHours` for the same weekday. Share links last at most 7 days (the default). The raw token is not stored; the repository keeps its SHA-256 hash. Expiry and revocation are checked on the metadata route and on every file stream. Set `NOTES_PUBLIC_ORIGIN` to the site origin used in the absolute share URL; otherwise the request `Origin` is used, and if that is missing the URL is the path `/share/n/{token}`.

## Data directory

```
backend/data/notes/{studentId}/{documentId}/original.{ext}
backend/data/notes/{studentId}/{documentId}/thumb.png
backend/data/notes/{studentId}/{documentId}/preview.pdf
```

`studentId` and `documentId` are server-generated UUIDs. `ext` is an allowlisted extension. The user's filename is kept only as the display name. The directory is gitignored (`backend/data/` and `backend/data/notes/`). Nothing in it is served as a static file.

`thumb.png` is a PNG. SVG uploads are not used as the thumbnail and are not given an `image/svg+xml` response type. Office and OpenDocument conversions also write `preview.pdf`. A native PDF uses the original as the view file, so it does not get a second `preview.pdf`.

## Upload

`POST /api/notes/documents` is `multipart/form-data`. The file field is `files`. `topicId` is optional. The route needs a signed-in student. A guest gets `401 { "error": "unauthenticated", "message": "Sign in to continue." }`. Another student's document id is `404 { "error": "not_found" }`.

The response is `201 { "documents", "errors" }` when at least one file is stored, and `400` with the same shape when every file is rejected. Per-file codes are `unsupported_type`, `too_large`, `quota_exceeded`, and `too_many_files`. The JSON body reader stays at 16 KiB. This route has its own reader.

Limits:

| Limit | Value |
| --- | --- |
| One file | 25 MiB |
| Files in one request | 20 |
| Stored bytes per student | 1 GiB, originals plus generated files |

The type check is the extension allowlist plus magic bytes. The client MIME type is ignored. Zip magic is accepted only for Office, OpenDocument, and iWork. `doc`, `xls`, and `ppt` also accept the OLE compound-file signature.

Owner routes require a signed-in student. Another student's id is `404 { "error": "not_found" }`. A guest is `401 { "error": "unauthenticated", "message": "Sign in to continue." }`.

| Route | Body |
| --- | --- |
| `GET /api/notes/topics` | `{ topics }` |
| `POST /api/notes/topics` | topic `{ id, name, sortOrder, documentCount }` |
| `PATCH /api/notes/topics/:id` | same topic shape |
| `DELETE /api/notes/topics/:id` | `{ ok, movedDocumentCount }` and notes in that topic become uncategorized |
| `GET /api/notes/documents` | `{ documents }`. `topicId=uncategorized` or a topic uuid filters the list |
| `GET /api/notes/documents/:id` | one document, including `progress` |
| `PATCH /api/notes/documents/:id` | `{ topicId, name }` |
| `DELETE /api/notes/documents/:id` | `{ ok: true }` |
| `POST /api/notes/documents/delete` | `{ ids }` → `{ deleted }` |
| `PUT /api/notes/documents/:id/progress` | `{ page, pageCount, scrollRatio }` → `{ percent, maxPercent, page, pageCount, scrollRatio }` |
| `POST /api/notes/documents/:id/share` | `{}` → `{ url, expiresAt }` |
| `DELETE /api/notes/documents/:id/share` | `{ ok: true }` revokes every link for that note |
| `GET /api/notes/documents/:id/file?kind=original\|preview` | bytes |
| `GET /api/notes/documents/:id/thumb` | PNG bytes |
| `GET /api/share/n/:token` | `{ document: { name, ext, mime, status, previewPdfAvailable, thumbAvailable }, expiresAt }` with no cookie |
| `GET /api/share/n/:token/file?kind=original\|preview` | bytes for that note only |

`GET /api/notes/study-week` and `POST /api/notes/study-sessions/heartbeat` are served by planning. CORS allows `GET, POST, PUT, PATCH, DELETE, OPTIONS`.

## Previews

An in-process queue runs after the upload response. A document starts as `processing` and becomes `ready` or `preview_failed`. The original is kept either way.

| Family | What runs |
| --- | --- |
| PDF | Poppler `pdftoppm -png -scale-to 480 -f 1 -l 1 -singlefile`. Page count comes from `pdfinfo` when it is installed. |
| PNG | Decoded and scaled in process. No Sharp. |
| JPEG, GIF, WebP, AVIF | `ffmpeg` when it is on `PATH`. If it is missing, the preview fails and the original stays. |
| SVG | A typographic PNG card. The SVG is not rasterized and is not served as an image. |
| Text and Markdown | A typographic PNG of the first lines. |
| Office and OpenDocument | LibreOffice `soffice --headless --convert-to pdf`, then the PDF thumbnail. |
| iWork (`pages`, `numbers`, `key`) | Embedded preview, in order: `QuickLook/Thumbnail.jpg`, `QuickLook/Preview.pdf`, `preview.jpg`, `preview-micro.jpg`, `preview-web.jpg`. LibreOffice is not used. |

LibreOffice is used only for Office and OpenDocument files. PDFs go to Poppler, and iWork uses its embedded preview. The conversion does not ask LibreOffice to import a PDF. Each conversion gets a private user-profile directory (`-env:UserInstallation`), a 60 second timeout, and a private working directory. The command is an argument array, not a shell string. When `unshare` can create a network namespace, the conversion runs there. If that namespace cannot be created, the conversion runs once more without it. A missing tool or a failed conversion sets `preview_failed`.

At startup the process runs `soffice --version` once, with a 15 second timeout, and caches the parsed version. Office and OpenDocument previews require LibreOffice `>= 26.2.5` (`NOTES_LIBREOFFICE_MIN_VERSION`, default `26.2.5`). That release fixes CVE-2026-63273 and CVE-2026-63274, heap overflows in LibreOffice's PDF import. Below the minimum, or when `soffice` is missing or the version cannot be parsed, those previews go straight to `preview_failed`. The log line uses a stable reason: `libreoffice_missing`, `libreoffice_version_unparsed`, or `libreoffice_version_too_old`. PDF, image, text, and iWork previews are unchanged. A bad version probe does not stop the server.

Distro packages sometimes backport those fixes and keep an older version number, so this check cannot see the patch. Ubuntu 22.04's fix is `1:7.3.7-0ubuntu0.22.04.13` and Debian 13's is `4:25.2.3-2+deb13u7`, both of which report a version below 26.2.5. Set `NOTES_LIBREOFFICE_ALLOW_PATCHED=1` only when you know that build contains the fix. The variable does not help when `soffice` is missing or its version line cannot be parsed.

## Local preview tools

Node `>=24.22.3` (see the repo `.nvmrc` and `engines` in `package.json`). Poppler and LibreOffice are optional at runtime. Tests do not need them.

Debian or Ubuntu:

```sh
sudo apt-get update
sudo apt-get install -y libreoffice-writer libreoffice-calc libreoffice-impress poppler-utils ffmpeg
```

`poppler-utils` provides `pdftoppm` and `pdfinfo`. `ffmpeg` is only for JPEG, GIF, WebP, and AVIF thumbnails. PNG, text, Markdown, and SVG cards do not need it.

macOS:

```sh
brew install libreoffice poppler ffmpeg
```

LibreOffice should be available as `soffice` (or `libreoffice`) on `PATH`, at version 26.2.5 or newer unless `NOTES_LIBREOFFICE_ALLOW_PATCHED=1` is set for a backported distro build.
