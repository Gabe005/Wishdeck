import { after, connection } from "next/server";
import { Suspense } from "react";
import { currentUserId } from "@/app/_lib/session";
import { Deck } from "@/components/deck/Deck";
import { StarterPicks } from "@/components/onboarding/StarterPicks";
import {
  claimStaleImport,
  getSteamAccount,
  importFromSteam,
  importIsStale,
} from "@/lib/account/import";
import { getDb } from "@/lib/db";
import { getServerEnv } from "@/lib/env";
import { dealCards } from "@/lib/deck/deck";
import { countWantList } from "@/lib/deck/swipes";
import { getStarterChoices, getStarterPicks, needsOnboarding } from "@/lib/onboarding/starter";
import { getXp } from "@/lib/progression/store";
import styles from "./page.module.css";

/**
 * The swipe deck. The page shell is prerendered; the cards (which depend on who's visiting)
 * stream in at request time. A first-time visitor gets the starter picks instead (ADR 0023).
 * (The database health check lives at /api/health.)
 */
export default function Home() {
  return (
    <main className={styles.page}>
      <Suspense fallback={<p className={styles.loading}>Shuffling the deck…</p>}>
        <DealtDeck />
      </Suspense>
    </main>
  );
}

async function DealtDeck() {
  await connection();
  const userId = await currentUserId();
  const db = getDb();
  if (await needsOnboarding(db, userId)) {
    const [choices, picks, account] = await Promise.all([
      getStarterChoices(),
      userId ? getStarterPicks(userId) : Promise.resolve([]),
      getSteamAccount(db, userId),
    ]);
    return <StarterPicks choices={choices} initialPicks={picks} account={account} />;
  }
  const [cards, wantCount, xp, account] = await Promise.all([
    dealCards({ userId, exclude: [], limit: 10 }),
    userId ? countWantList(db, userId) : Promise.resolve(0),
    userId ? getXp(db, userId) : Promise.resolve(0),
    getSteamAccount(db, userId),
  ]);
  if (userId && account) refreshWhenStale(userId, account.importedAt);
  return (
    <Deck initialCards={cards} initialWantCount={wantCount} initialXp={xp} account={account} />
  );
}

/**
 * Re-import from Steam once the last import is a day old (ADR 0027), after the page has
 * been sent: the visitor never waits for it, and the next deal uses the fresh library.
 */
function refreshWhenStale(userId: string, importedAt: string | null) {
  const apiKey = getServerEnv().STEAM_API_KEY;
  if (!apiKey || !importIsStale(importedAt ? new Date(importedAt) : null)) return;
  after(async () => {
    const db = getDb();
    if (!(await claimStaleImport(db, userId))) return; // another request got there first
    await importFromSteam(db, userId, apiKey).catch((error: unknown) => {
      console.warn(
        `Background Steam import failed: ${error instanceof Error ? error.message : error}`,
      );
    });
  });
}
