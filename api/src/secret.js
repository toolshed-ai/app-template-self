/* secret.js -- random tokens and one-way hashes (sign-in links). */
const crypto = require("node:crypto");
const token = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");
const hash = t => crypto.createHash("sha256").update(String(t)).digest("hex");
module.exports = { token, hash };
