const { test, expect } = require("playwright/test");

const baseURL = process.env.BASE_URL || "http://127.0.0.1:4173";

test("AC-1 TC-BOARD-001 renders the cards returned by the board list", async ({ page }) => {
  const cards = [
    { id: 1, title: "Write the first test", list: "todo" },
    { id: 2, title: "Plan release", list: "todo" },
  ];

  await page.route("**/api/cards", async (route) => {
    expect(route.request().method()).toBe("GET");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(cards),
    });
  });

  await page.goto(baseURL);

  await expect(page.getByRole("list", { name: "Cards" }).getByRole("listitem")).toHaveText([
    "Write the first test",
    "Plan release",
  ]);
});

test("AC-2 TC-BOARD-002 adds a card and refreshes the visible list", async ({ page }) => {
  const cards = [{ id: 1, title: "Write the first test", list: "todo" }];
  let submittedTitle;

  await page.route("**/api/cards", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(cards),
      });
      return;
    }

    expect(route.request().method()).toBe("POST");
    submittedTitle = route.request().postDataJSON().title;
    const card = { id: 2, title: submittedTitle.trim(), list: "todo" };
    cards.push(card);
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(card) });
  });

  await page.goto(baseURL);
  await expect(page.getByRole("list", { name: "Cards" }).getByRole("listitem")).toHaveText([
    "Write the first test",
  ]);

  await page.getByLabel("Card title").fill("Review acceptance criteria");
  await page.getByRole("button", { name: "Add card" }).click();

  const cardItems = page.getByRole("list", { name: "Cards" }).getByRole("listitem");
  await expect(cardItems).toHaveText(["Write the first test", "Review acceptance criteria"]);
  await expect(page.getByLabel("Card title")).toHaveValue("");
  expect(submittedTitle).toBe("Review acceptance criteria");
});

test("AC-3 TC-BOARD-003 shows the validation error for an empty title", async ({ page }) => {
  const cards = [{ id: 1, title: "Write the first test", list: "todo" }];
  let submittedTitle;

  await page.route("**/api/cards", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(cards),
      });
      return;
    }

    expect(route.request().method()).toBe("POST");
    submittedTitle = route.request().postDataJSON().title;
    await route.fulfill({
      status: 400,
      contentType: "application/json",
      body: JSON.stringify({ error: "title is required" }),
    });
  });

  await page.goto(baseURL);
  await page.getByLabel("Card title").fill("");
  await page.getByRole("button", { name: "Add card" }).click();

  await expect(page.getByRole("alert")).toHaveText("title is required");
  expect(submittedTitle).toBe("");
  await expect(page.getByRole("list", { name: "Cards" }).getByRole("listitem")).toHaveText([
    "Write the first test",
  ]);
});
