import { expect, test, type Page } from "@playwright/test";
import { deleteGuest } from "./guests";

/**
 * The Milestone 6 goal (ADR 0036): a stranger gets from the link to swiping in under 10
 * seconds on a phone over 4G.
 *
 * The phone is emulated with Lighthouse's mobile profile: "Slow 4G" (150 ms round trips,
 * 1.6 Mbit/s down, 750 kbit/s up) and a CPU four times slower than this machine's. The
 * clock counts what the visitor waits for, not how long they take to choose:
 *
 *   1. the link opens, until the starter picks can be tapped: their art has loaded and the
 *      page's JavaScript is running (before that, a tap on a card does nothing);
 *   2. "Deal my deck" is pressed, until the top card can be swiped (its art has loaded).
 *
 * It also reports how much of each stretch was spent waiting on our server (the page
 * request, then the deal request, from sending to the last byte). Run from far away, that
 * part is mostly database round trips: Vercel sits next to the database, a home PC doesn't.
 *
 * Only a production build gives a fair number (the dev server compiles pages on first
 * visit), so this runs only against one: `pnpm e2e:speed`.
 */

const SLOW_4G = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
};
const CPU_SLOWDOWN = 4;
const BUDGET_MS = 10_000;

test.afterEach(async ({ context }) => deleteGuest(context));

/** Every image in the locator has finished loading. */
async function artLoaded(page: Page, selector: string) {
  await expect
    .poll(
      () =>
        page
          .locator(selector)
          .evaluateAll(
            (imgs) =>
              imgs.length > 0 &&
              imgs.every(
                (img) => img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0,
              ),
          ),
      { intervals: [50], timeout: 30_000 },
    )
    .toBe(true);
}

test("a stranger is swiping in under 10 seconds on a phone over 4G", async ({ page }, info) => {
  test.skip(info.project.name !== "phone", "a phone test");
  test.skip(!process.env.E2E_PRODUCTION, "times a production build only: run pnpm e2e:speed");

  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", SLOW_4G);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });

  // Our server's share: the page itself and the Server Action that deals.
  const serverMs = { picks: 0, deck: 0 };
  let stretch: keyof typeof serverMs = "picks";
  page.on("requestfinished", (request) => {
    const ours = request.resourceType() === "document" || request.headers()["next-action"];
    if (!ours) return;
    const { requestStart, responseEnd } = request.timing();
    serverMs[stretch] += Math.round(responseEnd - requestStart);
  });

  // 1. Open the link, until the first row of starter picks can be tapped.
  let started = Date.now();
  await page.goto("/", { waitUntil: "commit" });
  const choices = page.locator("ul li button[aria-pressed]");
  await expect(page.locator("[data-interactive]")).toBeVisible({ timeout: 30_000 });
  await artLoaded(page, "ul li:nth-child(-n+3) button[aria-pressed] img");
  const toPicks = Date.now() - started;

  // The visitor's choosing isn't timed.
  for (let i = 0; i < 3; i++) await choices.nth(i).click();

  // 2. Deal, until the top card can be swiped.
  stretch = "deck";
  started = Date.now();
  await page.getByRole("button", { name: "Deal my deck" }).click();
  await expect(page.getByRole("button", { name: "Want", exact: true })).toBeEnabled({
    timeout: 30_000,
  });
  await artLoaded(page, "[data-top] article img >> nth=0");
  const toDeck = Date.now() - started;

  const total = toPicks + toDeck;
  const line =
    `link → picks ${toPicks} ms (server ${serverMs.picks}), ` +
    `deal → swipeable ${toDeck} ms (server ${serverMs.deck}), total ${total} ms`;
  console.log(`[speed] ${line}`);
  info.annotations.push({ type: "speed", description: line });
  expect(total, line).toBeLessThan(BUDGET_MS);
});
