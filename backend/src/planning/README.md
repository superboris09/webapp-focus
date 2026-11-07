# Planning

This module owns ProposeWeek, AcceptWeek, StartFocusSession, EndFocusSession, and RebalanceWeek.

ProposeWeek, AcceptWeek, and RebalanceWeek are not implemented.

StartFocusSession and EndFocusSession are an in-memory map in this process. Sessions are not persisted and are lost on restart. A session started with a signed-in student stores that student's id. Reading or stopping an owned session requires that same student; anyone else gets not found. Anonymous sessions stay unattached and can still be started, read, and stopped without a cookie. Duration is a whole number of seconds from 1 through 359999 (99:59:59). Stopping a session that is already stopped returns that stopped session again. Remaining time is computed from `startedAt` when a running session is read. There is no tick loop.
