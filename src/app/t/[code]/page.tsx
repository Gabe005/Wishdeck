import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PlayerCard } from "@/components/gamer-type/PlayerCard";
import { getDb } from "@/lib/db";
import { describe, possessive, serialOf } from "@/lib/gamer-type/copy";
import { getSharedType } from "@/lib/gamer-type/store";
import pageStyles from "../../page.module.css";
import styles from "@/components/gamer-type/gamer-type.module.css";

/**
 * A shared Gamer Type (ADR 0034, 4B): public to anyone holding the random link, never
 * listed or indexed. A code that was never made, or was taken down, gets the same answer,
 * so nobody can tell which codes once existed.
 */
export async function generateMetadata({ params }: PageProps<"/t/[code]">): Promise<Metadata> {
  // Read per request, like the page: without this, the production build tried to prerender
  // the metadata and logged "unstable value Date.now()" from the database driver (M6).
  await connection();
  const shared = await getSharedType(getDb(), (await params).code);
  const robots = { index: false, follow: false };
  if (!shared) return { title: "Gamer Type · Wishdeck", robots };
  const d = describe(shared.type);
  return {
    title: `${possessive(shared.personaName)} Gamer Type: ${d.name} · Wishdeck`,
    description: `${d.tagline} Find your own Gamer Type on Wishdeck.`,
    robots,
  };
}

export default function SharedTypePage({ params }: PageProps<"/t/[code]">) {
  return (
    <main className={pageStyles.page}>
      <Suspense fallback={<p className={pageStyles.loading}>Finding the card…</p>}>
        <SharedType params={params} />
      </Suspense>
    </main>
  );
}

async function SharedType({ params }: Pick<PageProps<"/t/[code]">, "params">) {
  await connection();
  const shared = await getSharedType(getDb(), (await params).code);

  if (!shared) {
    return (
      <div className={styles.screen}>
        <nav className={styles.topBar} aria-label="Wishdeck">
          <span className={styles.wordmark}>Wishdeck</span>
        </nav>
        <h1 className={styles.title}>This card isn&rsquo;t shared</h1>
        <p className={styles.lede}>
          The link may be mistyped, or its owner stopped sharing it. You can still find your own
          Gamer Type: swipe through Steam games, and the deck works out what kind of player you are.
        </p>
        <div className={styles.actions}>
          <Link href="/" className={styles.button} data-kind="primary">
            Deal me in
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.screen}>
      <nav className={styles.topBar} aria-label="Wishdeck">
        <span className={styles.wordmark}>Wishdeck</span>
      </nav>
      <PlayerCard
        described={describe(shared.type)}
        kicker={`${possessive(shared.personaName)} Gamer Type`}
        serial={serialOf(shared.type.primary)}
      />
      <section className={styles.panel} aria-labelledby="cta-heading">
        <h2 id="cta-heading" className={styles.panelTitle}>
          What&rsquo;s yours?
        </h2>
        <p className={styles.panelText}>
          Wishdeck deals Steam games like a deck of cards: swipe right to want one, left to pass.
          Sign in through Steam and it reads what you play to work out your own Gamer Type.
        </p>
        <div className={styles.actions}>
          <Link href="/" className={styles.button} data-kind="primary">
            Deal me in
          </Link>
        </div>
      </section>
    </div>
  );
}
