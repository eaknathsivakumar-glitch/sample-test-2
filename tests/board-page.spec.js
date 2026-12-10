const { test, expect } = require("playwright/test");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const boardHtml = fs.readFileSync(path.join(__dirname, "../public/index.html"), "utf8");
let appUrl;
let server;

test.beforeAll(async () => {
  server = http.createServer((request, response) => {
    if (request.method === "GET" && (request.url === "/" || request.url === "/index.html")) {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(boardHtml);
      return;
    }

    response.writeHead(404);
    response.end("not found");
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  appUrl = `http://127.0.0.1:${server.address().port}/`;
});

test.afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test("AC-1 TC-BOARD-001 renders cards returned by the list API", async ({ page }) => {
  const cards = [
    { id: 1, title: "Write the first test", list: "todo" },
    { id: 2, title: "Review the board", list: "done" },
  ];

  await page.route("**/api/cards", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(cards) }),
  );
  await page.goto(appUrl);

  const cardList = page.getByRole("list", { name: "Cards" });
  await expect(cardList.getByRole("listitem")).toHaveText([
    "Write the first test",
    "Review the board",
  ]);
});

test("AC-2 TC-BOARD-002 adds a card and refreshes the visible list", async ({ page }) => {
  let cards = [{ id: 1, title: "Write the first test", list: "todo" }];
  const newTitle = "Add a regression check";

  await page.route("**/api/cards", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(cards) });
      return;
    }

    const payload = route.request().postDataJSON();
    const card = { id: 2, title: String(payload.title).trim(), list: "todo" };
    cards = [...cards, card];
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(card) });
  });
  await page.goto(appUrl);

  const titleInput = page.getByLabel("Card title");
  await titleInput.fill(newTitle);
  const postResponsePromise = page.waitForResponse(
    (response) => response.url().endsWith("/api/cards") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Add card" }).click();
  const postResponse = await postResponsePromise;

  expect(postResponse.status()).toBe(201);
  expect(postResponse.request().postDataJSON()).toEqual({ title: newTitle });
  await expect(page.getByRole("list", { name: "Cards" }).getByRole("listitem")).toHaveText([
    "Write the first test",
    newTitle,
  ]);
  await expect(titleInput).toHaveValue("");
});

test("AC-3 TC-BOARD-003 shows the API error and does not add a card for an empty title", async ({ page }) => {
  const cards = [{ id: 1, title: "Write the first test", list: "todo" }];

  await page.route("**/api/cards", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(cards) });
      return;
    }

    await route.fulfill({
      status: 400,
      contentType: "application/json",
      body: JSON.stringify({ error: "title is required" }),
    });
  });
  await page.goto(appUrl);

  await page.getByLabel("Card title").fill("");
  const postResponsePromise = page.waitForResponse(
    (response) => response.url().endsWith("/api/cards") && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Add card" }).click();
  const postResponse = await postResponsePromise;

  expect(postResponse.status()).toBe(400);
  expect(postResponse.request().postDataJSON()).toEqual({ title: "" });
  await expect(page.getByRole("alert")).toHaveText(/.+/);
  await expect(page.getByRole("list", { name: "Cards" }).getByRole("listitem")).toHaveText([
    "Write the first test",
  ]);
});
