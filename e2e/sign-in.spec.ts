import { expect, test, type Page } from "@playwright/test";
import { getDb } from "@/lib/db";
import { dealCards } from "@/lib/deck/deck";
import { findSessionUser } from "@/lib/session/store";
import { audit } from "./axe";
import { deleteGuest } from "./guests";
import {
  catalogAppids,
  createSteamAccount,
  deleteFakeSteamUsers,
  fakeSteamId,
  privateSnapshot,
  publicSnapshot,
  signInAs,
} from "./steam";

/**
 * Milestone 3: signing in through Steam. Steam's own login page can't be automated, so
 * these tests sign in the way the callback does after Steam has vouched (see steam.ts),
 * with a recorded import. The redirect and the refusal of forged logins are tested
 * through the real routes.
 */

test.afterEach(async ({ context }) => {
  await deleteGuest(context);
  await deleteFakeSteamUsers();
});

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const miniCard = (name: string) => new RegExp(`^${escapeRegExp(name)} \\d+ of 10 stars`);

/** A screenshot in this test's results folder, for reviewing how the screens look. */
const snap = (page: Page, name: string) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });

async function topCardName(page: Page): Promise<string> {
  const top = page.locator("[data-top] article");
  await expect(top).toHaveCount(1);
  // The title, not the label cut at ". ": names like "Train No. 7" contain one.
  return (await top.locator("h2").first().textContent())?.trim() ?? "";
}

test("signing in with a public library changes what the deck deals", async ({
  page,
  context,
  baseURL,
}) => {
  // Own every catalog game except 12, and play the first few. Then the deck can only
  // deal those 12, and the starter picks are skipped.
  const keep = await dealCards({ userId: null, exclude: [], limit: 12 });
  const keepIds = new Set(keep.map((card) => card.appid));
  const owned = (await catalogAppids())
    .filter((appid) => !keepIds.has(appid))
    .map((appid, i) => ({ appid, minutes: i < 10 ? 600 - i * 50 : 0 }));
  await signInAs(context, baseURL!, fakeSteamId(1), publicSnapshot(owned));

  await page.goto("/import");
  await expect(page.getByRole("heading", { name: "Library imported" })).toBeVisible();
  await expect(page.getByText("Signed in through Steam as Test Collector")).toBeVisible();
  await expect(
    page.getByText(`${owned.length.toLocaleString("en-US")}`, { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/Your deck now skips the [\d,]+ games you own/)).toBeVisible();
  await audit(page);
  await snap(page, "import-public");

  await page.getByRole("link", { name: "Deal my deck" }).click();
  const keepNames = new Set(keep.map((card) => card.name));
  for (let i = 0; i < 4; i++) {
    const name = await topCardName(page);
    expect(keepNames, `dealt "${name}", which this account owns`).toContain(name);
    await page.getByRole("button", { name: "Pass", exact: true }).click();
    await expect.poll(() => topCardName(page)).not.toBe(name);
  }

  // The HUD shows the account; signing out returns to a first visit.
  await page.getByRole("button", { name: /^Test Collector/ }).click();
  await expect(page.getByText(/^Library checked (just now|\d+ min ago)$/)).toBeVisible();
  await audit(page, "[data-account-menu]"); // the open account menu
  await snap(page, "hud-menu");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: /Pick 3 games/ })).toBeVisible();
  // A first visit can sign in straight away, instead of picking.
  await expect(page.getByRole("link", { name: "Sign in through Steam" })).toHaveAttribute(
    "href",
    "/api/auth/steam",
  );
});

test("guest swipes survive signing in to an existing account", async ({
  page,
  context,
  baseURL,
}) => {
  const [accountGame] = (await dealCards({ userId: null, exclude: [], limit: 1 }))!;
  await createSteamAccount(fakeSteamId(2), [accountGame!.appid]);

  // As a guest on this device: skip the picks, want the top card.
  await page.goto("/");
  await page.getByRole("button", { name: "Skip, deal me random cards" }).click();
  await expect(page.locator("[data-top] article").first()).toBeVisible();
  let wanted = await topCardName(page);
  if (wanted === accountGame!.name) {
    await page.getByRole("button", { name: "Pass", exact: true }).click();
    await expect.poll(() => topCardName(page)).not.toBe(wanted);
    wanted = await topCardName(page);
  }
  // The binder count goes up before the swipe is saved, so wait for the save itself:
  // signing in while it's still in flight would merge a guest that doesn't have it yet.
  const saved = page.waitForResponse(
    (r) =>
      Boolean(r.request().headers()["next-action"]) &&
      (r.request().postData() ?? "").includes('"want"'),
  );
  await page.getByRole("button", { name: "Want", exact: true }).click();
  await saved;
  await expect(page.getByRole("link", { name: "Binder: 1 game" })).toBeVisible();

  const guestToken = (await context.cookies(baseURL)).find((c) => c.name === "wd_session")!.value;
  const { merged } = await signInAs(context, baseURL!, fakeSteamId(2), publicSnapshot([]));
  expect(merged).toBe(true);
  // The guest's session was replaced, not reused.
  expect(await findSessionUser(getDb(), guestToken)).toBeNull();

  await page.goto("/binder");
  await expect(page.getByRole("button", { name: miniCard(wanted) })).toBeVisible();
  await expect(page.getByRole("button", { name: miniCard(accountGame!.name) })).toBeVisible();
});

