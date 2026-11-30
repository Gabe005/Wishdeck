import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { GameCard } from "@/components/card/GameCard";
import { RARITY_LABEL, type Rarity } from "@/lib/cards/card";
import { getSpecimenCards } from "@/lib/cards/queries";
import styles from "./design.module.css";
import { PAIRINGS, specimenFontVariables, type PairingId } from "./fonts";

export const metadata: Metadata = {
  title: "Card specimen · Wishdeck",
  description: "The Wishdeck card design, rendered with real games from the catalog.",
};

/**
 * /design: a living specimen of the card design (ADR 0009), using real catalog games
 * that cover every rarity tier and edge case. `?type=` switches the typeface pairing.
 */
export default function DesignPage({ searchParams }: PageProps<"/design">) {
  return (
    <main className={`${styles.page} ${specimenFontVariables}`}>
      <Suspense fallback={<p className={styles.loading}>Dealing cards…</p>}>
        <Specimen searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const TIERS: { rarity: Rarity; rating: string }[] = [
  { rarity: "holo", rating: "Overwhelmingly Positive" },
  { rarity: "gold", rating: "Very Positive" },
  { rarity: "silver", rating: "Positive / Mostly Positive" },
  { rarity: "bronze", rating: "Mixed" },
  { rarity: "common", rating: "Negative" },
];

async function Specimen({ searchParams }: { searchParams: PageProps<"/design">["searchParams"] }) {
  // Render at request time: the cards come from the live catalog.
  await connection();
  const { type } = await searchParams;
  const pairing: PairingId = PAIRINGS.some((p) => p.id === type) ? (type as PairingId) : "poster";
  const cards = await getSpecimenCards();

  return (
    <div className={styles.specimen} data-pairing={pairing}>
      <header className={styles.header}>
        <p className={styles.kicker}>Wishdeck · card specimen</p>
        <h1 className={styles.heading}>Every game is a card</h1>
        <p className={styles.lede}>
          Real games from the catalog of {cards[0]?.catalogSize.toLocaleString("en-US")}, chosen to
          cover every rarity tier, free and discounted prices, and the longest title. With a mouse,
          hover a card to tilt it.
        </p>

        <nav className={styles.pairings} aria-label="Typeface pairing">
          {PAIRINGS.map((p) => (
            <Link
              key={p.id}
              href={`/design?type=${p.id}`}
              className={styles.pairing}
              aria-current={p.id === pairing ? "page" : undefined}
              scroll={false}
            >
              <span className={styles.pairingName}>{p.name}</span>
              <span className={styles.pairingFonts}>{p.fonts}</span>
            </Link>
          ))}
        </nav>
      </header>

      <section className={styles.cards} aria-label="Specimen cards">
        {cards.map((card, i) => (
          <GameCard key={card.appid} card={card} priority={i < 4} />
        ))}
      </section>

      <footer className={styles.legend}>
        <h2 className={styles.legendTitle}>Rarity = Steam review rating</h2>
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
