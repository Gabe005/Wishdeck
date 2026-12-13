import { expect, test } from "@playwright/test";
import { audit, settled } from "./axe";
import { deleteGuest } from "./guests";

test.afterEach(async ({ context }) => deleteGuest(context));

test("starter picks", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /pick 3 games/i })).toBeVisible();
  await audit(page);
});

test("empty binder", async ({ page }) => {
  await page.goto("/binder");
  await expect(page.getByText("No cards yet")).toBeVisible();
  await audit(page);
});

test("design specimen", async ({ page }) => {
  await page.goto("/design");
  await expect(page.locator("article").first()).toBeVisible();
  await audit(page);
});

test("deck and the card back", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /skip/i }).click();
  await expect(page.locator("[data-top] article")).toBeVisible();
  await settled(page, "[data-top] article"); // dealt and done fading in
  await audit(page);

  await page.getByRole("button", { name: "Flip", exact: true }).click();
  await expect(page.getByRole("button", { name: "Flip back" })).toBeVisible();
  // Scan once the flip has finished: mid-flip the card is half transparent, and axe would
  // measure that as low contrast.
  await page.waitForFunction(() => {
    const dialog = document.querySelector('[role="dialog"]');
    const card = dialog?.firstElementChild;
    return (
      !!dialog &&
      !!card &&
      getComputedStyle(dialog).opacity === "1" &&
      getComputedStyle(card).opacity === "1" &&
      ["none", "matrix(1, 0, 0, 1, 0, 0)"].includes(getComputedStyle(card).transform)
    );
  });
  await audit(page);
});
