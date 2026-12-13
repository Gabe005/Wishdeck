"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  formatCount,
  formatPrice,
  priceLabel,
  RARITY_LABEL,
  reasonParts,
  rarityFor,
  serialNumber,
  starsFor,
  type CardData,
} from "@/lib/cards/card";
import { shouldReduceMotion } from "@/lib/motion-preference";
import styles from "./game-card.module.css";

interface GameCardProps {
  card: CardData;
  /** Load the art eagerly (the first cards on screen). */
  eager?: boolean;
  /** Tilt toward the mouse. Off in the swipe deck, where dragging moves the card instead. */
  tilt?: boolean;
  /** Screenshots to cycle through in the art window after the banner (ADR 0017). */
  screenshots?: string[];
  /** Cycle the art window through the banner and screenshots. On for the deck's top card. */
  cycle?: boolean;
}

/** How long each image stays in the art window, and the pause before the first change. */
const CYCLE_MS = 3200;
const FIRST_CHANGE_MS = 2200;

/**
 * A game as a collectible card (ADR 0009). The frame's material comes from the Steam
 * review rating; everything inside is sized in container units, so the card scales as one
 * piece, like print. With a mouse, it tilts toward the pointer and catches a glare.
 */
export function GameCard({
  card,
  eager = false,
  tilt = true,
  screenshots = [],
  cycle = false,
}: GameCardProps) {
  const ref = useRef<HTMLElement>(null);
  const frame = useRef(0);
  const rarity = rarityFor(card.popularityRank, card.catalogSize);
  const stars = starsFor(card.reviewPct);
  const price = priceLabel(card);
  const discounted = card.discountPct > 0 && card.originalPriceCents !== null;
  const reason = reasonParts(card.reason);

  const art = [card.headerImage, ...screenshots.slice(0, 3)];
  const [artIndex, setArtIndex] = useState(0);

  // Cycle the art window: banner first (it carries the game's logo), then screenshots.
  useEffect(() => {
    if (!cycle || art.length < 2) return;
    if (shouldReduceMotion()) return;
    let interval: number | undefined;
    const start = window.setTimeout(() => {
      setArtIndex(1);
      interval = window.setInterval(() => setArtIndex((i) => (i + 1) % art.length), CYCLE_MS);
    }, FIRST_CHANGE_MS);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(interval);
      setArtIndex(0);
    };
  }, [cycle, art.length]);

  // Pointer position -> CSS variables (no React re-render: this runs every mouse move).
  // Touch input is left to the swipe gesture.
  function onPointerMove(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== "mouse") return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      el.style.setProperty("--px", px.toFixed(3));
      el.style.setProperty("--py", py.toFixed(3));
      el.dataset.tilting = "";
    });
  }

  function onPointerLeave() {
    cancelAnimationFrame(frame.current);
    const el = ref.current;
    if (!el) return;
    el.style.removeProperty("--px");
    el.style.removeProperty("--py");
    delete el.dataset.tilting;
  }

  return (
    <article
      ref={ref}
      className={styles.card}
      data-rarity={rarity}
      aria-label={`${card.name}. ${card.reviewLabel}, ${card.reviewPct}% positive. ${price ?? "Price unavailable"}.`}
      onPointerMove={tilt ? onPointerMove : undefined}
      onPointerLeave={tilt ? onPointerLeave : undefined}
    >
      <div className={styles.frame}>
        <div className={styles.face}>
          <h2 className={styles.title} data-long={card.name.length > 24 ? "" : undefined}>
            {card.name}
          </h2>

          {/* Level stars: the review score, out of 10 (ADR 0019). */}
          <p
            className={styles.stars}
            role="img"
            aria-label={`${stars} of 10 stars: ${card.reviewPct}% positive reviews`}
          >
            {Array.from({ length: stars }, (_, i) => (
              <svg key={i} viewBox="0 0 24 24" className={styles.star} aria-hidden>
                <path d="M12 1.8l3.1 6.6 7.1.9-5.2 4.9 1.3 7.1L12 17.8l-6.3 3.5 1.3-7.1-5.2-4.9 7.1-.9z" />
              </svg>
            ))}
          </p>

          <div className={styles.art}>
            {art.map((src, i) => (
              <Image
                key={src}
                src={src}
                alt=""
                fill
                sizes="(max-width: 420px) 80vw, 320px"
                // Served straight from Steam's CDN: already small JPEGs, and it spares
                // Vercel's image-optimization quota (ADR 0015).
                unoptimized
                loading={eager && i === 0 ? "eager" : "lazy"}
                fetchPriority={eager && i === 0 ? "high" : undefined}
                className={styles.artLayer}
                data-active={i === artIndex ? "" : undefined}
              />
            ))}
            {rarity === "holo" && <div className={styles.foil} aria-hidden />}
            <span className={styles.tier}>{RARITY_LABEL[rarity]}</span>
            {cycle && art.length > 1 && (
              <span className={styles.artProgress} aria-hidden>
                {art.map((src, i) => (
                  <span key={src} data-active={i === artIndex ? "" : undefined} />
                ))}
              </span>
            )}
          </div>

          {card.topTags.length > 0 && (
            <ul className={styles.tags} aria-label="Tags">
              {card.topTags.map((tag) => (
                <li key={tag} className={styles.tag}>
                  {tag}
                </li>
              ))}
            </ul>
          )}

          {/* Like a trading card's rules box: a fixed region, so short text reads as intended. */}
          <div className={styles.textBox} data-reason={reason ? "" : undefined}>
            {/* Why the deck dealt it (ADRs 0006, 0033), set like a card's reminder text. */}
            {reason && (
              <p className={styles.reason} data-kind={card.reason!.kind}>
                {reason.lead} <b>{reason.tags}</b>
              </p>
            )}
            <p className={styles.flavor}>{card.shortDescription}</p>
            <div className={styles.review}>
              <span className={styles.reviewLabel}>{card.reviewLabel}</span>
              <span className={styles.reviewStats}>
                {card.reviewPct}% · {formatCount(card.reviewCount)}
              </span>
            </div>
          </div>

          <div className={styles.strip}>
            <span className={styles.price}>{price ?? "—"}</span>
            {discounted && (
              <>
                <s className={styles.original}>{formatPrice(card.originalPriceCents!)}</s>
                <span className={styles.discount}>−{card.discountPct}%</span>
              </>
            )}
          </div>

          <footer className={styles.foot}>
            <span>{serialNumber(card.popularityRank, card.catalogSize)}</span>
            <span>Wishdeck</span>
          </footer>
        </div>
      </div>
      <div className={styles.glare} aria-hidden />
    </article>
  );
}
