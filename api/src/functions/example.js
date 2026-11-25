/* example.js -- the pattern every data function follows. Replace or delete.
     GET /api/example   (anyone signed in)
   1. guard() first: no session or too low a role -> 401 / 403, nothing read.
   2. Then the database (api/src/db.js), only through q() with $1 parameters. */
const { app } = require("@azure/functions");
const { q } = require("../db");
const { guard } = require("../guard");

app.http("example", { methods: ["GET"], authLevel: "anonymous", route: "example", handler: async (req) => {
  const g = await guard(req, "viewer"); if (g.res) return g.res;
  const r = (await q(`SELECT (SELECT count(*) FROM people WHERE active)::int AS people,
                             (SELECT count(*) FROM audit WHERE at > now() - interval '7 days')::int AS changes`)).rows[0];
  return { status: 200, headers: { "cache-control": "no-store" },
           jsonBody: { hello: g.who.name || g.who.email, role: g.who.role, people: r.people, changes: r.changes } };
} });
