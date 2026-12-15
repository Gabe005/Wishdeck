"use client";

import { AnimatePresence, animate, motion, useMotionValue, useTransform } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { moreCardsAction, swipeAction, undoSwipeAction } from "@/app/actions";
import { rarityFor, type CardData } from "@/lib/cards/card";
import { levelFor, xpForSwipe } from "@/lib/progression/progression";
import { isSlowDown, waitInWords, type SlowDown } from "@/lib/rate-limit/rules";
import type { UnlockedAchievement } from "@/lib/progression/store";
import { useReduceMotion } from "@/components/MotionPreference";
import { setMotionChoice } from "@/lib/motion-preference";
import { isMuted, setMuted, sfx, subscribeMuted } from "@/lib/sfx/sfx";
import { buzz } from "@/lib/haptics";
import { storeUrl } from "@/lib/steam/open";
import { useOpenGame } from "@/components/steam/useOpenGame";
import { AccountHud } from "@/components/account/AccountHud";
import { TableMessage, tableAction } from "@/components/states/TableMessage";
import type { SteamAccount } from "@/lib/account/import";
import { CardBack, type BackAction } from "./CardBack";
import styles from "./deck.module.css";
import { loadDetails } from "./details-cache";
import {
  DETAILS_DISTANCE,
  StackCard,
  SWIPE_DISTANCE,
  type Direction,
  type Throw,
  type Zone,
} from "./StackCard";

/** Ask the server for more cards when this few are left. */
const REFILL_AT = 4;
const SETTLE = { type: "spring", stiffness: 500, damping: 38 } as const;

interface DeckProps {
  initialCards: CardData[];
  /** How many games are already on this person's want list. */
  initialWantCount: number;
  initialXp: number;
  /** The Steam account, once signed in (Milestone 3); null for guests. */
  account: SteamAccount | null;
}

interface Toast extends UnlockedAchievement {
  key: number;
  /** Achievements are gold-edged; notices (a swipe that didn't save) are plain. */
  kind: "achievement" | "notice";
}

/**
 * Where the next cards come from. "failed": the server didn't answer the last refill;
 * "exhausted": it answered with nothing left to deal (every game swiped or excluded);
 * "slow": it said slow down (the rate limit, ADR 0038).
 */
type Supply = "ok" | "failed" | "exhausted" | "slow";

/**
 * The swipe deck on its playmat (ADRs 0019, 0020). Right = want, left = pass, up = flip
 * the card to its back, tap = open on Steam; every gesture also has a button and a key.
 *
 * Cards are dealt from the deck pile; wanted cards fly into the collection slot. Swipes
 * earn XP and can unlock achievements; the server decides both, and the deck shows its
 * own estimate immediately so nothing waits on the network.
 */
