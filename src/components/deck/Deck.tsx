"use client";

import {
  animate,
  AnimatePresence,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
  type MotionValue,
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
const SETTLE = { type: "spring", stiffness: 500, damping: 38 } as const;

export const storeUrl = (appid: number) => `https://store.steampowered.com/app/${appid}/`;

/** A short vibration where supported (Android). Purely a bonus: nothing depends on it. */
function buzz(ms: number) {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(ms);
}

interface DeckProps {
  initialCards: CardData[];
  /** How many games are already on this person's want list. */
  initialWantCount: number;
}

/**
 * The swipe deck. Right = want, left = pass, up = details, tap = open on Steam. Every
 * gesture also has a button and a key, so nothing depends on dragging.
 *
 * Feedback is layered so a swipe feels physical: the table glows toward the side you're
 * heading, the stamp slams in, the matching button swells, the phone ticks when you cross
 * the line, and the want list counter pops when a game lands on it. Swipes are optimistic:
 * the card leaves at once and the server is told in the background.
 */
export function Deck({ initialCards, initialWantCount }: DeckProps) {
  const [cards, setCards] = useState(initialCards);
  const [history, setHistory] = useState<{ card: CardData; direction: Direction }[]>([]);
  const [exitDirection, setExitDirection] = useState<Direction>("pass");
  const [detailsCard, setDetailsCard] = useState<CardData | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [wantCount, setWantCount] = useState(initialWantCount);
  const [wantPulse, setWantPulse] = useState(0);
  const seen = useRef(new Set(initialCards.map((c) => c.appid)));
  const loadingMore = useRef(false);
  const [, startTransition] = useTransition();
  const top = cards[0];

  // The top card's drag, shared with everything that reacts to it (glow, buttons, peek).
  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);
  const wantGlow = useTransform(dragX, [0, 170], [0, 1]);
  const passGlow = useTransform(dragX, [-170, 0], [1, 0]);
  const wantSwell = useTransform(dragX, [0, SWIPE_DISTANCE], [1, 1.12]);
  const passSwell = useTransform(dragX, [-SWIPE_DISTANCE, 0], [1.12, 1]);
  const detailsSwell = useTransform(dragY, [-DETAILS_DISTANCE, 0], [1.12, 1]);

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

  const settleDrag = useCallback(() => {
    animate(dragX, 0, SETTLE);
    animate(dragY, 0, SETTLE);
  }, [dragX, dragY]);

  const decide = useCallback(
    (direction: Direction) => {
      const card = cards[0];
      if (!card) return;
      buzz(direction === "want" ? 22 : 12);
      setExitDirection(direction);
      setCards((current) => current.slice(1));
      setHistory((h) => [...h.slice(-49), { card, direction }]);
      setAnnouncement(
        `${direction === "want" ? "Added to your want list:" : "Passed on"} ${card.name}`,
      );
      if (direction === "want") {
        setWantCount((n) => n + 1);
        setWantPulse((n) => n + 1);
      }
      settleDrag();
      startTransition(async () => {
        try {
          await swipeAction({ appid: card.appid, direction });
        } catch (error) {
          console.error("[deck] couldn't save swipe", error);
        }
      });
    },
    [cards, settleDrag],
  );

  const undo = useCallback(() => {
    const last = history.at(-1);
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    setCards((current) => [last.card, ...current]);
    if (last.direction === "want") setWantCount((n) => Math.max(0, n - 1));
    setAnnouncement(`Brought back ${last.card.name}`);
    startTransition(async () => {
      try {
        await undoSwipeAction({ appid: last.card.appid });
      } catch (error) {
        console.error("[deck] couldn't undo swipe", error);
      }
    });
  }, [history]);

  const openDetails = useCallback(
    (card: CardData) => {
      buzz(10);
      setDetailsCard(card);
      settleDrag();
    },
    [settleDrag],
  );

  const openOnSteam = useCallback((card: CardData) => {
    window.open(storeUrl(card.appid), "_blank", "noopener,noreferrer");
  }, []);

  // Keyboard: ← pass, → want, ↑ details, Enter open on Steam, Z undo, Esc closes details.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, video, [contenteditable]")) return;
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
          openDetails(top);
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
  }, [top, detailsCard, decide, undo, openDetails, openOnSteam]);

  const visible = cards.slice(0, 3);

  return (
    <section className={styles.deck} aria-label="Game deck">
      {/* The table glows toward the side the card is heading. */}
      <motion.div
        className={styles.glow}
        data-side="want"
        style={{ opacity: wantGlow }}
        aria-hidden
      />
      <motion.div
        className={styles.glow}
        data-side="pass"
        style={{ opacity: passGlow }}
        aria-hidden
      />

      <header className={styles.bar}>
        <span className={styles.wordmark}>Wishdeck</span>
        <span className={styles.wantList} aria-label={`${wantCount} games on your want list`}>
          <span className={styles.wantListLabel}>Want list</span>
          <motion.span
            key={wantPulse}
            className={styles.wantListCount}
            initial={wantPulse > 0 ? { scale: 1.7 } : false}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 520, damping: 14 }}
          >
            {wantCount}
          </motion.span>
          {wantPulse > 0 && (
            <motion.span
              key={`plus-${wantPulse}`}
              className={styles.plusOne}
              initial={{ opacity: 1, y: 6 }}
              animate={{ opacity: 0, y: -26 }}
              transition={{ duration: 0.8, ease: "easeOut" }}
              aria-hidden
            >
              +1
            </motion.span>
          )}
        </span>
      </header>

      <div className={styles.stack}>
        {cards.length === 0 && <p className={styles.empty}>Shuffling more games…</p>}
        <AnimatePresence custom={exitDirection} initial={false}>
          {visible
            .map((card, depth) => (
              <StackCard
                key={card.appid}
                card={card}
                depth={depth}
                dragX={dragX}
                dragY={dragY}
                onDecide={decide}
                onDetails={() => openDetails(card)}
                onOpen={() => openOnSteam(card)}
              />
            ))
            .reverse()}
        </AnimatePresence>
      </div>

      <div className={styles.controls}>
        <motion.button
          type="button"
          className={styles.control}
          data-kind="pass"
          style={{ scale: passSwell }}
          whileTap={{ scale: 0.94 }}
          onClick={() => decide("pass")}
          disabled={!top}
          aria-keyshortcuts="ArrowLeft"
        >
          Pass
        </motion.button>
        <motion.button
          type="button"
          className={styles.control}
          data-kind="details"
          style={{ scale: detailsSwell }}
          whileTap={{ scale: 0.94 }}
          onClick={() => top && openDetails(top)}
          disabled={!top}
          aria-keyshortcuts="ArrowUp"
        >
          <svg viewBox="0 0 12 8" className={styles.chevron} aria-hidden>
            <path d="M1 7 6 2l5 5" fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          Details
        </motion.button>
        <motion.button
          type="button"
          className={styles.control}
          data-kind="want"
          style={{ scale: wantSwell }}
          whileTap={{ scale: 0.94 }}
          onClick={() => decide("want")}
          disabled={!top}
          aria-keyshortcuts="ArrowRight"
        >
          Want
        </motion.button>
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
          <kbd>←</kbd> pass · <kbd>↑</kbd> details · <kbd>→</kbd> want · click a card to open it on
          Steam
        </p>
      </div>

      <PeekSheet title={top?.name ?? ""} dragY={dragY} />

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

