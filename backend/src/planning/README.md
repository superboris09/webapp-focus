# Planning

This module owns ProposeWeek, AcceptWeek, StartFocusSession, EndFocusSession, and RebalanceWeek.

ProposeWeek, AcceptWeek, and RebalanceWeek are not implemented.

StartFocusSession and EndFocusSession are implemented as an in-memory map in this process. Sessions are not persisted and are lost on restart. Rows will later belong to the logged-in student. There is no auth in this slice. Remaining time is computed from `startedAt` when the session is read. There is no tick loop.
