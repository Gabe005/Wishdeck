"use client";

import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import { useEffect, useId, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { saveStarterPicksAction, searchGamesAction, skipStarterPicksAction } from "@/app/actions";
import { AccountHud } from "@/components/account/AccountHud";
import { MiniCard, type ArtLoading } from "@/components/card/MiniCard";
import type { SteamAccount } from "@/lib/account/import";
import type { CardData } from "@/lib/cards/card";
import { isSlowDown, waitInWords, type SlowDown } from "@/lib/rate-limit/rules";
import { STARTER_PICKS } from "@/lib/onboarding/rules";
import { sfx } from "@/lib/sfx/sfx";
import styles from "./starter-picks.module.css";

/** Wait this long after the last keystroke before searching. */
const SEARCH_DELAY_MS = 250;

/**
 * The first three rows on a phone. Their art loads first and the rest waits for it: on a
 * slow connection, 30 images at once made the first ones take 9 seconds (Milestone 6).
 */
const FIRST_WAVE = 9;
/** Stop holding the rest back after this long, even if a first-wave image never arrives. */
const FIRST_WAVE_TIMEOUT_MS = 4000;

/**
 * First visit (ADR 0023): pick 3 games you love from the most-reviewed games, or search
 * for any game in the catalog. Their tags seed the first deck.
 */
interface StarterPicksProps {
  /** The grid to start from: the most-reviewed games. */
  choices: CardData[];
  /** Picks saved earlier, when someone comes back to pick again. */
  initialPicks?: CardData[];
  /** Signed in through Steam, or null: signing in here can skip the picks (ADR 0030). */
  account?: SteamAccount | null;
}

const noSubscription = () => () => {};

export function StarterPicks({ choices, initialPicks = [], account = null }: StarterPicksProps) {
  const [picks, setPicks] = useState<CardData[]>(initialPicks);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CardData[] | null>(null);
  const [searching, setSearching] = useState(false);
  // A search or deal that didn't go through: "failed", or a SlowDown over the rate limit.
  const [searchFailed, setSearchFailed] = useState<false | "failed" | SlowDown>(false);
  const [dealFailed, setDealFailed] = useState<false | "failed" | SlowDown>(false);
  const [dealing, startDealing] = useTransition();
  const [firstWaveSettled, setFirstWaveSettled] = useState(0);
  const [waitedEnough, setWaitedEnough] = useState(false);
  const searchId = useId();
  const latestQuery = useRef("");
  const catalogSize = choices[0]?.catalogSize ?? 0;
  const full = picks.length === STARTER_PICKS;
  // False in the server's HTML, true once React runs here: until then a tap does nothing.
  // The speed test (e2e/speed.spec.ts) waits for it before calling the screen ready.
  const interactive = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );

  // Search as you type, after a short pause. Older answers that arrive late are ignored.
  useEffect(() => {
    const text = query.trim();
    latestQuery.current = text;
    if (!text) return;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchFailed(false);
      try {
        const found = await searchGamesAction({ query: text });
        if (latestQuery.current !== text) return;
        if (isSlowDown(found)) setSearchFailed(found);
        else setResults(found);
      } catch (error) {
        console.error("[picks] search failed", error);
        if (latestQuery.current === text) setSearchFailed("failed");
      } finally {
        if (latestQuery.current === text) setSearching(false);
      }
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const timer = window.setTimeout(() => setWaitedEnough(true), FIRST_WAVE_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  const firstWaveDone = waitedEnough || firstWaveSettled >= Math.min(FIRST_WAVE, choices.length);
  const settleOne = () => setFirstWaveSettled((n) => n + 1);

  function toggle(card: CardData) {
    if (picks.some((p) => p.appid === card.appid)) {
      setPicks((current) => current.filter((p) => p.appid !== card.appid));
      return;
    }
    if (full) return;
    sfx.tick();
    setPicks((current) => [...current, card]);
  }

  /** Run the action that deals the deck; if it fails, say so and let them press again. */
  function startDeal(action: () => Promise<SlowDown | null>) {
    setDealFailed(false);
    startDealing(async () => {
      try {
        const slow = await action();
        if (slow) setDealFailed(slow);
      } catch (error) {
        console.error("[picks] couldn't deal the deck", error);
        setDealFailed("failed");
      }
    });
  }

  function deal() {
    if (!full || dealing) return;
    sfx.deal();
    startDeal(() => saveStarterPicksAction({ appids: picks.map((p) => p.appid) }));
  }

  const searchingNow = Boolean(query.trim());
  const artFor = (index: number): ArtLoading =>
    searchingNow ? "lazy" : index < FIRST_WAVE ? "first" : firstWaveDone ? "lazy" : "later";

  const showing = searchingNow ? (results ?? []) : choices;

  return (
    <section
      className={styles.picker}
      aria-labelledby="picks-title"
      data-fixed-tray
      data-interactive={interactive || undefined}
    >
      <header className={styles.head}>
        <div className={styles.topRow}>
          <span className={styles.wordmark}>Wishdeck</span>
          <AccountHud account={account} />
        </div>
        <h1 id="picks-title" className={styles.title}>
          Pick 3 games
          <br />
          you love
        </h1>
        <p className={styles.lede}>
          Their tags shape your first deck. No wrong answers, and you can pick again later.
        </p>
      </header>

      <div className={styles.search}>
        <label htmlFor={searchId} className={styles.srOnly}>
          Search games
        </label>
        <svg viewBox="0 0 24 24" aria-hidden>
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="M15.5 15.5L21 21" />
        </svg>
        <input
          id={searchId}
          type="search"
          value={query}
          placeholder={`Search ${catalogSize.toLocaleString("en-US")} games`}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setQuery(event.target.value);
            if (!event.target.value.trim()) setResults(null);
          }}
        />
      </div>

      <p className={styles.gridLabel} aria-live="polite">
        {searchingNow
          ? searchFailed
            ? searchFailed === "failed"
              ? "Search isn’t answering. Try again in a moment."
              : `That’s a lot of searching. Wait ${waitInWords(searchFailed.retryAfterSeconds)}, then type again.`
            : searching && !results
              ? "Searching…"
              : showing.length === 0
                ? `No games match “${query.trim()}”`
                : `${showing.length === 12 ? "Top 12 matches" : `${showing.length} matches`}`
          : "Most played on Steam"}
      </p>

      <ul className={styles.grid}>
        {showing.map((card, index) => {
          const order = picks.findIndex((p) => p.appid === card.appid);
          const picked = order >= 0;
          return (
            <li key={card.appid}>
              <button
                type="button"
                className={styles.choice}
                aria-pressed={picked}
                aria-disabled={full && !picked}
                data-dimmed={full && !picked}
                onClick={() => toggle(card)}
              >
                <MiniCard
                  card={card}
                  art={artFor(index)}
                  onArtSettled={!searchingNow && index < FIRST_WAVE ? settleOne : undefined}
                />
                <AnimatePresence>
                  {picked && (
                    <motion.span
                      className={styles.badge}
                      initial={{ scale: 1.8, opacity: 0, rotate: -20 }}
                      animate={{ scale: 1, opacity: 1, rotate: -8 }}
                      exit={{ scale: 0.6, opacity: 0 }}
                      transition={{ type: "spring", stiffness: 520, damping: 22 }}
                    >
                      <span className={styles.srOnly}>, pick </span>
                      {order + 1}
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>
            </li>
          );
        })}
      </ul>

      {/* The tray: your three picks, and the button that deals the deck. */}
      <div className={styles.tray}>
        <ol className={styles.slots} aria-label="Your picks">
          {Array.from({ length: STARTER_PICKS }, (_, i) => {
            const card = picks[i];
            return (
              <li key={i} className={styles.slot} data-filled={!!card}>
                {card ? (
                  <button
                    type="button"
                    className={styles.slotCard}
                    aria-label={`Remove ${card.name}`}
                    onClick={() => toggle(card)}
                  >
                    <Image src={card.headerImage} alt="" fill sizes="96px" unoptimized />
                  </button>
                ) : (
                  <span className={styles.slotNumber} aria-hidden>
                    {i + 1}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        <button type="button" className={styles.deal} disabled={!full || dealing} onClick={deal}>
          {dealing
            ? "Dealing…"
            : full
              ? dealFailed
                ? "Didn’t go through. Deal again"
                : "Deal my deck"
              : `Pick ${STARTER_PICKS - picks.length} more`}
        </button>
      </div>
      <p className={styles.srOnly} role="alert">
        {dealFailed === "failed"
          ? "Couldn’t reach the server to deal your deck. Your picks are kept."
          : dealFailed
            ? `Too many tries at once. Wait ${waitInWords(dealFailed.retryAfterSeconds)} and deal again. Your picks are kept.`
            : ""}
      </p>

      <button
        type="button"
        className={styles.skip}
        disabled={dealing}
        onClick={() => startDeal(() => skipStarterPicksAction())}
      >
        {initialPicks.length > 0 ? "Keep my current picks" : "Skip, deal me random cards"}
      </button>
    </section>
  );
}
