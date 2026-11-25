# Architecture

```
browser ── /index.html (public shell) ── js/access.js ──> /api/why ── not signed in ──> /signin.html
   │                                                                     │
   └── every number ── /api/<thing> ── guard(req, role) ── db.js ── Postgres (own database)
                                          │
                       cookie app_s (HMAC, SECRET_KEY) + people table (invite list)

/signin.html ── Sign in with Microsoft ── /api/auth/microsoft ── Microsoft (this tool's own app) ── /api/auth/microsoft/callback
            └── email link (optional) ── /api/auth/link ── mail.js (Graph) ── /api/auth/go
```

- Static Web Apps **Free** plan; no platform sign-in (`/.auth/*` is switched off).
- The schema in `db/schema.sql` rides along with the API and is applied on the first
  database call after each deploy.
