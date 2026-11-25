/* audit.js -- the change log. Never throws: a log failure must not undo work. */
const { q } = require("./db");
async function log(email, action, detail = {}, client) {
  const sql = "INSERT INTO audit (email, action, detail) VALUES ($1, $2, $3)";
  try { await (client ? client.query(sql, [email || "", action, JSON.stringify(detail)]) : q(sql, [email || "", action, JSON.stringify(detail)])); }
  catch (_) {}
}
module.exports = { log };
