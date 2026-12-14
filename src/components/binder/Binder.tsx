"use client";

import { AnimatePresence, motion, type PanInfo, type Variants } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { markSentAction, removeFromBinderAction, repickStarterAction } from "@/app/actions";
import { CardBack, type BackAction } from "@/components/deck/CardBack";
import { useOpenGame } from "@/components/steam/useOpenGame";
import {
  BINDER_SORTS,
  binderPages,
  POCKETS_PER_PAGE,
  sortBinder,
  type BinderEntry,
  type BinderSort,
} from "@/lib/binder/sorting";
import { MiniCard } from "@/components/card/MiniCard";
import type { CardData } from "@/lib/cards/card";
import { sfx } from "@/lib/sfx/sfx";
import { storeUrl } from "@/lib/steam/open";
import styles from "./binder.module.css";

/** How far a page has to be dragged sideways to turn it. */
const TURN_DISTANCE = 70;

/**
 * A page turns around the binder's spine (its left edge). Going forward, the current page
 * swings away and the next one is already underneath; going back, the previous page swings
 * in over the current one. Under reduced motion only the fade remains.
 */
const pageTurn: Variants = {
  enter: (dir: number) =>
    dir > 0 ? { rotateY: 0, opacity: 1, zIndex: 0 } : { rotateY: -110, opacity: 0, zIndex: 2 },
  shown: {
    rotateY: 0,
    opacity: 1,
    zIndex: 1,
    transition: { type: "spring", stiffness: 140, damping: 20 },
  },
  leave: (dir: number) =>
    dir > 0
      ? { rotateY: -110, opacity: 0, zIndex: 2, transition: { duration: 0.42, ease: "easeIn" } }
      : { opacity: 1, zIndex: 0, transition: { duration: 0.5 } },
};

/**
 * The want list as a 9-pocket binder (ADR 0021). Each card has a "Wishlist on Steam"
 * button: Steam doesn't let other apps add to your wishlist, so it opens the game on Steam
 * and marks the card as sent (ADR 0003). Tapping a card pulls it out to its back.
 */
