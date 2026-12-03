import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { GameCard } from "@/components/card/GameCard";
import { RARITY_LABEL, type Rarity } from "@/lib/cards/card";
import { getSpecimenCards } from "@/lib/cards/queries";
import styles from "./design.module.css";

export const metadata: Metadata = {
  title: "Card specimen · Wishdeck",
  description: "The Wishdeck card design, rendered with real games from the catalog.",
};

/**
 * /design: a living style guide for the card (ADR 0009), using real catalog games that
 * cover every rarity tier and edge case. If the card changes, this page shows it first.
 */
export default function DesignPage() {
  return (
    <main className={styles.page}>
      <Suspense fallback={<p className={styles.loading}>Dealing cards…</p>}>
        <Specimen />
      </Suspense>
    </main>
  );
}

const TIERS: { rarity: Rarity; rating: string }[] = [
  { rarity: "holo", rating: "Least-reviewed 8%: hidden gems" },
  { rarity: "gold", rating: "Next 17%" },
  { rarity: "silver", rating: "Middle 25%" },
  { rarity: "bronze", rating: "Next 25%" },
  { rarity: "common", rating: "Most-reviewed 25%: everyone has heard of these" },
];

const TYPE = [
  { role: "Display", font: "Big Shoulders", use: "Titles, prices" },
  { role: "Text", font: "Public Sans", use: "Descriptions, interface" },
  { role: "Mono", font: "IBM Plex Mono", use: "Tags, numbers, serials" },
];

async function Specimen() {
  // Render at request time: the cards come from the live catalog.
  await connection();
  const cards = await getSpecimenCards();

  return (
    <div className={styles.specimen}>
      <header className={styles.header}>
        <p className={styles.kicker}>Wishdeck · card specimen</p>
        <h1 className={styles.heading}>Every game is a card</h1>
        <p className={styles.lede}>
          Real games from the catalog of {cards[0]?.catalogSize.toLocaleString("en-US")}, chosen to
          cover every rarity tier, free and discounted prices, and the longest title. With a mouse,
          hover a card to tilt it.
        </p>
        <dl className={styles.typeList}>
          {TYPE.map((t) => (
            <div key={t.role} className={styles.typeRow}>
              <dt>{t.role}</dt>
              <dd>
                <span className={styles.typeFont}>{t.font}</span> · {t.use}
              </dd>
            </div>
          ))}
        </dl>
      </header>

      <section className={styles.cards} aria-label="Specimen cards">
        {cards.map((card, i) => (
          <GameCard key={card.appid} card={card} priority={i < 4} />
        ))}
      </section>

      <footer className={styles.legend}>
        <h2 className={styles.legendTitle}>
          Rarity = how few people have reviewed it · stars = % positive
        </h2>
        <ul className={styles.legendList}>
          {TIERS.map((t) => (
            <li key={t.rarity} className={styles.legendItem} data-rarity={t.rarity}>
              <span className={styles.swatch} />
              <span className={styles.legendName}>{RARITY_LABEL[t.rarity]}</span>
              <span className={styles.legendRating}>{t.rating}</span>
            </li>
          ))}
        </ul>
      </footer>
    </div>
  );
}
