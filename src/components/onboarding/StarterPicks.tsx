"use client";

import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { saveStarterPicksAction, searchGamesAction, skipStarterPicksAction } from "@/app/actions";
import { AccountHud } from "@/components/account/AccountHud";
import { MiniCard } from "@/components/card/MiniCard";
import type { SteamAccount } from "@/lib/account/import";
import type { CardData } from "@/lib/cards/card";
import { STARTER_PICKS } from "@/lib/onboarding/rules";
import { sfx } from "@/lib/sfx/sfx";
import styles from "./starter-picks.module.css";

/** Wait this long after the last keystroke before searching. */
const SEARCH_DELAY_MS = 250;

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

export function StarterPicks({ choices, initialPicks = [], account = null }: StarterPicksProps) {
  const [picks, setPicks] = useState<CardData[]>(initialPicks);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CardData[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [dealing, startDealing] = useTransition();
  const searchId = useId();
  const latestQuery = useRef("");
  const catalogSize = choices[0]?.catalogSize ?? 0;
  const full = picks.length === STARTER_PICKS;

  // Search as you type, after a short pause. Older answers that arrive late are ignored.
  useEffect(() => {
    const text = query.trim();
    latestQuery.current = text;
    if (!text) return;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      const found = await searchGamesAction({ query: text });
      if (latestQuery.current !== text) return;
      setResults(found);
      setSearching(false);
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [query]);

  function toggle(card: CardData) {
    if (picks.some((p) => p.appid === card.appid)) {
      setPicks((current) => current.filter((p) => p.appid !== card.appid));
      return;
    }
    if (full) return;
    sfx.tick();
    setPicks((current) => [...current, card]);
  }

  function deal() {
    if (!full || dealing) return;
    sfx.deal();
    startDealing(() => saveStarterPicksAction({ appids: picks.map((p) => p.appid) }));
  }

  const showing = query.trim() ? (results ?? []) : choices;

  return (
    <section className={styles.picker} aria-labelledby="picks-title">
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
        {query.trim()
          ? searching && !results
            ? "Searching…"
            : showing.length === 0
              ? `No games match “${query.trim()}”`
              : `${showing.length === 12 ? "Top 12 matches" : `${showing.length} matches`}`
          : "Most played on Steam"}
      </p>

      <ul className={styles.grid}>
        {showing.map((card) => {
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
                <MiniCard card={card} />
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
              ? "Deal my deck"
              : `Pick ${STARTER_PICKS - picks.length} more`}
        </button>
      </div>

      <button
        type="button"
        className={styles.skip}
        disabled={dealing}
        onClick={() => startDealing(() => skipStarterPicksAction())}
      >
        {initialPicks.length > 0 ? "Keep my current picks" : "Skip, deal me random cards"}
      </button>
    </section>
  );
}
