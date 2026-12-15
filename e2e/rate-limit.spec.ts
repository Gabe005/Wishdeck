import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { inArray } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { rateLimits } from "@/lib/db/schema";
import { RULES, windowStart, type Bucket, type Subject } from "@/lib/rate-limit/rules";
import { hashKey } from "@/lib/rate-limit/store";
import { findSessionUser } from "@/lib/session/store";
import { audit, settled } from "./axe";
import { deleteGuest } from "./guests";

/**
 * Rate limits (ADR 0038). Reaching a limit for real would take a minute of hammering, so
 * each test fills the counter in the database to its limit; the next hit is then over it.
 * Address-based limits use a made-up address from the documentation range (RFC 5737),
 * sent as x-forwarded-for, which the dev server passes through as Vercel's edge would.
 */

const keys: string[] = [];

test.use({ reducedMotion: "reduce" });
test.afterEach(async ({ context }) => {
  if (keys.length) await getDb().delete(rateLimits).where(inArray(rateLimits.key, keys));
  keys.length = 0;
  await deleteGuest(context);
});

/** Put `subject` at the limit for `bucket` in the current window. */
async function fillToLimit(bucket: Bucket, subject: Subject) {
  const key = hashKey(bucket, subject);
  keys.push(key);
  const rule = RULES[bucket];
  const row = {
    key,
    windowStart: windowStart(new Date(), rule.windowSeconds),
    hits: rule.limit,
  };
  await getDb()
    .insert(rateLimits)
    .values(row)
    .onConflictDoUpdate({ target: rateLimits.key, set: row });
}

async function guestId(context: BrowserContext): Promise<string> {
  const cookie = (await context.cookies()).find((c) => c.name === "wd_session");
  const userId = cookie && (await findSessionUser(getDb(), cookie.value));
  if (!userId) throw new Error("no guest session");
  return userId;
}

async function topCardName(page: Page): Promise<string> {
  const top = page.locator("[data-top] article");
  await expect(top).toHaveCount(1);
  return (await top.locator("h2").first().textContent())?.trim() ?? "";
}

/** A different documentation address for each test, so runs never share a counter. */
const testIp = () => `203.0.113.${1 + Math.floor(Math.random() * 254)}`;

test("a swipe over the limit says slow down and the card comes back", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Skip, deal me random cards" }).click();
  await expect(page.getByRole("button", { name: "Want", exact: true })).toBeEnabled();
  // Window edges: start with most of a minute left, so the counter can't reset mid-test.
  if (new Date().getSeconds() > 45)
    await page.waitForTimeout((61 - new Date().getSeconds()) * 1000);
  await fillToLimit("swipe", { userId: await guestId(context) });

  const wanted = await topCardName(page);
  await page.getByRole("button", { name: "Want", exact: true }).click();

  await expect(page.getByText("Slow down", { exact: true })).toBeVisible();
  await expect.poll(() => topCardName(page)).toBe(wanted);
  await expect(page.getByRole("link", { name: "Binder: 0 games" })).toBeVisible();
  await settled(page, "[data-top] article"); // the card has finished coming back
  // The "+3 XP" float from the want fades out over 0.9s; half faded, axe measures it
  // as low contrast (seen in CI on the phone).
  await page.waitForFunction(() =>
    [...document.querySelectorAll("[data-xp-float]")].every(
      (float) => getComputedStyle(float).opacity === "0",
    ),
  );
  await audit(page);
});

test("too many sign-ins from one address get a plain message", async ({ page }) => {
  const ip = testIp();
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await fillToLimit("signin", { ip });

  await page.goto("/api/auth/steam");

  await expect(page).toHaveURL(/\/import\?problem=too_many$/);
  await expect(page.getByRole("heading", { name: "Too many sign-ins at once" })).toBeVisible();
  await audit(page);
});

test("the API answers 429 with Retry-After over the limit", async ({ request }) => {
  const ip = testIp();
  await fillToLimit("health", { ip });

  const response = await request.get("/api/health", { headers: { "x-forwarded-for": ip } });

  expect(response.status()).toBe(429);
  expect(Number(response.headers()["retry-after"])).toBeGreaterThan(0);
  expect(await response.json()).toMatchObject({ slowDown: true });
});
