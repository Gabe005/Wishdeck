"use client";

import {
  animate,
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type PanInfo,
} from "motion/react";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { moreCardsAction, swipeAction, undoSwipeAction } from "@/app/actions";
import { GameCard } from "@/components/card/GameCard";
import type { CardData } from "@/lib/cards/card";
import styles from "./deck.module.css";
import { DetailsSheet } from "./DetailsSheet";
import { loadDetails } from "./details-cache";

type Direction = "want" | "pass";

/** How far (px) or how fast (px/s) a drag must go to count as a swipe. */
const SWIPE_DISTANCE = 110;
const SWIPE_VELOCITY = 650;
const DETAILS_DISTANCE = 90;
/** Ask the server for more cards when this few are left. */
const REFILL_AT = 4;
/** Springs with weight, nothing floaty (ADR 0009, rule 7). */
const SPRING = { type: "spring", stiffness: 420, damping: 34, mass: 0.9 } as const;

export const storeUrl = (appid: number) => `https://store.steampowered.com/app/${appid}/`;

/**
 * The swipe deck. Right = want, left = pass, up = details, tap = open on Steam. Every
 * gesture also has a button and a key, so nothing depends on dragging.
 *
 * Swipes are optimistic: the card leaves immediately and the server is told in the
 * background, so the deck never waits on the network.
 */
export function Deck({ initialCards }: { initialCards: CardData[] }) {
  const [cards, setCards] = useState(initialCards);
  const [history, setHistory] = useState<{ card: CardData; direction: Direction }[]>([]);
  const [exitDirection, setExitDirection] = useState<Direction>("pass");
  const [detailsCard, setDetailsCard] = useState<CardData | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const seen = useRef(new Set(initialCards.map((c) => c.appid)));
  const loadingMore = useRef(false);
  const [, startTransition] = useTransition();
  const top = cards[0];

  // Warm the details for the top two cards, so swiping up opens instantly.
  useEffect(() => {
    for (const card of cards.slice(0, 2)) loadDetails(card.appid).catch(() => {});
  }, [cards]);

  const refill = useCallback(async () => {
    if (loadingMore.current) return;
    loadingMore.current = true;
    try {
      const more = await moreCardsAction({ exclude: [...seen.current] });
      const fresh = more.filter((card) => !seen.current.has(card.appid));
      for (const card of fresh) seen.current.add(card.appid);
      setCards((current) => [...current, ...fresh]);
    } catch (error) {
      console.error("[deck] couldn't load more cards", error);
    } finally {
      loadingMore.current = false;
    }
  }, []);

  useEffect(() => {
    if (cards.length <= REFILL_AT) void refill();
  }, [cards.length, refill]);

  const decide = useCallback(
    (direction: Direction) => {
      const card = cards[0];
      if (!card) return;
      setExitDirection(direction);
      setCards((current) => current.slice(1));
      setHistory((h) => [...h.slice(-49), { card, direction }]);
      setAnnouncement(`${direction === "want" ? "Wanted" : "Passed on"} ${card.name}`);
      startTransition(async () => {
        try {
          await swipeAction({ appid: card.appid, direction });
        } catch (error) {
          console.error("[deck] couldn't save swipe", error);
        }
      });
    },
    [cards],
  );

  const undo = useCallback(() => {
    const last = history.at(-1);
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    setCards((current) => [last.card, ...current]);
    setAnnouncement(`Brought back ${last.card.name}`);
    startTransition(async () => {
      try {
        await undoSwipeAction({ appid: last.card.appid });
      } catch (error) {
        console.error("[deck] couldn't undo swipe", error);
      }
    });
  }, [history]);

  const openOnSteam = useCallback((card: CardData) => {
    window.open(storeUrl(card.appid), "_blank", "noopener,noreferrer");
  }, []);

  // Keyboard: ← pass, → want, ↑ details, Enter open on Steam, Z undo, Esc closes details.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      if (detailsCard) {
        if (event.key === "Escape") setDetailsCard(null);
        return;
      }
      if (!top) return;
      const onControl = Boolean(target?.closest("button, a"));
      switch (event.key) {
        case "ArrowLeft":
          event.preventDefault();
          decide("pass");
          break;
        case "ArrowRight":
          event.preventDefault();
          decide("want");
          break;
        case "ArrowUp":
          event.preventDefault();
          setDetailsCard(top);
          break;
        case "Enter":
          if (!onControl) openOnSteam(top);
          break;
        case "z":
        case "Z":
        case "Backspace":
          undo();
          break;
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [top, detailsCard, decide, undo, openOnSteam]);

  const visible = cards.slice(0, 3);

  return (
    <section className={styles.deck} aria-label="Game deck">
      <div className={styles.stack}>
        {cards.length === 0 && <p className={styles.empty}>Shuffling more games…</p>}
        <AnimatePresence custom={exitDirection} initial={false}>
          {visible
            .map((card, depth) => (
              <StackCard
                key={card.appid}
                card={card}
                depth={depth}
                onDecide={decide}
                onDetails={() => setDetailsCard(card)}
                onOpen={() => openOnSteam(card)}
              />
            ))
            .reverse()}
        </AnimatePresence>
      </div>

      <div className={styles.controls}>
        <button
          type="button"
          className={styles.control}
          data-kind="pass"
          onClick={() => decide("pass")}
          disabled={!top}
          aria-keyshortcuts="ArrowLeft"
        >
          Pass
        </button>
        <button
          type="button"
          className={styles.control}
          data-kind="details"
          onClick={() => top && setDetailsCard(top)}
          disabled={!top}
          aria-keyshortcuts="ArrowUp"
        >
          Details
        </button>
        <button
          type="button"
          className={styles.control}
          data-kind="want"
          onClick={() => decide("want")}
          disabled={!top}
          aria-keyshortcuts="ArrowRight"
        >
          Want
        </button>
      </div>

      <div className={styles.secondary}>
        <button
          type="button"
          className={styles.undo}
          onClick={undo}
          disabled={history.length === 0}
          aria-keyshortcuts="Z"
        >
          Undo
        </button>
        <p className={styles.hint}>
          <kbd>←</kbd> pass · <kbd>↑</kbd> details · <kbd>→</kbd> want · tap a card to open it on
          Steam
        </p>
      </div>

      <p className={styles.srOnly} aria-live="polite">
        {announcement}
      </p>

      <DetailsSheet
        card={detailsCard}
        onClose={() => setDetailsCard(null)}
        onDecide={(direction) => {
          setDetailsCard(null);
          decide(direction);
        }}
      />
    </section>
  );
}

