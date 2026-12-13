import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { currentUserId } from "@/app/_lib/session";
import { PlayerCard } from "@/components/gamer-type/PlayerCard";
import { ShareControls } from "@/components/gamer-type/ShareControls";
import { getSteamAccount, type SteamAccount } from "@/lib/account/import";
import { getDb } from "@/lib/db";
import { MIN_PRIMARY } from "@/lib/gamer-type/archetypes";
import { closestTypes, describe, pct, serialOf } from "@/lib/gamer-type/copy";
import { MIN_LIBRARY_HOURS, MIN_SWIPES } from "@/lib/gamer-type/features";
import { progressToType, typeForCard, type StoredType } from "@/lib/gamer-type/store";
import pageStyles from "../page.module.css";
import styles from "@/components/gamer-type/gamer-type.module.css";

export const metadata: Metadata = {
  title: "Your Gamer Type · Wishdeck",
  description: "Your collectible player card, worked out from what you play and what you want.",
};

const VALVE_BUTTON =
  "https://community.fastly.steamstatic.com/public/images/signinthroughsteam/sits_01.png";

/**
 * Your Gamer Type player card (Milestone 5; ADRs 0007, 0034). The shell is prerendered;
 * the card streams in, because it depends on who's visiting.
 */
export default function MePage() {
  return (
    <main className={pageStyles.page}>
      <Suspense fallback={<p className={pageStyles.loading}>Reading your cards…</p>}>
        <LoadedType />
      </Suspense>
    </main>
  );
}

async function LoadedType() {
  await connection();
  const userId = await currentUserId();
  const db = getDb();
  const [stored, account] = userId
    ? await Promise.all([typeForCard(db, userId), getSteamAccount(db, userId)])
    : [null, null];

  if (!stored) {
    const progress = userId ? await progressToType(db, userId) : { swipes: 0, playedHours: 0 };
    return <NoTypeYet {...progress} account={account} />;
  }
  return <YourType stored={stored} account={account} />;
}

function TopBar() {
  return (
    <nav className={styles.topBar} aria-label="Wishdeck">
      <Link href="/" className={styles.back}>
        <span aria-hidden>←</span> Deck
      </Link>
      <span className={styles.wordmark}>Wishdeck</span>
    </nav>
  );
}

function SignInButton() {
  // A plain link, not <Link>: the route sets a cookie, so it must never be prefetched.
  return (
    <a className={styles.signIn} href="/api/auth/steam">
      <Image src={VALVE_BUTTON} alt="Sign in through Steam" width={180} height={35} unoptimized />
    </a>
  );
}

function YourType({ stored, account }: { stored: StoredType; account: SteamAccount | null }) {
  const { type } = stored;
  const f = type.features;
  const closest = closestTypes(type);
  return (
    <div className={styles.screen}>
      <TopBar />
      <PlayerCard
        described={describe(type)}
        kicker={type.provisional ? "Your provisional Gamer Type" : "Your Gamer Type"}
        serial={serialOf(type.primary)}
      />

      {type.provisional ? (
        <section className={styles.panel} aria-labelledby="provisional-heading">
          <h2 id="provisional-heading" className={styles.panelTitle}>
            From {f.swipes.count} swipes
          </h2>
          <p className={styles.panelText}>
            {account
              ? `Your Steam library has under ${MIN_LIBRARY_HOURS} hours we can read, so this type comes from your swipes and changes as you swipe. Once Steam shows us your playtime, it's worked out from what you actually play, and you can share it.`
              : "This type comes from your right swipes and changes as you swipe. Sign in through Steam and it's worked out from what you actually play, and you can share it."}
          </p>
          {!account && <SignInButton />}
          {account && account.issues.length > 0 && (
            <p className={styles.panelText}>
              Steam is hiding some of your data. <Link href="/import">See how to fix it</Link>
            </p>
          )}
        </section>
      ) : (
        <ShareControls initialCode={stored.shareCode} />
      )}

      <details className={styles.panel}>
        <summary className={styles.summary}>How this was worked out</summary>
        <div className={styles.detailsBody}>
          <p className={styles.panelText}>
            Every type scores your {f.source === "library" ? "hours" : "right swipes"} from 0 to
            100, and the highest wins. Below {MIN_PRIMARY * 100} nothing fits well, and you&rsquo;re
            The Tourist. Your closest matches:
          </p>
          {closest.length > 0 ? (
            <ol className={styles.matches}>
              {closest.map((c) => (
                <li key={c.name}>
                  <span>{c.name}</span>
                  <meter
                    min={0}
                    max={100}
                    value={c.match}
                    aria-label={`${c.name}: ${c.match} of 100`}
                  />
                  <span className={styles.matchValue}>{c.match}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className={styles.panelText}>No type scored above zero.</p>
          )}
          {f.source === "library" && (
            <p className={styles.panelText}>
              We could read genre tags for {pct(f.coverage)} of your hours: games outside our
              catalog of well-reviewed Steam games have none. Worked out{" "}
              {stored.computedAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })},
              at your last Steam import.
            </p>
          )}
        </div>
      </details>
    </div>
  );
}

function NoTypeYet({
  swipes,
  playedHours,
  account,
}: {
  swipes: number;
  playedHours: number;
  account: SteamAccount | null;
}) {
  const left = Math.max(0, MIN_SWIPES - swipes);
  return (
    <div className={styles.screen}>
      <TopBar />
      <h1 className={styles.title}>No Gamer Type yet</h1>
      <p className={styles.lede}>
        {account
          ? `We need ${MIN_LIBRARY_HOURS} hours of playtime from Steam (we can read ${Math.round(playedHours)}), or ${MIN_SWIPES} swipes. Swipe ${left} more and you'll get a provisional type.`
          : `Swipe ${left} more ${left === 1 ? "card" : "cards"} for a provisional type, or sign in through Steam and we'll read it from what you play.`}
      </p>
      <div
        className={styles.progress}
        role="progressbar"
        aria-label="Swipes towards a Gamer Type"
        aria-valuemin={0}
        aria-valuemax={MIN_SWIPES}
        aria-valuenow={Math.min(swipes, MIN_SWIPES)}
      >
        <span style={{ width: `${(Math.min(swipes, MIN_SWIPES) / MIN_SWIPES) * 100}%` }} />
      </div>
      <p className={styles.progressLabel}>
        {Math.min(swipes, MIN_SWIPES)} / {MIN_SWIPES} swipes
      </p>
      {account && account.issues.length > 0 && (
        <p className={styles.note}>
          Steam is hiding some of your data, which is probably why.{" "}
          <Link href="/import">See how to fix it</Link>
        </p>
      )}
      <div className={styles.actions}>
        <Link href="/" className={styles.button} data-kind="primary">
          Keep swiping
        </Link>
        {!account && <SignInButton />}
      </div>
    </div>
  );
}
