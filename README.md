# <Tool name>

**What it is:** <one paragraph in plain English>

Built from the **own sign-in** tool template (`toolshed-ai/app-template-self`):
people sign in with their Microsoft work account (or a one-time email link, if
email is set up), and an admin decides who gets in on **Settings > People**.

## How it was made

The marketplace's **New Tool** tile (template "app-template-self") makes everything:
the repo, the site (Free plan), this tool's own Microsoft app, its settings, and the
first deploy. One step is still by hand -- the database:

- Run the marketplace's `tool-database.ps1` for this tool (it makes the database and
  sets `PG_CONNECTION_STRING`). Until then the app says "the database is not set up yet".

The person who asked for the tool is an operator (`OPERATOR_EMAILS`): they always get
in as admin, and invite everyone else.

## How to run it

- Push to `main` deploys (GitHub Actions, `deploy.yml`).
- Optional email (sign-in links and invite emails):
  `scripts\setup-microsoft.ps1 -Site <site> -Rg <group> -Name "<Tool name>" -From noreply-tool@yourcompany.com`
- Every setting the API reads: `config/.env.example`.