/**
 * While you drag the top card up, the details sheet rises from the bottom with your finger,
 * and says when letting go will open it. Release, and the real sheet takes over.
 */
function PeekSheet({ title, dragY }: { title: string; dragY: MotionValue<number> }) {
  const y = useTransform(dragY, [-DETAILS_DISTANCE * 1.5, 0], [0, 150]);
  const opacity = useTransform(dragY, [-28, -6], [1, 0]);
  const [ready, setReady] = useState(false);
  useMotionValueEvent(dragY, "change", (v) => setReady(v < -DETAILS_DISTANCE));

  return (
    <motion.div className={styles.peek} style={{ y, opacity }} aria-hidden>
      <span className={styles.peekHandle} />
      <span className={styles.peekTitle}>{title}</span>
      <span className={styles.peekHint} data-ready={ready ? "" : undefined}>
        {ready ? "Let go for details" : "Keep pulling for details"}
      </span>
    </motion.div>
  );
}

interface StackCardProps {
  card: CardData;
  /** 0 = the top card; 1 and 2 peek out underneath. */
  depth: number;
  /** The deck-wide drag values this card reports to while it's on top. */
  dragX: MotionValue<number>;
  dragY: MotionValue<number>;
  onDecide: (direction: Direction) => void;
  onDetails: () => void;
  onOpen: () => void;
}

/**
 * One card in the stack. The outer layer places it in the stack (and flings it away when it
 * leaves); the inner layer follows the finger while it's being dragged.
 */
