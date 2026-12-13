import { expect, test, type Page, type Route } from "@playwright/test";
import { audit } from "./axe";
import { deleteGuest } from "./guests";

/**
 * When things go wrong (Milestone 6): the server stops answering mid-deck, or an address
 * leads nowhere. Server Actions are POSTs carrying a Next-Action header, so a test can make
 * them fail by aborting those requests in the browser.
 */

test.afterEach(async ({ context }) => deleteGuest(context));
test.use({ reducedMotion: "reduce" });

const isAction = (route: Route) => Boolean(route.request().headers()["next-action"]);
/** The action that fetches more cards is the one whose arguments carry "exclude". */
const isRefill = (route: Route) =>
  isAction(route) && /"exclude"/.test(route.request().postData() ?? "");

async function topCardName(page: Page): Promise<string> {
  const top = page.locator("[data-top] article");
  await expect(top).toHaveCount(1);
  return (await top.locator("h2").first().textContent())?.trim() ?? "";
}

async function skipToDeck(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Skip, deal me random cards" }).click();
  await expect(page.getByRole("button", { name: "Want", exact: true })).toBeEnabled();
}

test("a swipe the server never saves comes back on top", async ({ page }) => {
  await skipToDeck(page);
  const wanted = await topCardName(page);

  await page.route("**/*", (route) => (isAction(route) ? route.abort() : route.fallback()));
  await page.getByRole("button", { name: "Want", exact: true }).click();

  await expect(page.getByText("Not saved")).toBeVisible();
  await expect.poll(() => topCardName(page)).toBe(wanted);
  await expect(page.getByRole("link", { name: "Binder: 0 games" })).toBeVisible();
});

test("when more cards can't be fetched, the deck says so and can deal again", async ({ page }) => {
  await skipToDeck(page);

  let offline = true;
  await page.route("**/*", (route) =>
    offline && isRefill(route) ? route.abort() : route.fallback(),
  );
  // Pass on all ten cards; each refill along the way fails.
  for (let i = 0; i < 10; i++) {
    const name = await topCardName(page);
    await page.keyboard.press("ArrowLeft");
    await expect
      .poll(() => page.locator("[data-top] article h2").allTextContents())
      .not.toContain(name);
  }

  await expect(page.getByRole("heading", { name: "No answer" })).toBeVisible();
  await audit(page);

  offline = false;
  await page.getByRole("button", { name: "Deal again" }).click();
  await expect(page.getByRole("button", { name: "Want", exact: true })).toBeEnabled();
});

test("an address that isn't a page gets the 404 page", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Not in this deck" })).toBeVisible();
  await audit(page);
});
