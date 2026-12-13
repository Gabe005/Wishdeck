import { expect, test, type Page } from "@playwright/test";
import { audit } from "./axe";
import { deleteGuest } from "./guests";

/** The main flow: pick 3 games, swipe, and find the wanted game in the binder. */

test.afterEach(async ({ context }) => deleteGuest(context));

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A mini card's button, named by its content: "Terraria 10 of 10 stars Common $9.99". */
const miniCard = (name: string) => new RegExp(`^${escapeRegExp(name)} \\d+ of 10 stars`);

/**
 * The name of the card on top of the deck. While a swiped card flies away it still says
 * it's on top, so this waits until exactly one card does.
 */
async function topCardName(page: Page): Promise<string> {
  const top = page.locator("[data-top] article");
  await expect(top).toHaveCount(1);
  // The title, not the label cut at ". ": names like "Train No. 7" contain one.
  return (await top.locator("h2").first().textContent())?.trim() ?? "";
}

async function pickStarters(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: miniCard("Terraria") }).click();
  await page.getByRole("button", { name: miniCard("Stardew Valley") }).click();
  // The third comes from search, to cover it.
  await page.getByRole("searchbox", { name: "Search games" }).fill("hollow knight");
  await page.getByRole("button", { name: miniCard("Hollow Knight") }).click();
  await page.getByRole("button", { name: "Deal my deck" }).click();
  await expect(page.locator("[data-top] article").first()).toBeVisible();
}

test("pick 3 games, want the top card, find it in the binder", async ({ page }) => {
  await pickStarters(page);
  const wanted = await topCardName(page);
  // The recommender prints why it dealt the card (ADR 0033).
  await expect(page.locator("[data-top] article")).toContainText(
    /Because you like|Hidden gem for fans of|Something different:/,
  );

  await page.getByRole("button", { name: "Want", exact: true }).click();
  const binderLink = page.getByRole("link", { name: "Binder: 1 game" });
  await expect(binderLink).toBeVisible();
  // The next card is a different game.
  await expect.poll(() => topCardName(page)).not.toBe(wanted);

  await binderLink.click();
  await expect(page.getByRole("heading", { name: "Binder" })).toBeVisible();
  await expect(page.getByRole("button", { name: miniCard(wanted) })).toBeVisible();
  await audit(page); // the binder with a card in it
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the keyboard alone can pass, undo and want", async ({ page }) => {
    await pickStarters(page);
    const first = await topCardName(page);

    await page.keyboard.press("ArrowLeft"); // pass
    await expect.poll(() => topCardName(page)).not.toBe(first);

    await page.keyboard.press("z"); // undo brings the passed card back
    await expect.poll(() => topCardName(page)).toBe(first);

    await page.keyboard.press("ArrowRight"); // want
    await expect(page.getByRole("link", { name: "Binder: 1 game" })).toBeVisible();
    // Let the swipe finish saving: deleting the guest under it fails the insert.
    await page.waitForLoadState("networkidle");
  });
});
