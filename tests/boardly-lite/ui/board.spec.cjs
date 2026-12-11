const { test, expect } = require("playwright/test");

async function mockBoardApi(page, initialCards = []) {
  const cards = [...initialCards];
  const cardSubmissions = [];
  const shares = [];
  let nextId = 100;

  await page.route("**/api/cards**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());

    if (request.method() === "GET" && pathname === "/api/cards") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ cards, views: 1 }),
      });
    }

    if (request.method() === "POST" && pathname === "/api/cards") {
      const payload = request.postDataJSON();
      cardSubmissions.push(payload);

      if (!String(payload.title || "").trim()) {
        return route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({ error: "Title is required" }),
        });
      }

      const saved = { id: nextId++, title: String(payload.title).trim() };
      cards.push(saved);
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(saved),
      });
    }

    const shareMatch = pathname.match(/^\/api\/cards\/(\d+)\/share$/);
    if (request.method() === "POST" && shareMatch) {
      shares.push({ path: pathname, payload: request.postDataJSON() });
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ sent: true }),
      });
    }

    return route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ error: "Not found" }),
    });
  });

  return { cards, cardSubmissions, shares };
}

test("AC-1 TC-BOARDLY-001 shows the cards returned by the list request", async ({ page }) => {
  await mockBoardApi(page, [
    { id: 1, title: "Design home" },
    { id: 2, title: "Review launch plan" },
  ]);

  await page.goto("/");

  const cards = page.getByRole("list", { name: "Cards" });
  await expect(cards.getByRole("listitem")).toHaveText(["Design home", "Review launch plan"]);
});

test("AC-2 TC-BOARDLY-002 adds a titled card and displays it in the list", async ({ page }) => {
  const api = await mockBoardApi(page);
  await page.goto("/");

  await page.getByLabel("Card title").fill("Draft roadmap");
  await page.getByRole("button", { name: "Add card" }).click();

  expect(api.cardSubmissions).toEqual([{ title: "Draft roadmap" }]);
  await expect(page.getByRole("list", { name: "Cards" }).getByRole("listitem")).toHaveText(["Draft roadmap"]);
  await expect(page.getByLabel("Card title")).toHaveValue("");
});

test("AC-3 TC-BOARDLY-003 shows the required-title error for an empty title", async ({ page }) => {
  const api = await mockBoardApi(page);
  await page.goto("/");

  await page.getByRole("button", { name: "Add card" }).click();

  expect(api.cardSubmissions).toEqual([{ title: "" }]);
  await expect(page.getByRole("alert")).toHaveText("Title is required");
  await expect(page.getByRole("list", { name: "Cards" }).getByRole("listitem")).toHaveCount(0);
});

test("AC-4 TC-BOARDLY-004 shares the first card with the entered email", async ({ page }) => {
  const api = await mockBoardApi(page, [
    { id: 42, title: "Sprint plan" },
    { id: 43, title: "Retrospective notes" },
  ]);
  const recipient = "qa-recipient@example.test";
  await page.goto("/");

  await expect(page.getByRole("list", { name: "Cards" }).getByRole("listitem")).toHaveText([
    "Sprint plan",
    "Retrospective notes",
  ]);
  await page.getByLabel("Email to").fill(recipient);
  await page.getByRole("button", { name: "Share first card" }).click();

  expect(api.shares).toEqual([{ path: "/api/cards/42/share", payload: { to: recipient } }]);
  await expect(page.getByRole("status")).toHaveText("Sent");
});
