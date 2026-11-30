"use client";

import Image from "next/image";
import { useRef, type PointerEvent } from "react";
import {
  formatCount,
  formatPrice,
  priceLabel,
  RARITY_LABEL,
  rarityFor,
  serialNumber,
  type CardData,
} from "@/lib/cards/card";
import styles from "./game-card.module.css";

interface GameCardProps {
  card: CardData;
  /** Load the art eagerly (the first cards on screen). */
  priority?: boolean;
  /** Tilt toward the mouse. Off in the swipe deck, where dragging moves the card instead. */
  tilt?: boolean;
}

/**
 * A game as a collectible card (ADR 0009). The frame's material comes from the Steam
 * review rating; everything inside is sized in container units, so the card scales as one
 * piece, like print. With a mouse, it tilts toward the pointer and catches a glare.
 */
export function GameCard({ card, priority = false, tilt = true }: GameCardProps) {
  const ref = useRef<HTMLElement>(null);
  const frame = useRef(0);
  const rarity = rarityFor(card.reviewScore);
  const price = priceLabel(card);
  const discounted = card.discountPct > 0 && card.originalPriceCents !== null;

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

          <div className={styles.art}>
            <Image
              src={card.headerImage}
              alt=""
              fill
              sizes="(max-width: 420px) 80vw, 320px"
              // Served straight from Steam's CDN: already small JPEGs, and it spares
              // Vercel's image-optimization quota (ADR 0015).
              unoptimized
              priority={priority}
            />
            {rarity === "holo" && <div className={styles.foil} aria-hidden />}
            <span className={styles.tier}>{RARITY_LABEL[rarity]}</span>
          </div>

          <p className={styles.typeLine}>{card.topTags.join(" · ")}</p>

          {/* Like a trading card's rules box: a fixed region, so short text reads as intended. */}
          <div className={styles.textBox}>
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
