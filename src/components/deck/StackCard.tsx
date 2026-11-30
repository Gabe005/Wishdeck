"use client";

import {
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useSpring,
  useTransform,
  useVelocity,
  type MotionValue,
  type PanInfo,
  type TargetAndTransition,
} from "motion/react";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { GameCard } from "@/components/card/GameCard";
import { useReduceMotion } from "@/components/MotionPreference";
import type { CardData } from "@/lib/cards/card";
import styles from "./deck.module.css";
import { loadDetails } from "./details-cache";
import { HoloReveal } from "./HoloReveal";

export type Direction = "want" | "pass";
export type Zone = "none" | "want" | "pass" | "details";

/** How a card leaves the deck: its direction, release speed, and where the collection is. */
export interface Throw {
  direction: Direction;
  vx: number;
  vy: number;
  /** Offset from the stack's center to the collection slot (wanted cards fly into it). */
  slot: { dx: number; dy: number } | null;
}

/** How far (px) or how fast (px/s) a drag must go to count as a swipe. */
export const SWIPE_DISTANCE = 110;
export const SWIPE_VELOCITY = 650;
export const DETAILS_DISTANCE = 90;

/** Snapping back overshoots a little, like a real card on a sprung mat. */
const SNAP = { type: "spring", stiffness: 380, damping: 17, mass: 0.8 } as const;
const STACK = { type: "spring", stiffness: 420, damping: 34, mass: 0.9 } as const;

interface StackCardProps {
  card: CardData;
  /** 0 = the top card; 1 and 2 sit underneath. */
  depth: number;
  /** Deck-wide drag values this card reports to while it's on top (glow, buttons). */
  dragX: MotionValue<number>;
  dragY: MotionValue<number>;
  /** The card is flipped over (its back is showing). */
  flipped: boolean;
  /** Play the Holo reveal when this card reaches the top. */
  reveal: boolean;
  /** Delay before this card is dealt from the pile (staggers the opening deal). */
  dealDelay: number;
  onDecide: (direction: Direction, velocity: { x: number; y: number }) => void;
  onDetails: () => void;
  onOpen: () => void;
  onZone: (zone: Zone) => void;
  onRevealed: () => void;
}

/**
 * One card in the stack, with physics:
 * - it pivots around where you grabbed it (grab the bottom and it tips the other way),
 * - it leans into how fast you move it,
 * - pulling up tips it back, as if starting to flip,
 * - let go short of a decision and it springs back with a little overshoot,
 * - a throw keeps the speed and angle it was released with.
 * The outer layer places it in the stack (and throws it); the inner layer follows the finger.
 */
