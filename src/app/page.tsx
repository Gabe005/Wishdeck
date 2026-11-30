import { connection } from "next/server";
import { Suspense } from "react";
import { currentUserId } from "@/app/_lib/session";
import { Deck } from "@/components/deck/Deck";
import { dealCards } from "@/lib/deck/deck";
import styles from "./page.module.css";

/**
 * The swipe deck. The page shell is prerendered; the cards (which depend on who's visiting)
 * stream in at request time. (The database health check lives at /api/health.)
 */
export default function Home() {
  return (
    <main className={styles.page}>
      <header className={styles.bar}>
        <span className={styles.wordmark}>Wishdeck</span>
      </header>
      <Suspense fallback={<p className={styles.loading}>Shuffling the deck…</p>}>
        <DealtDeck />
      </Suspense>
    </main>
  );
}

async function DealtDeck() {
  await connection();
  const cards = await dealCards({ userId: await currentUserId(), exclude: [], limit: 10 });
  return <Deck initialCards={cards} />;
}
