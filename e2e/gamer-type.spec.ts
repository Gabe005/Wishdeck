import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { recordSwipe } from "@/lib/deck/swipes";
import { createGuestSession } from "@/lib/session/store";
import { audit } from "./axe";
import { deleteGuest } from "./guests";
import {
  catalogAppids,
  deleteFakeSteamUsers,
  fakeSteamId,
  publicSnapshot,
  signInAs,
} from "./steam";

/**
 * Milestone 5: the Gamer Type player card, its provisional version for guests, and the
 * share link. Libraries come from real catalog games, so the type is picked from real tags.
 */

test.afterEach(async ({ context }) => {
  await deleteGuest(context);
  await deleteFakeSteamUsers();
});

/** A screenshot in this test's results folder, for reviewing how the screens look. */
const snap = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });

/** Listed games with `tag` among their top 7 tags, best-known first. */
async function gamesTagged(tag: string, limit: number): Promise<number[]> {
  const { rows } = await getDb().execute<{ appid: number }>(sql`
    select g.appid from games g
    where g.delisted_at is null and exists (
      select 1 from (
        select t.name from game_tags gt join tags t on t.id = gt.tag_id
        where gt.appid = g.appid order by gt.weight desc limit 7
      ) top where top.name = ${tag}
    )
    order by g.popularity_rank nulls last
    limit ${limit}
  `);
  return rows.map((r) => r.appid);
}

/** A guest with a session cookie, made straight in the database (as a first swipe would). */
async function becomeGuest(context: BrowserContext, baseURL: string): Promise<string> {
  const session = await createGuestSession(getDb());
  await context.addCookies([
    {
      name: "wd_session",
      value: session.token,
      url: baseURL,
      httpOnly: true,
      sameSite: "Lax",
      expires: Math.floor(session.expiresAt.getTime() / 1000),
    },
  ]);
  return session.userId;
}

test("a first visit has no type yet, and says how to get one", async ({ page }) => {
  await page.goto("/me");
  await expect(page.getByRole("heading", { name: "No Gamer Type yet" })).toBeVisible();
  await expect(page.getByText("Swipe 30 more cards for a provisional type")).toBeVisible();
  await expect(
    page.getByRole("progressbar", { name: "Swipes towards a Gamer Type" }),
  ).toHaveAttribute("aria-valuenow", "0");
  await expect(page.getByRole("link", { name: "Sign in through Steam" })).toBeVisible();
  await audit(page);
  await snap(page, "no-type-yet");
});

test("30 swipes give a guest a provisional type, which can't be shared", async ({
  page,
  context,
  baseURL,
}) => {
  const userId = await becomeGuest(context, baseURL!);
  const horror = await gamesTagged("Horror", 10);
  const others = (await catalogAppids()).filter((a) => !horror.includes(a)).slice(0, 20);
  const db = getDb();
  for (const appid of horror) await recordSwipe(db, userId, appid, "want");
  for (const appid of others) await recordSwipe(db, userId, appid, "pass");

  await page.goto("/me");
  await expect(page.getByText("Your provisional Gamer Type")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The Horror Connoisseur");
  await expect(page.getByText(/of your right swipes went to horror/)).toBeVisible();
  await expect(page.getByText(/^Provisional/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "From 30 swipes" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Share my card" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sign in through Steam" })).toBeVisible();
  await audit(page);
  await snap(page, "provisional");
});

test("a Steam library makes a card you can share, and take down", async ({
  page,
  context,
  baseURL,
  browser,
}) => {
  // 12 turn-based strategy games with most of the hours, and a pile never played.
  const strategy = await gamesTagged("Turn-Based Strategy", 12);
  const unplayed = (await catalogAppids()).filter((a) => !strategy.includes(a)).slice(0, 30);
  const owned = [
    ...strategy.map((appid, i) => ({ appid, minutes: (40 - i * 3) * 60 })),
    ...unplayed.map((appid) => ({ appid, minutes: 0 })),
  ];
  await signInAs(context, baseURL!, fakeSteamId(5), publicSnapshot(owned));

  // The level chip in the deck's HUD opens the player card.
  await page.goto("/");
  await page.getByRole("link", { name: /your player card$/ }).click();
  await expect(page).toHaveURL(/\/me$/);

  await expect(page.getByText("Your Gamer Type", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The Tactician");
  await expect(page.getByText("Backlog Dragon")).toBeVisible(); // 30 of 42 games unplayed
  await expect(page.getByText("hours played")).toBeVisible();
  await page.getByText("How this was worked out").click();
  await expect(page.getByRole("meter", { name: /^The Tactician: 100 of 100$/ })).toBeVisible();
  await audit(page);
  await snap(page, "library-card");

  await page.getByRole("button", { name: "Share my card" }).click();
  const link = page.getByRole("textbox", { name: "Your link" });
  await expect(link).toHaveValue(/\/t\/[a-hjkmnp-z2-9]{10}$/);
  const path = new URL(await link.inputValue()).pathname;
  await snap(page, "sharing");

  // Someone else opens the link: no cookie, no account.
  const stranger = await browser.newContext({ baseURL });
  const theirs = await stranger.newPage();
  await theirs.goto(path);
  await expect(theirs.getByText("Test Collector's Gamer Type", { exact: true })).toBeVisible();
  await expect(theirs.getByRole("heading", { level: 1 })).toHaveText("The Tactician");
  await expect(theirs.getByRole("link", { name: "Deal me in" })).toBeVisible();
  await expect(theirs.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await audit(theirs);
  await snap(theirs, "shared");

  // Its link preview is a PNG of the card.
  const ogImage = await theirs.locator('meta[property="og:image"]').getAttribute("content");
  const preview = await theirs.request.get(new URL(ogImage!).pathname);
  expect(preview.status()).toBe(200);
  expect(preview.headers()["content-type"]).toBe("image/png");
  await test.info().attach("share-image", { body: await preview.body(), contentType: "image/png" });
  const { writeFile } = await import("node:fs/promises");
  await writeFile(test.info().outputPath("share-image.png"), await preview.body());

  // Taking it down: the stranger's link stops working, with no trace it existed.
  await page.getByRole("button", { name: "Stop sharing" }).click();
  await expect(page.getByRole("status")).toHaveText(/Stopped sharing/);
  await expect(page.getByRole("button", { name: "Share my card" })).toBeVisible();
  await theirs.reload();
  await expect(theirs.getByRole("heading", { name: "This card isn’t shared" })).toBeVisible();
  await stranger.close();
});
