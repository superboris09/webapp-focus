# Notes

This module stores a student's documents and builds private previews for them. It is mounted from `src/app.ts` in the same process as identity and planning.

Metadata goes through `NoteRepository`. The shipped implementation is in memory. It does not choose SQLite or Postgres, and it does not persist accounts. A restart drops the rows. Files already written under `backend/data/notes/` stay on disk and are not reattached, because the student ids that owned them lived only in memory. The database choice, durable accounts, and a reaper for those leftover directories are a later change.

Topics, reading progress, study sessions, and share links are not in this slice. `topicId` on an upload is stored when it is a UUID, and it is not checked against a topic the student owns.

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

`GET /api/notes/documents/:id` returns one document for the signed-in owner. List, patch, delete, file streaming, topics, progress, and share routes are not implemented yet. When those routes use `PUT`, `PATCH`, or `DELETE`, CORS `Access-Control-Allow-Methods` (today `GET, POST, OPTIONS`) has to grow with them.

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

LibreOffice gets its own user-profile directory, a 60 second timeout, and a private working directory. The command is an argument array, not a shell string. When `unshare` can create a network namespace, the conversion runs there. If that namespace cannot be created, the conversion runs once more without it. A missing tool or a failed conversion sets `preview_failed`.

## Local preview tools

Node `>= 22.5` (see the repo `.nvmrc` and `engines` in `package.json`). Poppler and LibreOffice are optional at runtime. Tests do not need them.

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

LibreOffice should be available as `soffice` (or `libreoffice`) on `PATH`.