interface StackCardProps {
  card: CardData;
  /** 0 = the top card; 1 and 2 peek out underneath. */
  depth: number;
  onDecide: (direction: Direction) => void;
  onDetails: () => void;
  onOpen: () => void;
}

/**
 * One card in the stack. The outer layer places it in the stack (and flies it away when it
 * leaves); the inner layer follows the finger while it's being dragged.
 */
function StackCard({ card, depth, onDecide, onDetails, onOpen }: StackCardProps) {
  const reduceMotion = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-320, 320], [-16, 16]);
  const wantInk = useTransform(x, [24, SWIPE_DISTANCE], [0, 1]);
  const passInk = useTransform(x, [-SWIPE_DISTANCE, -24], [1, 0]);
  const detailsInk = useTransform(y, [-DETAILS_DISTANCE, -24], [1, 0]);
  const isTop = depth === 0;

  function onDragEnd(_event: unknown, { offset, velocity }: PanInfo) {
    if (offset.x > SWIPE_DISTANCE || velocity.x > SWIPE_VELOCITY) return onDecide("want");
    if (offset.x < -SWIPE_DISTANCE || velocity.x < -SWIPE_VELOCITY) return onDecide("pass");
    if (offset.y < -DETAILS_DISTANCE || velocity.y < -SWIPE_VELOCITY) onDetails();
    animate(x, 0, SPRING);
    animate(y, 0, SPRING);
  }

  // A tap opens the game on Steam, but only a real tap: if the card has moved at all, the
  // gesture was a drag, and opening Steam would be a nasty surprise.
  function onTap() {
    if (Math.abs(x.get()) > 6 || Math.abs(y.get()) > 6) return;
    onOpen();
  }

  return (
    <motion.div
      className={styles.slot}
      style={{ zIndex: 10 - depth }}
      initial={{ scale: 0.88, y: 46, opacity: 0 }}
      animate={{ scale: 1 - depth * 0.045, y: depth * 16, opacity: 1 }}
      transition={SPRING}
      exit="leave"
      variants={{
        leave: (direction: Direction) =>
          reduceMotion
            ? { opacity: 0, transition: { duration: 0.15 } }
            : {
                x: direction === "want" ? 640 : -640,
                rotate: direction === "want" ? 22 : -22,
                opacity: 0,
                transition: { duration: 0.34, ease: [0.2, 0.7, 0.3, 1] },
              },
      }}
      aria-hidden={!isTop}
    >
      <motion.div
        className={styles.draggable}
        style={{ x, y, rotate: reduceMotion ? 0 : rotate }}
        drag={isTop}
        dragElastic={0.85}
        dragMomentum={false}
        onDragEnd={onDragEnd}
        onTap={isTop ? onTap : undefined}
        whileTap={isTop ? { scale: 0.985 } : undefined}
        data-top={isTop ? "" : undefined}
      >
        <GameCard card={card} tilt={false} priority={depth < 2} />
        {isTop && (
          <>
            <motion.span className={styles.stamp} data-kind="want" style={{ opacity: wantInk }}>
              Want
            </motion.span>
            <motion.span className={styles.stamp} data-kind="pass" style={{ opacity: passInk }}>
              Pass
            </motion.span>
            <motion.span
              className={styles.stamp}
              data-kind="details"
              style={{ opacity: detailsInk }}
            >
              Details
            </motion.span>
          </>
        )}
      </motion.div>
    </motion.div>
  );
}