function StackCard({ card, depth, dragX, dragY, onDecide, onDetails, onOpen }: StackCardProps) {
  const reduceMotion = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-320, 320], [-16, 16]);
  const wantInk = useTransform(x, [24, SWIPE_DISTANCE], [0, 1]);
  const passInk = useTransform(x, [-SWIPE_DISTANCE, -24], [1, 0]);
  const detailsInk = useTransform(y, [-DETAILS_DISTANCE, -24], [1, 0]);
  // Stamps slam in: they shrink from oversized as the ink appears.
  const wantStamp = useTransform(wantInk, [0, 1], [1.7, 1]);
  const passStamp = useTransform(passInk, [0, 1], [1.7, 1]);
  const detailsStamp = useTransform(detailsInk, [0, 1], [1.5, 1]);
  const isTop = depth === 0;
  const zone = useRef<"none" | "want" | "pass" | "details">("none");
  const [screenshots, setScreenshots] = useState<string[]>([]);

  // Report this card's drag to the deck while it's on top, and tick when crossing a line.
  function track() {
    if (!isTop) return;
    const vx = x.get();
    const vy = y.get();
    dragX.set(vx);
    dragY.set(vy);
    const next =
      vx > SWIPE_DISTANCE
        ? "want"
        : vx < -SWIPE_DISTANCE
          ? "pass"
          : vy < -DETAILS_DISTANCE
            ? "details"
            : "none";
    if (next !== zone.current) {
      if (next !== "none") buzz(8);
      zone.current = next;
    }
  }
  useMotionValueEvent(x, "change", track);
  useMotionValueEvent(y, "change", track);

  // The top card's art cycles through screenshots (from the prefetched details).
  useEffect(() => {
    if (!isTop) return;
    let active = true;
    loadDetails(card.appid)
      .then((d) => active && setScreenshots(d.media.screenshots.map((s) => s.thumb)))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isTop, card.appid]);

  function onDragEnd(_event: unknown, { offset, velocity }: PanInfo) {
    if (offset.x > SWIPE_DISTANCE || velocity.x > SWIPE_VELOCITY) return onDecide("want");
    if (offset.x < -SWIPE_DISTANCE || velocity.x < -SWIPE_VELOCITY) return onDecide("pass");
    if (offset.y < -DETAILS_DISTANCE || velocity.y < -SWIPE_VELOCITY) onDetails();
    animate(x, 0, SPRING);
    animate(y, 0, SPRING);
  }

  // A tap opens the game on Steam, but only a real tap. Any dragging during the press makes
  // it a drag, even one that ends back where it started (checking the final position alone
  // let a drag-and-return open Steam in testing).
  const dragged = useRef(false);
  function onTap() {
    if (dragged.current || Math.abs(x.get()) > 6 || Math.abs(y.get()) > 6) return;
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
                x: (direction === "want" ? 1 : -1) * Math.max(window.innerWidth, 700),
                rotate: direction === "want" ? 28 : -28,
                transition: { duration: 0.42, ease: [0.25, 0.6, 0.35, 1] },
              },
      }}
      aria-hidden={!isTop}
    >
      <motion.div
        className={styles.draggable}
        style={{ x, y, rotate: reduceMotion ? 0 : rotate }}
        drag={isTop}
        dragElastic={{ left: 0.9, right: 0.9, top: 0.75, bottom: 0.25 }}
        dragMomentum={false}
        onTapStart={() => {
          dragged.current = false;
        }}
        onDragStart={() => {
          dragged.current = true;
        }}
        onDragEnd={onDragEnd}
        onTap={isTop ? onTap : undefined}
        whileTap={isTop ? { scale: 0.985 } : undefined}
        data-top={isTop ? "" : undefined}
      >
        <GameCard
          card={card}
          tilt={false}
          priority={depth < 2}
          screenshots={screenshots}
          cycle={isTop}
        />
        {isTop && (
          <>
            <motion.span
              className={styles.stamp}
              data-kind="want"
              style={{ opacity: wantInk, scale: wantStamp, rotate: -14 }}
            >
              Want
            </motion.span>
            <motion.span
              className={styles.stamp}
              data-kind="pass"
              style={{ opacity: passInk, scale: passStamp, rotate: 14 }}
            >
              Pass
            </motion.span>
            <motion.span
              className={styles.stamp}
              data-kind="details"
              style={{ opacity: detailsInk, scale: detailsStamp, rotate: -3, x: "-50%" }}
            >
              Details
            </motion.span>
          </>
        )}
      </motion.div>
    </motion.div>
  );
}
