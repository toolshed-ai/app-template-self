/* guard.js -- "gate the data, not the page". Every function that returns or
   changes data starts with:

     const g = await guard(req, "editor");   // or "viewer" / "admin"
     if (g.res) return g.res;                  // 401 / 403, already worded
     ... g.who = { email, name, role, operator }

   The page is public (Free plan); this check is what protects the data. */
const session = require("./session");
const RANK = { viewer: 1, editor: 2, admin: 3 };

async function guard(req, need = "viewer") {
  let w = null;
  try { w = await session.who(req); }
  catch (e) { return { res: { status: 503, jsonBody: { error: "the app can't reach its database right now -- try again in a minute" } } }; }
  if (!w) return { res: { status: 401, jsonBody: { error: "not signed in" } } };
  if ((RANK[w.role] || 0) < (RANK[need] || 1)) return { res: { status: 403, jsonBody: { error: `this needs the ${need} role` } } };
  return { who: w };
}

module.exports = { guard, RANK };
