import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { deleteGuest } from "../e2e/guests";
import {
  catalogAppids,
  deleteFakeSteamUsers,
  fakeSteamId,
  publicSnapshot,
  signInAs,
} from "../e2e/steam";
import { getDb } from "@/lib/db";
import { sql } from "drizzle-orm";

/**
 * The README's pictures (`pnpm readme:media`), written to docs/media/:
 *
 * - demo.gif: a stranger picks three games, deals, swipes, flips a card. Recorded as a
 *   video by Playwright, turned into a GIF by ffmpeg (which must be on PATH).
 * - picks.png, deck.png, card-back.png, binder.png: stills from the same visit.
 * - player-card.png, share-image.png: a Gamer Type, for a fake Steam user whose library is
 *   made of real catalog games (as in e2e/gamer-type.spec.ts).
 *
 * Everything it creates in the database is deleted at the end, like the browser tests.
 */

const OUT = "docs/media";
mkdirSync(OUT, { recursive: true });

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const miniCard = (name: string) => new RegExp(`^${escapeRegExp(name)} \\d+ of 10 stars`);

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `${OUT}/${name}.png`, scale: "css" });

/**
 * Wait until every image on screen has loaded, so no still shows a blank card. Off-screen
 * lazy images (the card back's gallery) never load, so they don't count.
 */
async function artLoaded(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.images]
          .filter((img) => {
            const r = img.getBoundingClientRect();
            return (
              r.width > 0 &&
              r.bottom > 0 &&
              r.top < innerHeight &&
              r.right > 0 &&
              r.left < innerWidth
            );
          })
          .every((img) => img.complete),
      ),
    )
    .toBe(true);
}

/** Drag the top card off the table, the way a thumb would. */
async function swipe(page: Page, direction: "left" | "right") {
  const top = page.locator("[data-top] article");
  await expect(top).toHaveCount(1);
  const box = (await top.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + (direction === "right" ? 260 : -260), y - 30, { steps: 18 });
  await page.mouse.up();
  await page.waitForTimeout(900); // the card flies off and the next one settles
  await artLoaded(page);
}

test("a stranger's first minute: picks, deck, card back, binder (and the demo GIF)", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    ...test.info().project.use,
    baseURL,
    recordVideo: { dir: test.info().outputPath("video"), size: { width: 412, height: 839 } },
  });
  const page = await context.newPage();
  const recordingStarted = Date.now();
  let clipStart = 0; // seconds into the video: the GIF skips the page loading
  try {
    await page.goto("/");
    await expect(page.locator("[data-interactive]")).toBeVisible();
    await artLoaded(page);
    clipStart = (Date.now() - recordingStarted) / 1000;
    await page.waitForTimeout(600);

    await page.getByRole("button", { name: miniCard("Terraria") }).click();
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: miniCard("Stardew Valley") }).click();
    await page.waitForTimeout(400);
    await page.getByRole("searchbox", { name: "Search games" }).pressSequentially("hollow knight", {
      delay: 60,
    });
    await page.getByRole("button", { name: miniCard("Hollow Knight") }).click();
    await artLoaded(page);
    await shot(page, "picks");
    await page.waitForTimeout(500);

    await page.getByRole("button", { name: "Deal my deck" }).click();
    await expect(page.locator("[data-top] article")).toHaveCount(1);
    await page.waitForTimeout(1200); // the deal animation
    await artLoaded(page);
    await shot(page, "deck");

    // The card back first: the "First pick" achievement toast would cover it after a Want.
    await swipe(page, "left");
    await page.getByRole("button", { name: "Flip", exact: true }).click();
    await expect(page.getByRole("button", { name: "Flip back" })).toBeVisible();
    await page.waitForTimeout(1200);
    await artLoaded(page);
    await shot(page, "card-back");
    await page.getByRole("button", { name: "Flip back" }).click();
    await page.waitForTimeout(800);

    await swipe(page, "right");
    await swipe(page, "left");
    await swipe(page, "right");
    await page.waitForTimeout(1500); // let the toast show

    await page.getByRole("link", { name: /^Binder: \d+ games?$/ }).click();
    await expect(page.getByRole("heading", { name: "Binder" })).toBeVisible();
    await artLoaded(page);
    await page.waitForTimeout(800);
    await shot(page, "binder");
    await page.waitForLoadState("networkidle"); // every swipe saved before the guest goes
  } finally {
    await deleteGuest(context);
    await context.close(); // writes the video
  }

  // A GIF that loops and stays small: 8 fps, 260 px wide, a palette made for this clip.
  const video = await page.video()!.path();
  execFileSync("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-ss",
    clipStart.toFixed(2),
    "-i",
    video,
    "-vf",
    "fps=8,scale=260:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle",
    "-loop",
    "0",
    `${OUT}/demo.gif`,
  ]);
  rmSync(video, { force: true });
});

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

test("a player card, and its share image", async ({ page, context, baseURL }) => {
  try {
    const strategy = await gamesTagged("Turn-Based Strategy", 12);
    const unplayed = (await catalogAppids()).filter((a) => !strategy.includes(a)).slice(0, 30);
    const owned = [
      ...strategy.map((appid, i) => ({ appid, minutes: (40 - i * 3) * 60 })),
      ...unplayed.map((appid) => ({ appid, minutes: 0 })),
    ];
    await signInAs(context, baseURL!, fakeSteamId(90), publicSnapshot(owned));

    await page.goto("/me");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await artLoaded(page);
    await page.waitForTimeout(1200); // the card's entrance
    await shot(page, "player-card");

    await page.getByRole("button", { name: "Share my card" }).click();
    const link = page.getByRole("textbox", { name: "Your link" });
    await expect(link).toHaveValue(/\/t\/\w+$/);
    const preview = await page.request.get(
      `${new URL(await link.inputValue()).pathname}/opengraph-image`,
    );
    expect(preview.headers()["content-type"]).toBe("image/png");
    const { writeFile } = await import("node:fs/promises");
    await writeFile(`${OUT}/share-image.png`, await preview.body());
  } finally {
    await deleteFakeSteamUsers();
  }
});
