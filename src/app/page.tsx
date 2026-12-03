import { connection } from "next/server";
import { Suspense } from "react";
import { currentUserId } from "@/app/_lib/session";
import { Deck } from "@/components/deck/Deck";
import { StarterPicks } from "@/components/onboarding/StarterPicks";
import { getDb } from "@/lib/db";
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
    const [choices, picks] = await Promise.all([
      getStarterChoices(),
      userId ? getStarterPicks(userId) : Promise.resolve([]),
    ]);
    return <StarterPicks choices={choices} initialPicks={picks} />;
  }
  const [cards, wantCount, xp] = await Promise.all([
    dealCards({ userId, exclude: [], limit: 10 }),
    userId ? countWantList(db, userId) : Promise.resolve(0),
    userId ? getXp(db, userId) : Promise.resolve(0),
  ]);
  return <Deck initialCards={cards} initialWantCount={wantCount} initialXp={xp} />;
}
