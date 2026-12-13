# Planning

This module owns ProposeWeek, AcceptWeek, StartFocusSession, EndFocusSession, and RebalanceWeek.

ProposeWeek, AcceptWeek, and RebalanceWeek are not implemented.

StartFocusSession and EndFocusSession are stored in SQLite through a focus-session repository. A restart reloads those rows. A session started for a signed-in student stores that student's id, and that id still matches after a restart because the account is stored too. An existing `backend/data/focus-sessions.json` is imported once, on startup, when `focus_sessions` is empty, and the file is renamed to `focus-sessions.json.imported`.

Each session has `mode`: `work` or `pause`. `pause` is break mode, not a stopped clock. Omitted mode means `work`. An invalid mode is rejected. Start, read, and stop responses include `mode`.

`GET /api/focus-sessions?range=week|month` lists one student's rows. `week` is a rolling 7 days and `month` is a rolling 30 days, measured from `startedAt`. The list is `{ sessions: [{ id, mode, durationSeconds, elapsedSeconds, startedAt, stoppedAt, status }] }`, newest first. A running row has `stoppedAt: null` and `elapsedSeconds` as time so far. A signed-in caller sees only their rows. No cookie returns `{ sessions: [] }` and does not list anonymous sessions. A missing or invalid range is `400`.

A session started with a signed-in student stores that student's id. Reading or stopping an owned session requires that same student; anyone else gets not found. Anonymous sessions stay unattached and can still be started, read, and stopped without a cookie. Duration is a whole number of seconds from 1 through 359999 (99:59:59). Stopping a session that is already stopped returns that stopped session again, with the elapsed time from the first stop. Remaining time is computed from `startedAt` when a running session is read, and the last partial second stays visible until it has passed. A stop stores elapsed time with rounding, so a one-second session stopped in its last half-second is saved as 1. There is no tick loop.

A client may send its own `id` and `capability` on create (both, or neither). The capability is stored only as a hash. Read and stop of that row require the `Focus-Capability` header as well as the student check. A missing or wrong capability is `404`, the same as an unknown id. A stop that arrives before create is stored in `focus_cancellations` until it expires (ten minutes). Each capability is kept; one is never deleted to make room for another. A later create with that same capability is `409` `cancelled`, and a read is `404`. A different capability on the same id does not cancel the owner's create. New cancellation rows are limited to 100,000 per minute and 2,000 distinct ids. Past either bound the stop is `429` (`rate_limited` or `over_capacity`) and the cancellations already stored stay. Repeating a stop for a capability already stored does not spend the insert budget. Rows started without a capability, including imported history, keep the cookie-only rule. History lists are unchanged and do not include the capability.

## Study week

The Notes page calls two planning routes. Viewer slices are stored for the signed-in student. The document must belong to that student.

`POST /api/notes/study-sessions/heartbeat` with `{ documentId, sliceId, seconds }` upserts one viewer slice. `seconds` is the running total for that `sliceId`. A smaller later total does not replace a larger one. An increase of more than 120 seconds is clamped, and one Europe/Berlin calendar day cannot go above 10 hours. An extra `clientStartedAt` is ignored. The response is `{ id, seconds }` where `id` is the slice id.

`GET /api/notes/study-week?week=current&tz=` returns `{ weekStart, timezone, days, yMax, yStep }`. Each day is `{ date, weekday, viewerHours, lastWeekViewerHours }` for Monday through Sunday in that timezone. `viewerHours` is this week. `lastWeekViewerHours` is the same weekday of the previous calendar week. An unrecognized timezone is `400 { "error": "invalid_query" }`. Yours is the only student whose rows are counted.
