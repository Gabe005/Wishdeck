import { connection } from "next/server";
import { Suspense } from "react";
import { currentUserId } from "@/app/_lib/session";
import { Deck } from "@/components/deck/Deck";
import { getDb } from "@/lib/db";
import { dealCards } from "@/lib/deck/deck";
import { countWantList } from "@/lib/deck/swipes";
import { getXp } from "@/lib/progression/store";
import styles from "./page.module.css";

/**
 * The swipe deck. The page shell is prerendered; the cards (which depend on who's visiting)
 * stream in at request time. (The database health check lives at /api/health.)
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
  const [cards, wantCount, xp] = await Promise.all([
    dealCards({ userId, exclude: [], limit: 10 }),
    userId ? countWantList(db, userId) : Promise.resolve(0),
    userId ? getXp(db, userId) : Promise.resolve(0),
  ]);
  return <Deck initialCards={cards} initialWantCount={wantCount} initialXp={xp} />;
}
