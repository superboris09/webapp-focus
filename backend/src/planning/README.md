# Planning

This module owns ProposeWeek, AcceptWeek, StartFocusSession, EndFocusSession, and RebalanceWeek.

ProposeWeek, AcceptWeek, and RebalanceWeek are not implemented.

StartFocusSession and EndFocusSession are stored in SQLite through a focus-session repository. A restart reloads those rows. A session started for a signed-in student stores that student's id, and that id still matches after a restart because the account is stored too. An existing `backend/data/focus-sessions.json` is imported once, on startup, when `focus_sessions` is empty, and the file is renamed to `focus-sessions.json.imported`.

Each session has `mode`: `work` or `pause`. `pause` is break mode, not a stopped clock. Omitted mode means `work`. An invalid mode is rejected. Start, read, and stop responses include `mode`.

`GET /api/focus-sessions?range=week|month` lists one student's rows. `week` is a rolling 7 days and `month` is a rolling 30 days, measured from `startedAt`. The list is `{ sessions: [{ id, mode, durationSeconds, elapsedSeconds, startedAt, stoppedAt, status }] }`, newest first. A running row has `stoppedAt: null` and `elapsedSeconds` as time so far. A signed-in caller sees only their rows. No cookie returns `{ sessions: [] }` and does not list anonymous sessions. A missing or invalid range is `400`.

A session started with a signed-in student stores that student's id. Reading or stopping an owned session requires that same student; anyone else gets not found. Anonymous sessions stay unattached and can still be started, read, and stopped without a cookie. Duration is a whole number of seconds from 1 through 359999 (99:59:59). Stopping a session that is already stopped returns that stopped session again. Remaining time is computed from `startedAt` when a running session is read. There is no tick loop.

## Study week

The Notes page calls two planning routes. They are not stored in the Notes module. Pomodoro hours are read from the focus-session repository. Viewer slices stay in the planning study-time repository.

`POST /api/notes/study-sessions/heartbeat` with `{ documentId, sliceId, clientStartedAt, seconds }` upserts one viewer slice for the signed-in student. `seconds` is the running total for that `sliceId`; a smaller later total does not replace a larger one. The document must belong to that student. The response is `{ id, seconds }` where `id` is the slice id.

`GET /api/notes/study-week?week=current&tz=` returns `{ weekStart, timezone, days, yMax, yStep }`. Each day is `{ date, weekday, viewerHours, pomodoroWorkHours }` for Monday through Sunday in that timezone. `viewerHours` sums viewer slices. `pomodoroWorkHours` sums `work` focus sessions by `startedAt`. `pause` rows are not included. An unrecognized timezone is `400 { "error": "invalid_query" }`. Yours is the only student whose rows are counted.
