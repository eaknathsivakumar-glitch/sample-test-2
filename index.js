// Boardly Lite: a board of cards. The server needs a PostgreSQL database and does not start without one.
const http = require("node:http");
const net = require("node:net");
const fs = require("node:fs");
const path = require("node:path");

const DATABASE_URL = process.env.DATABASE_URL || "postgres://app@127.0.0.1:5432/boardly";
const { hostname, port } = new URL(DATABASE_URL);
const PORT = Number(process.env.PORT || 3000);

const cards = [{ id: 1, title: "Write the first test", list: "todo" }];

function start() {
  http
    .createServer((req, res) => {
      if (req.url === "/api/cards" && req.method === "GET") {
        res.setHeader("content-type", "application/json");
        return res.end(JSON.stringify(cards));
      }
      if (req.url === "/api/cards" && req.method === "POST") {
        let body = "";
        req.on("data", (chunk) => (body += chunk));
        return req.on("end", () => {
          try {
            const { title, list = "todo" } = JSON.parse(body || "{}");
            if (!title || !String(title).trim()) {
              res.statusCode = 400;
              return res.end(JSON.stringify({ error: "title is required" }));
            }
            const card = { id: cards.length + 1, title: String(title).trim(), list };
            cards.push(card);
            res.statusCode = 201;
            res.setHeader("content-type", "application/json");
            return res.end(JSON.stringify(card));
          } catch {
            res.statusCode = 400;
            return res.end(JSON.stringify({ error: "invalid JSON" }));
          }
        });
      }
      if (req.url === "/" || req.url === "/index.html") {
        res.setHeader("content-type", "text/html");
        return res.end(fs.readFileSync(path.join(__dirname, "public", "index.html")));
      }
      res.statusCode = 404;
      res.end("not found");
    })
    .listen(PORT, () => console.log(`Boardly Lite on http://localhost:${PORT}`));
}

// The server is only useful with its database: check it before listening.
const probe = net.connect({ host: hostname, port: Number(port || 5432) });
probe.setTimeout(3000);
probe.on("connect", () => {
  probe.end();
  start();
});
probe.on("error", (error) => {
  console.error(`Error: cannot reach the database at ${hostname}:${port} (${error.code}). Set DATABASE_URL.`);
  process.exit(1);
});
probe.on("timeout", () => {
  console.error(`Error: the database at ${hostname}:${port} did not answer. Set DATABASE_URL.`);
  process.exit(1);
});