export function StackCard({
  card,
  depth,
  dragX,
  dragY,
  flipped,
  reveal,
  dealDelay,
  onDecide,
  onDetails,
  onOpen,
  onZone,
  onRevealed,
}: StackCardProps) {
  const reduceMotion = useReduceMotion();
  const isTop = depth === 0;

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const pivot = useMotionValue(1); // +1 grabbed above the middle, -1 below
  const flipY = useMotionValue(0);
  const leanY = useSpring(useTransform(useVelocity(x), [-2400, 0, 2400], [-20, 0, 20]), {
    stiffness: 260,
    damping: 26,
  });
  const leanX = useSpring(useTransform(useVelocity(y), [-2400, 0, 2400], [14, 0, -14]), {
    stiffness: 260,
    damping: 26,
  });
  const tiltBack = useTransform(y, [-170, 0], [34, 0]);
  const rotate = useTransform(() => (x.get() / 320) * 18 * pivot.get());
  const rotateX = useTransform(() => leanX.get() + tiltBack.get());
  const rotateY = useTransform(() => leanY.get() + flipY.get());

  // The card underneath lifts a little as the top card is pulled away.
  const lift = useTransform(dragX, (v) => 1 + (Math.min(Math.abs(v), 220) / 220) * 0.045);

  const wantInk = useTransform(x, [24, SWIPE_DISTANCE], [0, 1]);
  const passInk = useTransform(x, [-SWIPE_DISTANCE, -24], [1, 0]);
  const detailsInk = useTransform(y, [-DETAILS_DISTANCE, -24], [1, 0]);
  const wantStamp = useTransform(wantInk, [0, 1], [1.7, 1]);
  const passStamp = useTransform(passInk, [0, 1], [1.7, 1]);
  const detailsStamp = useTransform(detailsInk, [0, 1], [1.5, 1]);

  const zone = useRef<Zone>("none");
  const dragged = useRef(false);
  const [screenshots, setScreenshots] = useState<string[]>([]);

  // Report the drag to the deck while on top, and tell it when a decision line is crossed.
  function track() {
    if (!isTop) return;
    const vx = x.get();
    const vy = y.get();
    dragX.set(vx);
    dragY.set(vy);
    const next: Zone =
      vx > SWIPE_DISTANCE
        ? "want"
        : vx < -SWIPE_DISTANCE
          ? "pass"
          : vy < -DETAILS_DISTANCE
            ? "details"
            : "none";
    if (next !== zone.current) {
      zone.current = next;
      onZone(next);
    }
  }
  useMotionValueEvent(x, "change", track);
  useMotionValueEvent(y, "change", track);

  // Turn edge-on while the back is showing (the back flips in over it), and back again.
  useEffect(() => {
    if (reduceMotion) return flipY.set(flipped ? 90 : 0);
    animate(flipY, flipped ? 90 : 0, {
      duration: flipped ? 0.16 : 0.32,
      ease: flipped ? "easeIn" : "easeOut",
    });
  }, [flipped, flipY, reduceMotion]);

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

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    pivot.set(event.clientY < rect.top + rect.height / 2 ? 1 : -1);
  }

  function onDragEnd(_event: unknown, { offset, velocity }: PanInfo) {
    const throwIt = (direction: Direction) => {
      if (direction === "want") {
        // Wanted cards fly into the collection slot: re-centre on the way so they land in it.
        animate(x, 0, { duration: 0.45, ease: "easeIn" });
        animate(y, 0, { duration: 0.45, ease: "easeIn" });
      }
      onDecide(direction, velocity);
    };
    if (offset.x > SWIPE_DISTANCE || velocity.x > SWIPE_VELOCITY) return throwIt("want");
    if (offset.x < -SWIPE_DISTANCE || velocity.x < -SWIPE_VELOCITY) return throwIt("pass");
    if (offset.y < -DETAILS_DISTANCE || velocity.y < -SWIPE_VELOCITY) onDetails();
    animate(x, 0, SNAP);
    animate(y, 0, SNAP);
  }

  // A tap opens the game on Steam, but only a real tap: any dragging during the press makes
  // it a drag, even one that ends back where it started.
  function onTap() {
    if (dragged.current || Math.abs(x.get()) > 6 || Math.abs(y.get()) > 6) return;
    onOpen();
  }

  return (
    <motion.div
      className={styles.slot}
      style={{ zIndex: 10 - depth }}
      // The same on server and client (no window, no preference), so hydration matches.
      // With reduced animation, MotionConfig skips the movement and only fades the card in.
      initial={{ x: DEAL_FROM.x, y: DEAL_FROM.y, scale: 0.3, rotate: -16, opacity: 0 }}
      animate={{ x: 0, y: depth * 16, scale: 1 - depth * 0.045, rotate: 0, opacity: 1 }}
      transition={{ ...STACK, delay: dealDelay }}
      exit="leave"
      variants={{ leave: (t: Throw) => leaveTo(t, Boolean(reduceMotion)) }}
      aria-hidden={!isTop}
    >
      <motion.div style={{ scale: depth === 1 ? lift : 1 }}>
        <motion.div
          className={styles.draggable}
          style={{
            x,
            y,
            // Direct manipulation: the card turns under your finger even with reduced
            // animation, because you are the one moving it.
            rotate,
            rotateX,
            rotateY,
            transformPerspective: 900,
          }}
          drag={isTop && !flipped}
          dragElastic={{ left: 0.9, right: 0.9, top: 0.75, bottom: 0.25 }}
          dragMomentum={false}
          onPointerDown={onPointerDown}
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
            cycle={isTop && !flipped}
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
                Flip
              </motion.span>
            </>
          )}
          {reveal && <HoloReveal onDone={onRevealed} />}
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

/** Where new cards are dealt from: the deck pile, up and to the left of the stack. */
const DEAL_FROM = { x: -170, y: -250 };

/** The exit path for a card leaving the deck. */
function leaveTo({ direction, vx, vy, slot }: Throw, reduceMotion: boolean): TargetAndTransition {
  if (reduceMotion) return { opacity: 0, transition: { duration: 0.15 } };

  if (direction === "want" && slot) {
    // Into the collection slot, speeding up as it goes, shrinking to fit.
    return {
      x: slot.dx,
      y: slot.dy,
      scale: 0.14,
      rotate: 10,
      opacity: 0.9,
      transition: { duration: 0.5, ease: [0.5, 0, 0.75, 0] },
    };
  }

  // A throw: keep the release speed, carry on off-screen, spin with the force of it.
  const sign = direction === "want" ? 1 : -1;
  const distance = window.innerWidth + 360;
  const speed = Math.max(Math.abs(vx), 1400);
  const duration = Math.min(0.55, Math.max(0.22, distance / speed));
  return {
    x: sign * distance,
    y: vy * duration * 0.5,
    rotate: sign * (24 + Math.min(Math.abs(vx), 3000) / 90),
    transition: { duration, ease: [0.15, 0.55, 0.4, 1] },
  };
}
