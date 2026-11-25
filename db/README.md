# db/

This tool keeps its own Postgres database: the invite list, sign-in links,
change log and settings live there, plus whatever the tool adds.

- `schema.sql` -- the whole schema, re-runnable. The API applies it by itself on
  its first database call after each deploy. Add new tables and columns at the
  end with `IF NOT EXISTS`; never edit what is already there.
- The database, its login and the site setting `PG_CONNECTION_STRING` (plus
  `SECRET_KEY`) are made by the marketplace's `tool-database.ps1`. Until it has
  run, the app answers "the database is not set up yet" and nobody can sign in.