export function Binder({ initialEntries }: { initialEntries: BinderEntry[] }) {
  const [entries, setEntries] = useState(initialEntries);
  const [sort, setSort] = useState<BinderSort>("newest");
  const [pageIndex, setPageIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [pulledId, setPulledId] = useState<number | null>(null);
  const [armedRemove, setArmedRemove] = useState<number | null>(null);
  const dragged = useRef(false);
  const { open, notice } = useOpenGame();

  const pages = useMemo(() => binderPages(sortBinder(entries, sort)), [entries, sort]);
  const page = Math.min(pageIndex, pages.length - 1);
  const sentCount = entries.filter((e) => e.sentAt).length;
  const pulled = entries.find((e) => e.card.appid === pulledId) ?? null;

  const turnTo = useCallback(
    (next: number) => {
      if (next < 0 || next >= pages.length || next === page) return;
      setDirection(next > page ? 1 : -1);
      setPageIndex(next);
      sfx.page();
    },
    [page, pages.length],
  );

  const wishlist = useCallback(
    (entry: BinderEntry) => {
      void open(entry.card.appid, entry.card.name);
      if (entry.sentAt) return;
      const now = new Date().toISOString();
      setEntries((list) =>
        list.map((e) => (e.card.appid === entry.card.appid ? { ...e, sentAt: now } : e)),
      );
      void markSentAction({ appid: entry.card.appid });
    },
    [open],
  );

  const remove = useCallback((card: CardData) => {
    setPulledId(null);
    setArmedRemove(null);
    let removed: { entry: BinderEntry; at: number } | null = null;
    setEntries((list) => {
      const at = list.findIndex((e) => e.card.appid === card.appid);
      if (at >= 0) removed = { entry: list[at]!, at };
      return list.filter((e) => e.card.appid !== card.appid);
    });
    // Over the rate limit (ADR 0038) nothing was removed, so the card goes back.
    void removeFromBinderAction({ appid: card.appid }).then((slow) => {
      const back = removed;
      if (!slow || !back) return;
      setEntries((list) =>
        list.some((e) => e.card.appid === card.appid)
          ? list
          : [...list.slice(0, back.at), back.entry, ...list.slice(back.at)],
      );
    });
  }, []);

  // "Remove" needs a second press within a few seconds, so one stray tap can't lose a card.
  useEffect(() => {
    if (armedRemove === null) return;
    const timer = window.setTimeout(() => setArmedRemove(null), 3000);
    return () => window.clearTimeout(timer);
  }, [armedRemove]);

  const backActions = useCallback(
    (card: CardData): BackAction[] => {
      const entry = entries.find((e) => e.card.appid === card.appid);
      return [
        {
          label: armedRemove === card.appid ? "Sure? Remove" : "Remove",
          onClick: () => (armedRemove === card.appid ? remove(card) : setArmedRemove(card.appid)),
        },
        {
          label: entry?.confirmedAt
            ? "On Steam · open"
            : entry?.sentAt
              ? "Sent · open again"
              : "Wishlist on Steam",
          kind: entry?.sentAt || entry?.confirmedAt ? "steam" : "accent",
          href: storeUrl(card.appid),
          onClick: () => entry && wishlist(entry),
        },
      ];
    },
    [entries, armedRemove, remove, wishlist],
  );

  const closeCard = useCallback(() => {
    sfx.flip();
    setPulledId(null);
    setArmedRemove(null);
  }, []);

  // Keyboard: ← → turn pages, Esc puts a pulled-out card back.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (pulledId !== null) {
        if (event.key === "Escape") closeCard();
        return;
      }
      if (event.key === "ArrowLeft") turnTo(page - 1);
      if (event.key === "ArrowRight") turnTo(page + 1);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pulledId, page, turnTo, closeCard]);

  function onPageDragEnd(_event: unknown, { offset }: PanInfo) {
    if (offset.x < -TURN_DISTANCE) turnTo(page + 1);
    else if (offset.x > TURN_DISTANCE) turnTo(page - 1);
  }

  const pockets: (BinderEntry | null)[] = [...pages[page]!];
  while (pockets.length < POCKETS_PER_PAGE) pockets.push(null);

  return (
    <section className={styles.binder} aria-labelledby="binder-title">
      <header className={styles.top}>
        <Link href="/" className={styles.back}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M15 5l-7 7 7 7" />
          </svg>
          Deck
        </Link>
        <div className={styles.heading}>
          <h1 id="binder-title" className={styles.title}>
            Binder
          </h1>
          <p className={styles.count}>
            {entries.length} {entries.length === 1 ? "card" : "cards"} · {sentCount} sent to Steam
          </p>
        </div>
      </header>

      <div className={styles.sorts} role="group" aria-label="Sort cards">
        {BINDER_SORTS.map((option) => (
          <button
            key={option.id}
            type="button"
            className={styles.sort}
            aria-pressed={sort === option.id}
            onClick={() => {
              setSort(option.id);
              setPageIndex(0);
            }}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className={styles.spread}>
        <div className={styles.rings} aria-hidden>
          <i />
          <i />
          <i />
        </div>
        <div className={styles.pageStack}>
          <AnimatePresence initial={false} custom={direction}>
            <motion.div
              key={`${sort}-${page}`}
              className={styles.page}
              custom={direction}
              variants={pageTurn}
              initial="enter"
              animate="shown"
              exit="leave"
              drag={pages.length > 1 ? "x" : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.22}
              onPointerDown={() => (dragged.current = false)}
              onDragStart={() => (dragged.current = true)}
              onDragEnd={onPageDragEnd}
              aria-label={`Page ${page + 1} of ${pages.length}`}
              role="region"
            >
              <ul className={styles.pockets}>
                {pockets.map((entry, i) =>
                  entry ? (
                    <li key={entry.card.appid} className={styles.pocket}>
                      <button
                        type="button"
                        className={styles.sleeve}
                        onClick={() => {
                          if (dragged.current) return;
                          sfx.flip();
                          setPulledId(entry.card.appid);
                        }}
                      >
                        <MiniCard card={entry.card} />
                        {(entry.sentAt || entry.confirmedAt) && (
                          <span className={styles.sticker} data-confirmed={!!entry.confirmedAt}>
                            {entry.confirmedAt ? "On Steam" : "Sent"}
                          </span>
                        )}
                      </button>
                      <a
                        className={styles.wishlist}
                        data-sent={!!(entry.sentAt || entry.confirmedAt)}
                        href={storeUrl(entry.card.appid)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={
                          entry.confirmedAt
                            ? `On your Steam wishlist. Open ${entry.card.name} on Steam`
                            : entry.sentAt
                              ? `Sent. Open ${entry.card.name} on Steam again`
                              : `Wishlist ${entry.card.name} on Steam`
                        }
                        onClick={(event) => {
                          event.preventDefault();
                          if (!dragged.current) wishlist(entry);
                        }}
                      >
                        {entry.confirmedAt ? "On Steam ✓" : entry.sentAt ? "Sent ✓" : "Wishlist ↗"}
                      </a>
                    </li>
                  ) : (
                    <li key={`empty-${i}`} className={styles.pocket} aria-hidden>
                      <span className={styles.emptySleeve} />
                    </li>
                  ),
                )}
              </ul>
              <span className={styles.pageNumber} aria-hidden>
                {page + 1}
              </span>
            </motion.div>
          </AnimatePresence>

          {entries.length === 0 && (
            <div className={styles.empty}>
              <p className={styles.emptyTitle}>No cards yet</p>
              <p className={styles.emptyText}>
                Swipe right on games you want, and they&apos;ll be sleeved here.
              </p>
              <Link href="/" className={styles.emptyLink}>
                Deal me cards
              </Link>
            </div>
          )}
        </div>
      </div>

      {pages.length > 1 && (
        <nav className={styles.pager} aria-label="Binder pages">
          <button
            type="button"
            className={styles.turn}
            aria-label="Previous page"
            disabled={page === 0}
            onClick={() => turnTo(page - 1)}
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <span className={styles.pageLabel}>
            Page {page + 1} / {pages.length}
          </span>
          <button
            type="button"
            className={styles.turn}
            aria-label="Next page"
            disabled={page === pages.length - 1}
            onClick={() => turnTo(page + 1)}
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </nav>
      )}

      <p className={styles.note}>
        Steam doesn&apos;t let other apps add to your wishlist, so <b>Wishlist</b> opens the game on
        Steam, where you press &ldquo;Add to your wishlist&rdquo;. <b>On Steam</b> means your Steam
        wishlist really has it, as of the last import.
      </p>

      <form action={repickStarterAction} className={styles.repick}>
        <button type="submit">Pick your 3 favorite games again</button>
      </form>

      <CardBack card={pulled?.card ?? null} onClose={closeCard} actions={backActions} />
      {notice}
    </section>
  );
}
