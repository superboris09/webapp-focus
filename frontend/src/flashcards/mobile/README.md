# Mobile schema adapter

Read from `C:\Users\uluba\Projects\lernkarten-app`, commit `453029ac5359989c98989357027764548c8eb771`, clean worktree, on 2026-12-13. The original project is read-only and unchanged. Its MIT license is included here.

`model.ts`, `parse-backup.ts`, `html.ts`, `images.ts`, `base64.ts` originate from the mobile backup/Anki code. Imports are redirected to local pure functions. `settings.ts` extracts schema types, limits and predicates from planning/plan.ts and db/{cards,decks}.ts. The restore preview timestamp uses a local Date formatter. No Expo APIs, destructive restore code or SQLite migrations are used.

The mobile parser is a compatibility validator, **not** the storage source: it sorts records, trims exam names and fills legacy defaults. Focus stores the validated original JSON object and exact original text instead. Focus accepts only version 3 and additionally rejects duplicate JSON keys, unsafe integer values, ambiguous media names, invalid base64 padding, and missing/ambiguous image references. Browser image decoding verifies every embedded image before acceptance.

Schema evidence: src/backup/{model,parse-backup}.ts, src/db/export-backup.ts (all exported columns and millisecond timestamps), src/fsrs/{scheduler,settings}.ts (ts-fsrs 5.4.2, ratings 1..4 and stored snapshots), src/db/{reviews,decks,cards}.ts, src/planning/plan.ts, src/anki/{html,images}.ts. The JSON backup contains per-deck settings; the scheduler constants in fsrs/settings.ts are application code, not additional exported user settings.

## Learning 1.1

`learning/{scheduler,settings,queue,follow-up,day}.ts` are the corresponding mobile `src/fsrs` files, `learning/session.ts` is `src/study/session.ts`, and `learning/reviews.ts` is `src/db/reviews.ts`. Only import paths were adapted. The same source commit is still current and the mobile worktree is unchanged. The installed scheduler is pinned to **ts-fsrs 5.4.2**.

Focus calls `settleStudyRating` only for an explicitly revealed and graded card. Existing backup cards never receive `replayReviewLog`, `createNewSnapshot`, `ensureSchedules` or rescheduling on import/read/session start. Actually new cards created manually or accepted from CSV/APKG receive the original empty snapshot. `effectiveNewCardLimit` is extracted exactly into the Focus queue adapter: saved newCardsPerDay plus extraNewToday only when extraDayStart equals today's local midnight. Study weekdays, exam goals and minute budgets affect mobile planning, not the queue cap, and are not changed here.

The initial 1.1 front/reveal flow is retained for existing visits. New visits now use the native introduction/recall phases as part of the full port below. University decks default to separate new/review scope, language decks to mixed; all three scopes remain selectable. The source's short-step waiting, next-day follow-up and three-failure-per-visit cap are preserved. Durable visit/answer state and optimistic concurrency are Focus additions.

## Full functional port

`port/planning/{plan,form,dates}.ts`, `port/vocab/{answer,prompt}.ts`, `port/exam/session.ts`, `port/study/history.ts`, `port/import/{delimited,analyze,duplicates,duplicate-report,target}.ts`, and `port/anki/{package,zip}.ts` are copied from the corresponding source paths. `port/image-zoom.ts` comes from components/card-image-zoom.ts. `port/import/preview.ts` extracts previewCardText from db/duplicate-report.ts; `port/db/{deck-settings-sql,settings-map}.ts` retain the source mapping for the original planning regression tests. Business assertions in the copied vocab, exam, duplicate, target and planning tests are unchanged; only paths and the test runner are adapted.

Changed code is limited to relative imports and ZIP preflight hardening: aggregate declared size and duplicate ZIP names are rejected before decompression, rather than only after allocation. Anki's actual support limits (classic collection.anki2, basic templates, images; no anki21b/Zstd, cloze, conditional/audio templates) remain identical. `importFiles.ts` replaces Expo's read-only SQLite access with local sql.js/WASM and closes the temporary collection. There are no Expo runtime calls in Focus.

`catalog.ts` adapts SQLite insight/history/report joins into selectors, calling original planning, retrievability, history and duplicate algorithms. `management.ts` adapts card/stapel/settings writes into revision-checked IndexedDB transactions and snapshots. New snapshots are created **only for actually new cards**. Existing schedules are never initialized/replayed on read or editing. `DeckTools`, `LearningSession`, `PracticeExam` and `ZoomImage` are DOM/React adapters for the original workflows, not alternative business algorithms.

All 109 reference source files were inventoried read-only with paths and SHA-256 in `SOURCE-INVENTAR.json`. The actual local Energie und Klimaschutz.apkg was also inspected read-only: 324 valid cards, 206 images, 36 topics, no rejected or duplicate cards. This file is not bundled into Focus or into fixtures. The isolated browser port test reads it from FOCUS_APKG_PATH (or the known local Downloads path); no actual browser-profile learning data is edited by tests.
