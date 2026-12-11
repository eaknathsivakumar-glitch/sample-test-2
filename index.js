// Boardly Lite: a board of cards. Needs PostgreSQL and Redis; sharing a card sends an email through a mail provider.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { Client } = require("pg");
const { createClient } = require("redis");

const { DATABASE_URL, REDIS_URL, MAIL_API_URL = "https://api.postmarkapp.com/email", MAIL_API_KEY, PORT = 3000 } = process.env;
if (!DATABASE_URL || !REDIS_URL) { console.error("DATABASE_URL and REDIS_URL are required"); process.exit(1); }

const db = new Client({ connectionString: DATABASE_URL });
const cache = createClient({ url: REDIS_URL });

const json = (res, status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
const body = (req) => new Promise((done) => { let text = ""; req.on("data", (part) => (text += part)); req.on("end", () => { try { done(JSON.parse(text || "{}")); } catch { done({}); } }); });

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/") { res.writeHead(200, { "content-type": "text/html" }); return res.end(fs.readFileSync(path.join(__dirname, "public/index.html"))); }
    if (req.method === "GET" && req.url === "/api/cards") {
      const views = await cache.incr("board:views");
      const { rows } = await db.query("SELECT id, title FROM cards ORDER BY id");
      return json(res, 200, { cards: rows, views });
    }
    if (req.method === "POST" && req.url === "/api/cards") {
      const title = String((await body(req)).title || "").trim();
      if (!title) return json(res, 400, { error: "Title is required" });
      const { rows } = await db.query("INSERT INTO cards (title) VALUES ($1) RETURNING id, title", [title]);
      return json(res, 201, rows[0]);
    }
    const share = req.method === "POST" && req.url.match(/^\/api\/cards\/(\d+)\/share$/);
    if (share) {
      const to = String((await body(req)).to || "").trim();
      if (!to.includes("@")) return json(res, 400, { error: "A valid email is required" });
      const { rows } = await db.query("SELECT title FROM cards WHERE id = $1", [share[1]]);
      if (!rows[0]) return json(res, 404, { error: "Card not found" });
      const answer = await fetch(MAIL_API_URL, { method: "POST", headers: { "content-type": "application/json", "x-postmark-server-token": MAIL_API_KEY || "" }, body: JSON.stringify({ From: "board@example.com", To: to, Subject: "A card for you", TextBody: rows[0].title }) });
      return answer.ok ? json(res, 200, { sent: true }) : json(res, 502, { error: "The email could not be sent" });
    }
    json(res, 404, { error: "Not found" });
  } catch (error) { console.error(error.message); json(res, 500, { error: "Something went wrong" }); }
});

(async () => { await db.connect(); await cache.connect(); server.listen(PORT, () => console.log("listening on " + PORT)); })()
  .catch((error) => { console.error("could not start: " + error.message); process.exit(1); });