export function Deck({ initialCards, initialWantCount, initialXp, account }: DeckProps) {
  const [cards, setCards] = useState(initialCards);
  const [history, setHistory] = useState<{ card: CardData; direction: Direction }[]>([]);
  const [exitThrow, setExitThrow] = useState<Throw>({
    direction: "pass",
    vx: 0,
    vy: 0,
    slot: null,
  });
  const [flippedCard, setFlippedCard] = useState<CardData | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [wantCount, setWantCount] = useState(initialWantCount);
  const [wantPulse, setWantPulse] = useState(0);
  const [lastWanted, setLastWanted] = useState<string | null>(null);
  const [xp, setXp] = useState(initialXp);
  const [xpGain, setXpGain] = useState<{ key: number; amount: number } | null>(null);
  const [levelUp, setLevelUp] = useState<{ key: number; level: number; title: string } | null>(
    null,
  );
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [supply, setSupply] = useState<Supply>(initialCards.length > 0 ? "ok" : "exhausted");
  const [slowWait, setSlowWait] = useState(0);
  const router = useRouter();
  // Swipes still being saved. The deck updates instantly, but the binder is rendered by the
  // server, so opening it waits for these first (or a just-wanted game would be missing).
  const saving = useRef(new Set<Promise<unknown>>());
  const track = useCallback(<T,>(promise: Promise<T>): Promise<T> => {
    saving.current.add(promise);
    const done = () => saving.current.delete(promise);
    promise.then(done, done);
    return promise;
  }, []);
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set());
  const seen = useRef(new Set(initialCards.map((c) => c.appid)));
  const loadingMore = useRef(false);
  const stackRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<HTMLAnchorElement>(null);
  const shownLevel = useRef(levelFor(initialXp).level);
  const xpRef = useRef(initialXp);
  // The mute setting lives in localStorage; on the server (and the first paint) it's "on".
  const muted = useSyncExternalStore(subscribeMuted, isMuted, () => false);
  const reduceMotion = useReduceMotion();
  const toastKey = useRef(0);
  const [, startTransition] = useTransition();
  const top = cards[0];
  const level = levelFor(xp);

  // The top card's drag, shared with what reacts to it: the table glow and the buttons.
  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);
  const wantGlow = useTransform(dragX, [0, 170], [0, 1]);
  const passGlow = useTransform(dragX, [-170, 0], [1, 0]);
  const wantSwell = useTransform(dragX, [0, SWIPE_DISTANCE], [1, 1.12]);
  const passSwell = useTransform(dragX, [-SWIPE_DISTANCE, 0], [1.12, 1]);
  const flipSwell = useTransform(dragY, [-DETAILS_DISTANCE, 0], [1.12, 1]);

  // Every XP change goes through here, which is also where a level-up is noticed.
  const commitXp = useCallback((next: number) => {
    xpRef.current = next;
    setXp(next);
    const reached = levelFor(next);
    if (reached.level > shownLevel.current) {
      setLevelUp({ key: Date.now(), level: reached.level, title: reached.title });
      sfx.levelUp();
      buzz([20, 60, 30]);
    }
    shownLevel.current = reached.level;
  }, []);

  // Warm the details for the top two cards, so flipping is instant.
  useEffect(() => {
    for (const card of cards.slice(0, 2)) loadDetails(card.appid).catch(() => {});
  }, [cards]);

  const refill = useCallback(async () => {
    if (loadingMore.current) return;
    loadingMore.current = true;
    try {
      const more = await moreCardsAction({ exclude: [...seen.current] });
      if (isSlowDown(more)) {
        setSlowWait(more.retryAfterSeconds);
        setSupply("slow");
        return;
      }
      const fresh = more.filter((card) => !seen.current.has(card.appid));
      for (const card of fresh) seen.current.add(card.appid);
      if (fresh.length > 0) sfx.deal();
      setCards((current) => [...current, ...fresh]);
      setSupply(fresh.length > 0 ? "ok" : "exhausted");
    } catch (error) {
      console.error("[deck] couldn't load more cards", error);
      setSupply("failed");
    } finally {
      loadingMore.current = false;
    }
  }, []);

  // Each swipe that leaves few cards asks again, so a failed refill retries on its own
  // while cards remain. Once the deck is empty, the message's button asks instead.
  useEffect(() => {
    if (cards.length <= REFILL_AT && cards.length > 0) void refill();
  }, [cards.length, refill]);
  useEffect(() => {
    if (cards.length === 0 && supply === "ok") void refill();
  }, [cards.length, supply, refill]);

  const settleDrag = useCallback(() => {
    animate(dragX, 0, SETTLE);
    animate(dragY, 0, SETTLE);
  }, [dragX, dragY]);

  const pushToast = useCallback((toast: Omit<Toast, "key">) => {
    const key = ++toastKey.current;
    setToasts((current) => [...current, { ...toast, key }]);
    window.setTimeout(() => setToasts((current) => current.filter((t) => t.key !== key)), 4200);
  }, []);

  const showToasts = useCallback(
    (unlocked: UnlockedAchievement[]) => {
      if (unlocked.length === 0) return;
      sfx.achievement();
      for (const achievement of unlocked) pushToast({ ...achievement, kind: "achievement" });
    },
    [pushToast],
  );

  /**
   * A swipe the server never saved (no connection, or the rate limit said slow down): the
   * card comes back on top, with its XP and its place in the binder count taken back, so
   * the deck never shows a choice that isn't stored.
   */
  const unswipe = useCallback(
    (card: CardData, direction: Direction, gained: number, slow?: SlowDown) => {
      setCards((current) =>
        current.some((c) => c.appid === card.appid) ? current : [card, ...current],
      );
      setHistory((h) => h.filter((entry) => entry.card.appid !== card.appid));
      commitXp(Math.max(0, xpRef.current - gained));
      if (direction === "want") setWantCount((n) => Math.max(0, n - 1));
      setAnnouncement(`Couldn't save that swipe. ${card.name} is back on top.`);
      pushToast(
        slow
          ? {
              id: "slow-down",
              kind: "notice",
              title: "Slow down",
              description: `That's faster than we can save. ${card.name} is back on top: wait ${waitInWords(slow.retryAfterSeconds)}, then swipe it again.`,
            }
          : {
              id: "unsaved",
              kind: "notice",
              title: "Not saved",
              description: `Lost the connection, so ${card.name} is back on top. Swipe it again.`,
            },
      );
    },
    [commitXp, pushToast],
  );

  const decide = useCallback(
    (direction: Direction, velocity = { x: direction === "want" ? 1600 : -1600, y: 0 }) => {
      const card = cards[0];
      if (!card) return;

      // Where's the collection slot, relative to the stack's centre? Wanted cards fly there.
      const stack = stackRef.current?.getBoundingClientRect();
      const slot = slotRef.current?.getBoundingClientRect();
      const slotOffset =
        direction === "want" && stack && slot
          ? {
              dx: slot.left + slot.width / 2 - (stack.left + stack.width / 2),
              dy: slot.top + slot.height / 2 - (stack.top + stack.height / 2),
            }
          : null;
      setExitThrow({ direction, vx: velocity.x, vy: velocity.y, slot: slotOffset });

      const gained = xpForSwipe(direction, rarityFor(card.popularityRank, card.catalogSize));
      commitXp(xpRef.current + gained);
      setXpGain({ key: Date.now(), amount: gained });
      setCards((current) => current.slice(1));
      setHistory((h) => [...h.slice(-49), { card, direction }]);
      setAnnouncement(
        `${direction === "want" ? "Added to your collection:" : "Passed on"} ${card.name}. +${gained} XP`,
      );
      if (direction === "want") {
        sfx.want();
        buzz(24);
        setWantCount((n) => n + 1);
        setLastWanted(card.headerImage);
        window.setTimeout(() => setWantPulse((n) => n + 1), 430); // as the card lands
      } else {
        sfx.pass();
        buzz(12);
      }
      settleDrag();

      startTransition(async () => {
        try {
          const progress = await track(
            swipeAction({ appid: card.appid, direction, localHour: new Date().getHours() }),
          );
          if (isSlowDown(progress)) {
            unswipe(card, direction, gained, progress);
            return;
          }
          commitXp(progress.xp); // the server's number is the real one
          showToasts(progress.unlocked);
        } catch (error) {
          console.error("[deck] couldn't save swipe", error);
          unswipe(card, direction, gained);
        }
      });
    },
    [cards, settleDrag, showToasts, commitXp, track, unswipe],
  );

  const undo = useCallback(() => {
    const last = history.at(-1);
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    setCards((current) => [last.card, ...current]);
    const lost = xpForSwipe(
      last.direction,
      rarityFor(last.card.popularityRank, last.card.catalogSize),
    );
    commitXp(Math.max(0, xpRef.current - lost));
    if (last.direction === "want") setWantCount((n) => Math.max(0, n - 1));
    setAnnouncement(`Brought back ${last.card.name}`);
    sfx.deal();
    startTransition(async () => {
      try {
        const total = await track(undoSwipeAction({ appid: last.card.appid }));
        if (isSlowDown(total)) {
          pushToast({
            id: "slow-down",
            kind: "notice",
            title: "Slow down",
            description: `Undo not saved. Wait ${waitInWords(total.retryAfterSeconds)}, then swipe ${last.card.name} again to make it count.`,
          });
        } else if (total !== null) commitXp(total);
      } catch (error) {
        console.error("[deck] couldn't undo swipe", error);
        pushToast({
          id: "unsaved",
          kind: "notice",
          title: "Undo not saved",
          description: `Lost the connection. Swipe ${last.card.name} again to make it count.`,
        });
      }
    });
  }, [history, commitXp, track, pushToast]);

  const flip = useCallback(
    (card: CardData) => {
      sfx.flip();
      buzz(10);
      setFlippedCard(card);
      settleDrag();
    },
    [settleDrag],
  );

  const unflip = useCallback(() => {
    sfx.flip();
    setFlippedCard(null);
  }, []);

  // Opens in the Steam app if it answers, else on the website (ADR 0022).
  const { open: openGame, notice: openNotice } = useOpenGame();
  const openOnSteam = useCallback(
    (card: CardData) => void openGame(card.appid, card.name),
    [openGame],
  );

  const backActions = useCallback(
    (card: CardData): BackAction[] => [
      { label: "Pass", onClick: () => (setFlippedCard(null), decide("pass")) },
      {
        label: "Open in Steam",
        kind: "steam",
        href: storeUrl(card.appid),
        onClick: () => openOnSteam(card),
      },
      { label: "Want", kind: "accent", onClick: () => (setFlippedCard(null), decide("want")) },
    ],
    [decide, openOnSteam],
  );

  const onZone = useCallback((zone: Zone) => {
    if (zone === "none") return;
    sfx.tick();
    buzz(8);
  }, []);

  const toggleMute = useCallback(() => setMuted(!isMuted()), []);

  const markRevealed = useCallback((appid: number) => {
    setRevealed((current) => new Set(current).add(appid));
  }, []);

  // Keyboard: ← pass, → want, ↑ flip, Enter open on Steam, Z undo, M mute, Esc flip back.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, select, video, [contenteditable]")) return;
      if (event.key === "m" || event.key === "M") return toggleMute();
      if (flippedCard) {
        if (event.key === "Escape") unflip();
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
          flip(top);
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
  }, [top, flippedCard, decide, undo, flip, unflip, openOnSteam, toggleMute]);

  const visible = cards.slice(0, 3);
  const firstDeal = history.length === 0;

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
        <div className={styles.hud}>
          {/* Your level opens your player card: the Gamer Type (Milestone 5). */}
          {/* Named by its content, not aria-label, so the spoken name contains the visible
              text (WCAG 2.5.3); the extra words are for screen readers only. */}
          <Link href="/me" className={styles.level}>
            <span className={styles.levelBadge}>LV {level.level}</span>
            <span className={styles.levelText}>
              <span className={styles.levelTitle}>
                <span className={styles.srOnly}> </span>
                {level.title}
                <span className={styles.srOnly}>
                  , {level.into} of {level.span} XP to the next level: your player card
                </span>
              </span>
              <span className={styles.xpBar} aria-hidden>
                <motion.span
                  initial={false}
                  animate={{ scaleX: level.progress }}
                  transition={{ type: "spring", stiffness: 160, damping: 22 }}
                />
              </span>
            </span>
            <AnimatePresence>
              {xpGain && (
                <motion.span
                  key={xpGain.key}
                  className={styles.xpFloat}
                  data-xp-float
                  initial={{ opacity: 1, y: 8 }}
                  animate={{ opacity: 0, y: -22 }}
                  transition={{ duration: 0.9, ease: "easeOut" }}
                  aria-hidden
                >
                  +{xpGain.amount} XP
                </motion.span>
              )}
            </AnimatePresence>
          </Link>
          <button
            type="button"
            className={styles.mute}
            onClick={toggleMute}
            aria-pressed={muted}
            aria-label={muted ? "Turn sound on" : "Turn sound off"}
            aria-keyshortcuts="M"
          >
            <svg viewBox="0 0 20 20" aria-hidden>
              <path d="M3 8h3l4-3.5v11L6 12H3z" fill="currentColor" />
              {muted ? (
                <path d="M13 7.5l5 5M18 7.5l-5 5" stroke="currentColor" strokeWidth="1.8" />
              ) : (
                <path
                  d="M13.5 7a4 4 0 0 1 0 6M15.8 4.8a7 7 0 0 1 0 10.4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                />
              )}
            </svg>
          </button>
          <button
            type="button"
            className={styles.mute}
            onClick={() => setMotionChoice(reduceMotion ? "full" : "reduced")}
            aria-pressed={!reduceMotion}
            aria-label={reduceMotion ? "Turn full animations on" : "Reduce animations"}
            title={reduceMotion ? "Animations: reduced" : "Animations: full"}
          >
            <svg viewBox="0 0 20 20" aria-hidden>
              <path
                d="M10 2.5c.5 3.8 3.7 7 7.5 7.5-3.8.5-7 3.7-7.5 7.5-.5-3.8-3.7-7-7.5-7.5 3.8-.5 7-3.7 7.5-7.5z"
                fill={reduceMotion ? "none" : "currentColor"}
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
        <div className={styles.accountSlot} data-signed-in={!!account}>
          <AccountHud account={account} />
        </div>
      </header>

      {/* The playmat: the deck pile you're dealt from, and your collection. */}
      <div className={styles.zones}>
        <div className={styles.pile} aria-hidden>
          <span className={styles.pileCards}>
            <i />
            <i />
            <i />
          </span>
          <span className={styles.zoneLabel}>Deck</span>
        </div>
        <span className={styles.zoneRule} aria-hidden>
          Play zone
        </span>
        <Link
          ref={slotRef}
          href="/binder"
          className={styles.collection}
          aria-label={`Binder: ${wantCount} ${wantCount === 1 ? "game" : "games"}`}
          onClick={(event) => {
            if (saving.current.size === 0) return;
            event.preventDefault();
            void Promise.allSettled([...saving.current]).then(() => router.push("/binder"));
          }}
        >
          <motion.span
            key={wantPulse}
            className={styles.collectionCard}
            initial={wantPulse > 0 ? { scale: 1.25 } : false}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 420, damping: 12 }}
          >
            {lastWanted && <Image src={lastWanted} alt="" fill sizes="60px" unoptimized />}
            <span className={styles.collectionCount} data-count={wantCount} />
          </motion.span>
          <span className={styles.zoneLabel}>Binder</span>
        </Link>
      </div>

      <div ref={stackRef} className={styles.stack}>
        {cards.length === 0 && supply === "ok" && (
          <p className={styles.empty}>Shuffling more games…</p>
        )}
        {cards.length === 0 && supply === "failed" && (
          <TableMessage
            className={styles.stackMessage}
            headingLevel={2}
            role="alert"
            kicker="Lost the connection"
            title="No answer"
            actions={
              <button
                type="button"
                className={tableAction.primary}
                onClick={() => setSupply("ok")} // the effect above asks again
              >
                Deal again
              </button>
            }
          >
            <p>
              The server didn&apos;t answer when we asked for more cards. Your swipes so far are
              saved.
            </p>
          </TableMessage>
        )}
        {cards.length === 0 && supply === "slow" && (
          <TableMessage
            className={styles.stackMessage}
            headingLevel={2}
            role="status"
            kicker="Slow down"
            title="Dealing too fast"
            actions={
              <button
                type="button"
                className={tableAction.primary}
                onClick={() => setSupply("ok")} // the effect above asks again
              >
                Deal again
              </button>
            }
          >
            <p>
              That&apos;s more cards than we deal in a minute. Wait {waitInWords(slowWait)}, then
              deal again. Your swipes so far are saved.
            </p>
          </TableMessage>
        )}
        {cards.length === 0 && supply === "exhausted" && (
          <TableMessage
            className={styles.stackMessage}
            headingLevel={2}
            role="status"
            kicker="End of the deck"
            title="You've seen them all"
            actions={
              <Link href="/binder" className={tableAction.primary}>
                Open your binder
              </Link>
            }
          >
            <p>
              Every game we could deal you has been swiped, owned or wishlisted. New games join the
              catalog every night.
            </p>
          </TableMessage>
        )}
        <AnimatePresence custom={exitThrow}>
          {visible
            .map((card, depth) => (
              <StackCard
                key={card.appid}
                card={card}
                depth={depth}
                dragX={dragX}
                dragY={dragY}
                flipped={depth === 0 && flippedCard?.appid === card.appid}
                reveal={
                  depth === 0 &&
                  rarityFor(card.popularityRank, card.catalogSize) === "holo" &&
                  !revealed.has(card.appid)
                }
                dealDelay={firstDeal ? (visible.length - 1 - depth) * 0.12 : 0}
                onDecide={decide}
                onDetails={() => flip(card)}
                onOpen={() => openOnSteam(card)}
                onZone={onZone}
                onRevealed={() => markRevealed(card.appid)}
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
          whileTap={{ scale: 0.92, y: 3 }}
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
          style={{ scale: flipSwell }}
          whileTap={{ scale: 0.92, y: 3 }}
          onClick={() => top && flip(top)}
          disabled={!top}
          aria-keyshortcuts="ArrowUp"
        >
          <svg viewBox="0 0 12 8" className={styles.chevron} aria-hidden>
            <path d="M1 7 6 2l5 5" fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          Flip
        </motion.button>
        <motion.button
          type="button"
          className={styles.control}
          data-kind="want"
          style={{ scale: wantSwell }}
          whileTap={{ scale: 0.92, y: 3 }}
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
          <kbd>←</kbd> pass · <kbd>↑</kbd> flip · <kbd>→</kbd> want · <kbd>M</kbd> sound · click a
          card to open it on Steam
        </p>
      </div>

      {/* Achievement toasts */}
      <div className={styles.toasts} aria-live="polite">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.key}
              className={styles.toast}
              data-kind={toast.kind}
              layout
              initial={{ opacity: 0, y: -24, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.95 }}
              transition={{ type: "spring", stiffness: 420, damping: 28 }}
            >
              <span className={styles.toastKicker}>
                {toast.kind === "achievement" ? "Achievement unlocked" : "Heads up"}
              </span>
              <span className={styles.toastTitle}>{toast.title}</span>
              <span className={styles.toastText}>{toast.description}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Level up */}
      <AnimatePresence>
        {levelUp && (
          <motion.div
            key={levelUp.key}
            className={styles.levelUp}
            initial={{ opacity: 0, scale: 0.6, rotate: -6 }}
            animate={{ opacity: 1, scale: 1, rotate: -3 }}
            exit={{ opacity: 0, scale: 1.1 }}
            transition={{ type: "spring", stiffness: 380, damping: 18 }}
            onAnimationComplete={() => window.setTimeout(() => setLevelUp(null), 1500)}
            role="status"
          >
            <span className={styles.levelUpKicker}>Level up</span>
            <span className={styles.levelUpLevel}>LV {levelUp.level}</span>
            <span className={styles.levelUpTitle}>{levelUp.title}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <p className={styles.srOnly} aria-live="polite">
        {announcement}
      </p>

      <CardBack card={flippedCard} onClose={unflip} actions={backActions} />
      {openNotice}
    </section>
  );
}
