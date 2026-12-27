# Identity

Student accounts for this process: signup, login, logout, social login, and the current student. Week commands stay in planning. There is no confirmation email.

Accounts and login sessions are stored in SQLite through repository interfaces. A restart keeps them. Passwords are scrypt hashes, never plaintext. The session cookie is named `session`. It is HttpOnly and SameSite=Lax. It is marked Secure when the connection is HTTPS, or when `TRUST_PROXY` is at least 1 and the trusted proxy says the browser used HTTPS. Local HTTP leaves Secure off so a developer can still sign in. The browser calls these routes through the Vite `/api` proxy, so the cookie is same-origin. The database stores the SHA-256 hash of the cookie token, not the token itself.

Routes:

- `POST /api/signup` with `{ username, email, password }` creates a student, sets the cookie, and returns the student (`201`). Confirmation fields are ignored.
- `POST /api/login` with `{ username, password }` sets the cookie and returns the student (`200`).
- `POST /api/logout` clears the cookie.
- `GET /api/me` returns the signed-in student.
- `GET /api/auth/providers` returns `{ google, facebook }` booleans.
- `GET /api/auth/google/start` and `GET /api/auth/facebook/start` begin the authorization-code flow.
- `GET /api/auth/google/callback` and `GET /api/auth/facebook/callback` finish that flow.
- `GET /api/auth/pending` returns the suggested username for a first-time social signup.
- `POST /api/auth/complete` with `{ username }` creates that social account and sets the session cookie.
- `POST /api/forgot-password` with `{ email, locale? }` always returns the same success shape. A matching non-guest account receives a one-time reset link.
- `POST /api/reset-password` with `{ token, password }` sets a new password, marks the email verified, and signs out every session for that account.

Field limits match the account form:

- Username: 3–32 characters, `^[A-Za-z0-9_-]+$`, trimmed. Unique ignoring case.
- Email: at most 254 characters, a normal address, trimmed. Unique ignoring case. The stored address keeps the trimmed casing.
- Signup password: 8–128 characters, not trimmed.
- Login password: nonempty and at most 128 characters, not trimmed. A short password is still accepted at login.
- Login username: nonempty and at most 32 characters, trimmed. The error does not say whether that username exists.

Failures use `{ error, errors, message }`. `errors` maps a field name to a message. `400` and `409` use `error: "invalid"` and the message `Check the highlighted fields.` A taken username is `409` and names the username. A taken email gets the same `201` shape as a new account (id, username, email, and a cookie with the same attributes) and does not say that the email already exists. That cookie is not a session. A failed login is `401` with `error: "invalid"`, an empty `errors` object, and a form message. `GET /api/me` without a session is `401` with `error: "unauthenticated"`.

Social login keeps provider tokens on the server for the length of the callback only. The browser receives the existing session cookie, plus short-lived httpOnly cookies for OAuth state and a pending username choice. Google may link to an existing account when the provider reports the email as verified. Facebook email is not treated as verified, so it does not merge. An unverified email that already belongs to an account fails with a generic login error and does not say that the email exists.

Sign-in and sign-up are rate limited. The defaults are 10 wrong passwords per 15 minutes for one username from one address, 30 wrong passwords per 15 minutes for one username from every address, 50 wrong passwords per 15 minutes from one address, and 20 sign-up attempts per hour from one address. Forgot-password requests are limited to 10 per hour from one address and 5 per hour for one email. The numbers live in `auth-limits.ts`. A correct password clears the count for that username and address. A limited request is `429` with `error: "rate_limited"`, an empty `errors` object, a `Retry-After` header, and a message that does not say whether the username has an account. Counts are stored in `auth_rate_limits` so a restart keeps the lockout. The client address is the socket address unless `TRUST_PROXY` is set.

A password reset token is 32 random bytes. Only its SHA-256 hash is stored, and it expires after 30 minutes. Requesting a reset never says whether the email has an account. Guest accounts cannot reset a password. When `RESEND_API_KEY` and `MAIL_FROM` are set, the link is sent through Resend. In local non-production use, an empty key prints the reset URL to the backend console.