test("a private profile gets steps to fix it, not an error", async ({ page, context, baseURL }) => {
  await signInAs(context, baseURL!, fakeSteamId(3), privateSnapshot);

  await page.goto("/import");
  await expect(page.getByRole("heading", { level: 1, name: "Nothing imported yet" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your Steam profile is private" })).toBeVisible();
  await expect(page.getByText("Games owned")).toHaveCount(0); // no sheet of zeros
  await expect(page.getByText("Set “My profile” to Public.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Steam privacy settings/ })).toHaveAttribute(
    "href",
    "https://steamcommunity.com/my/edit/settings",
  );
  await expect(page.getByRole("button", { name: "Check again" })).toBeVisible();
  await audit(page);
  await snap(page, "import-private");
});

test.describe("the sign-in routes", () => {
  test("start by sending you to Steam with a one-time state", async ({ page }) => {
    const response = await page.request.get("/api/auth/steam", { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    const steam = new URL(response.headers()["location"]!);
    expect(steam.origin + steam.pathname).toBe("https://steamcommunity.com/openid/login");
    const returnTo = new URL(steam.searchParams.get("openid.return_to")!);
    expect(returnTo.pathname).toBe("/api/auth/steam/callback");
    expect(returnTo.searchParams.get("state")).toMatch(/^[\w-]{20,}$/);
    expect(response.headers()["set-cookie"]).toMatch(/wd_steam_state=.*HttpOnly/i);
  });

  test("refuse a login nobody started here", async ({ page }) => {
    const response = await page.request.get(
      "/api/auth/steam/callback?openid.mode=id_res&openid.claimed_id=x",
      { maxRedirects: 0 },
    );
    expect(response.status()).toBe(307);
    expect(response.headers()["location"]).toMatch(/\/import\?problem=expired$/);
  });

  test("refuse a forged login, because Steam won't vouch for it", async ({ page, baseURL }) => {
    // Start a real login, so the state matches; then forge Steam's answer.
    const start = await page.request.get("/api/auth/steam", { maxRedirects: 0 });
    const returnTo = new URL(start.headers()["location"]!).searchParams.get("openid.return_to")!;
    const identity = "https://steamcommunity.com/openid/id/76561197960435530";
    const forged = new URLSearchParams({
      "openid.ns": "http://specs.openid.net/auth/2.0",
      "openid.mode": "id_res",
      "openid.op_endpoint": "https://steamcommunity.com/openid/login",
      "openid.claimed_id": identity,
      "openid.identity": identity,
      "openid.return_to": returnTo,
      "openid.response_nonce": `${new Date().toISOString().slice(0, 19)}Zforged`,
      "openid.assoc_handle": "1234567890",
      "openid.signed":
        "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle",
      "openid.sig": "Zm9yZ2VkIHNpZ25hdHVyZQ==",
    });
    const callback = new URL(returnTo);
    for (const [key, value] of forged) callback.searchParams.set(key, value);
    expect(callback.origin).toBe(new URL(baseURL!).origin);

    const response = await page.request.get(callback.pathname + callback.search, {
      maxRedirects: 0,
    });
    expect(response.headers()["location"]).toMatch(/\/import\?problem=refused$/);
    expect(response.headers()["set-cookie"] ?? "").not.toMatch(/wd_session=[^;]+/);

    await page.goto("/import?problem=refused");
    await expect(
      page.getByRole("heading", { name: "Steam couldn't confirm that sign-in" }),
    ).toBeVisible();
    await audit(page);
    await snap(page, "import-refused");
  });
});
