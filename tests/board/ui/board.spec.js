const { test, expect } = require("playwright/test");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { Client } = require("pg");
const { createClient } = require("redis");

const projectRoot = path.resolve(__dirname, "../../../");
let databaseUrl;
let redisUrl;
let db;
let cache;
let app;
let mailServer;
let baseURL;
let receivedEmails = [];

function requireLocalTestUrl(variable, expectedDatabase) {
  const value = process.env[variable];
  if (!value) throw new Error(`${variable} must point to a dedicated local test service`);
  const parsed = new URL(value);
  if (!["127.0.0.1", "localhost", "::1"].includes(parsed.hostname)) {
    throw new Error(`${variable} must use a loopback host; refusing to touch a non-local service`);
  }
  if (expectedDatabase && parsed.pathname !== `/${expectedDatabase}`) {
    throw new Error(`${variable} must use the dedicated /${expectedDatabase} database`);
  }
  return value;
}

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server.address().port;
}

async function unusedLocalPort() {
  const reservation = net.createServer();
  const port = await listen(reservation);
  await new Promise((resolve, reject) => reservation.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function closeServer(server) {
  if (server?.listening) {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test.beforeAll(async () => {
  databaseUrl = requireLocalTestUrl("TEST_DATABASE_URL", "boardly_test");
  redisUrl = requireLocalTestUrl("TEST_REDIS_URL", "15");

  db = new Client({ connectionString: databaseUrl });
  await db.connect();
  await db.query(fs.readFileSync(path.join(projectRoot, "schema.sql"), "utf8"));
  cache = createClient({ url: redisUrl });
  await cache.connect();
  await db.query("TRUNCATE TABLE cards RESTART IDENTITY");
  await cache.flushDb();

  receivedEmails = [];
  mailServer = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      if (req.method !== "POST" || req.url !== "/email") {
        res.writeHead(404);
        return res.end("Not found");
      }
      try {
        receivedEmails.push({
          headers: req.headers,
          body: JSON.parse(body),
        });
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ Message: "OK" }));
      } catch {
        res.writeHead(400);
        res.end("Invalid JSON");
      }
    });
  });
  const mailPort = await listen(mailServer);
  const appPort = await unusedLocalPort();
  baseURL = `http://127.0.0.1:${appPort}`;

  app = spawn(process.execPath, ["index.js"], {
    cwd: projectRoot,
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      REDIS_URL: redisUrl,
      MAIL_API_URL: `http://127.0.0.1:${mailPort}/email`,
      MAIL_API_KEY: "boardly-local-test-key",
      PORT: String(appPort),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let output = "";
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Boardly server startup timed out. Output: ${output}`)), 15000);
    const onOutput = (chunk) => {
      output += chunk.toString();
      if (output.includes(`listening on ${appPort}`)) {
        clearTimeout(timeout);
        resolve();
      }
    };
    app.stdout.on("data", onOutput);
    app.stderr.on("data", onOutput);
    app.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    app.once("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error(`Boardly server exited before becoming ready (code ${code}). Output: ${output}`));
    });
  });

  const response = await fetch(baseURL);
  if (response.status !== 200) throw new Error(`Boardly home page returned ${response.status}`);
});

test.beforeEach(async () => {
  await db.query("TRUNCATE TABLE cards RESTART IDENTITY");
  await cache.flushDb();
  receivedEmails.length = 0;
});

test.afterEach(async () => {
  await db.query("TRUNCATE TABLE cards RESTART IDENTITY");
  await cache.flushDb();
  receivedEmails.length = 0;
});

test.afterAll(async () => {
  if (app && app.exitCode === null) {
    const exited = new Promise((resolve) => app.once("exit", resolve));
    app.kill("SIGTERM");
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5000))]);
    if (app.exitCode === null) app.kill("SIGKILL");
  }
  await closeServer(mailServer);
  if (cache?.isOpen) await cache.quit();
  if (db?._connected) await db.end();
});

test("AC-1 TC-BOARD-001 displays cards returned by the board list in order", async ({ page }) => {
  await db.query("INSERT INTO cards (title) VALUES ($1), ($2)", ["Planning", "Release notes"]);
  await page.goto(baseURL);

  await expect(page.getByRole("list", { name: "Cards" }).getByRole("listitem")).toHaveText([
    "Planning",
    "Release notes",
  ]);
});

test("AC-2 TC-BOARD-002 adds a titled card and refreshes the displayed list", async ({ page }) => {
  await page.goto(baseURL);
  await page.getByLabel("Card title").fill("Sprint review");
  await page.getByRole("button", { name: "Add card" }).click();

  await expect(page.getByRole("list", { name: "Cards" }).getByRole("listitem")).toHaveText([
    "Sprint review",
  ]);
  await expect(page.getByLabel("Card title")).toHaveValue("");
  const { rows } = await db.query("SELECT title FROM cards ORDER BY id");
  expect(rows).toEqual([{ title: "Sprint review" }]);
});

test("AC-3 TC-BOARD-003 shows the required-title error for an empty title", async ({ page }) => {
  await page.goto(baseURL);
  await page.getByRole("button", { name: "Add card" }).click();

  await expect(page.getByRole("alert")).toHaveText("Title is required");
  const { rows } = await db.query("SELECT id FROM cards");
  expect(rows).toEqual([]);
});

test("AC-4 TC-BOARD-004 shares the first card to the entered email", async ({ page }) => {
  await db.query("INSERT INTO cards (title) VALUES ($1)", ["Board update"]);
  await page.goto(baseURL);
  await page.getByLabel("Email to").fill("recipient@example.test");
  await page.getByRole("button", { name: "Share first card" }).click();

  await expect(page.getByRole("status")).toHaveText("Sent");
  expect(receivedEmails).toHaveLength(1);
  expect(receivedEmails[0].body).toEqual({
    From: "board@example.com",
    To: "recipient@example.test",
    Subject: "A card for you",
    TextBody: "Board update",
  });
  expect(receivedEmails[0].headers["x-postmark-server-token"]).toBe("boardly-local-test-key");
});
