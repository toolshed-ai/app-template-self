# Instructions for Claude

Read this file at the start of every session on this tool.

## What this tool is

<Fill in: one paragraph -- who uses it, what it does, where its data comes from.>

Built from `toolshed-ai/app-template-self`: a tool that **signs people in itself**
(no marketplace gate). Free Static Web Apps plan, its own Postgres database,
its own invite list.

## How sign-in works (do not break these)

- **Own sign-in.** `staticwebapp.config.app.json` in the repo puts the build in app
  sign-in mode (`.github/build-tool.mjs`). The page shell is public; every piece of
  data comes from `/api/...`, and every API function calls `guard(req, role)` first
  (`api/src/guard.js`). The check workflow refuses a function without it.
- Ways in (`api/src/functions/auth.js`):
  - **Sign in with Microsoft** -- this tool's own multi-tenant app registration
    (`MS_CLIENT_ID` / `MS_CLIENT_SECRET`), made by the marketplace's New Tool builder
    or `scripts/setup-microsoft.ps1`. Any company's work account; the first account a
    person uses is remembered (`people.ms_oid`), an admin can reset it.
  - **One-time email link** -- only when the `NOTIFY_*` mail settings exist (optional).
- Session: one HttpOnly cookie `app_s`, HMAC-signed with `SECRET_KEY` (`api/src/session.js`).
- Who gets in: an active row in `people` (Settings > People), or an email in the site
  setting `OPERATOR_EMAILS` (always admin). Roles: admin > editor > viewer.
- Never put data, names or secrets in `app/`: anyone with the link can read the page files.

## Layout

| Path | What |
|---|---|
| `app/index.html` | The shell: header, sidebar, one empty `view-<name>` panel per screen |
| `app/js/` | `config`, `core`, `access` (who's signed in), `modules` (the sidebar registry), one file per screen, `main` last |
| `app/styles.css` | One stylesheet: toolshed-ai tokens + skin; add a screen's rules in its own section at the end |
| `api/src/functions/` | API endpoints: `auth`, `people`, `settings`, `example` (the pattern) |
| `api/src/` | `db` (Postgres, applies `db/schema.sql` itself), `guard`, `session`, `audit`, `site` |
| `api/integrations/` | One file per outside system (`mail.js` = Graph email) |
| `db/schema.sql` | The whole schema, re-runnable; append new tables at the end |

**Add a module:** an entry in `app/js/modules.js`, a `<div id="view-x">` in
`index.html`, `app/js/x.js` registering `APP.views.x = { show(el) }`, and its API
functions (each starting with `guard`).

## Standing rules

- Explain things in plain English; one step at a time.
- Every page fits one screen: no page scrolling; long lists scroll inside their card.
- Before large changes, summarize the plan in one or two sentences and confirm.
- Never delete files without asking.
- Secrets live only in the site's settings (Azure) and `config/.env` locally
  (gitignored). Add every new setting to `config/.env.example`.
- Push to `main` deploys (`.github/workflows/deploy.yml`). Commit source only.

## Domain rules

<Fill in: rules that must not change without confirming.>

## Project notes

(Claude: add dated decisions and gotchas here.)
