"use client";

import { AnimatePresence, motion, useDragControls, type PanInfo } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { formatCount, type CardData } from "@/lib/cards/card";
import type { GameDetails } from "@/lib/details/details";
import { loadDetails } from "./details-cache";
import styles from "./details-sheet.module.css";
import { Gallery } from "./Gallery";

const SPRING = { type: "spring", stiffness: 380, damping: 36 } as const;
const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

interface DetailsSheetProps {
  card: CardData | null;
  onClose: () => void;
  onDecide: (direction: "want" | "pass") => void;
}

/**
 * The swipe-up details sheet (ADR 0016): makers, release and last patch, the review rating
 * with a link to read reviews on Steam, and the system requirements.
 */
export function DetailsSheet({ card, onClose, onDecide }: DetailsSheetProps) {
  return (
    <AnimatePresence>
      {card && <Sheet key={card.appid} card={card} onClose={onClose} onDecide={onDecide} />}
    </AnimatePresence>
  );
}

function Sheet({ card, onClose, onDecide }: DetailsSheetProps & { card: CardData }) {
  const [details, setDetails] = useState<GameDetails | null>(null);
  const [failed, setFailed] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragControls = useDragControls();

  useEffect(() => {
    let active = true;
    loadDetails(card.appid)
      .then((d) => active && setDetails(d))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [card.appid]);

  // Move focus into the sheet when it opens, and give it back when it closes.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    sheetRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  function onDragEnd(_event: unknown, { offset, velocity }: PanInfo) {
    if (offset.y > 120 || velocity.y > 600) onClose();
  }

  const year = details?.releasedAt ? new Date(details.releasedAt).getUTCFullYear() : null;
  const makers = details ? describeMakers(details.developers, details.publishers) : null;

  return (
    <>
      <motion.div
        className={styles.scrim}
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      />
      <motion.div
        ref={sheetRef}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="details-title"
        tabIndex={-1}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={SPRING}
        drag="y"
        dragControls={dragControls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.7 }}
        onDragEnd={onDragEnd}
      >
        {/* Drag from the handle (not the content) so scrolling the specs never closes it. */}
        <div
          className={styles.grip}
          onPointerDown={(event) => dragControls.start(event)}
          aria-hidden
        >
          <span className={styles.handle} />
        </div>

        <div className={styles.content}>
          {details ? (
            <Gallery media={details.media} title={card.name} />
          ) : (
            !failed && <div className={styles.gallerySkeleton} aria-hidden />
          )}
          <header className={styles.header}>
            <p className={styles.makers}>{makers ?? (failed ? "" : "Loading…")}</p>
            <h2 id="details-title" className={styles.title}>
              {card.name}
            </h2>
            <p className={styles.meta}>
              {year && <span>Released {year}</span>}
              {details &&
                (details.latestPatch ? (
                  <span>
                    Last patch{" "}
                    {details.latestPatch.url ? (
                      <a href={details.latestPatch.url} target="_blank" rel="noopener noreferrer">
                        {dateFormat.format(new Date(details.latestPatch.date))}
                      </a>
                    ) : (
                      dateFormat.format(new Date(details.latestPatch.date))
                    )}
                  </span>
                ) : (
                  <span>No patch notes on Steam</span>
                ))}
            </p>
          </header>

          <section className={styles.section} aria-labelledby="reviews-heading">
            <h3 id="reviews-heading" className={styles.sectionTitle}>
              Reviews
            </h3>
            <p className={styles.reviewLine}>
              <strong>{card.reviewLabel}</strong> · {card.reviewPct}% of{" "}
              {formatCount(card.reviewCount)} reviews positive
            </p>
            <a
              className={styles.link}
              href={`https://store.steampowered.com/app/${card.appid}/#app_reviews_hash`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Read reviews on Steam →
            </a>
          </section>

          <section className={styles.section} aria-labelledby="specs-heading">
            <h3 id="specs-heading" className={styles.sectionTitle}>
              {details?.requirements?.level === "minimum" ? "Minimum specs" : "Recommended specs"}
            </h3>
            {!details && !failed && <SpecsSkeleton />}
            {details?.requirements ? (
              <dl className={styles.specs}>
                {details.requirements.items.map((row, i) =>
                  row.label ? (
                    <div key={i} className={styles.spec}>
                      <dt>{row.label}</dt>
                      <dd>{row.value}</dd>
                    </div>
                  ) : (
                    <p key={i} className={styles.specNote}>
                      {row.value}
                    </p>
                  ),
                )}
              </dl>
            ) : (
              details && (
                <p className={styles.muted}>Steam doesn&apos;t list PC specs for this game.</p>
              )
            )}
            {(failed || details?.partial) && (
              <p className={styles.muted}>Some details couldn&apos;t load from Steam right now.</p>
            )}
          </section>
        </div>

        <footer className={styles.actions}>
          <button type="button" className={styles.action} onClick={() => onDecide("pass")}>
            Pass
          </button>
          <a className={styles.action} data-kind="steam" href={`steam://store/${card.appid}`}>
            Open in Steam
          </a>
          <button
            type="button"
            className={styles.action}
            data-kind="want"
            onClick={() => onDecide("want")}
          >
            Want
          </button>
        </footer>
      </motion.div>
    </>
  );
}

function describeMakers(developers: string[], publishers: string[]): string {
  const dev = developers.join(", ");
  const pub = publishers.filter((p) => !developers.includes(p)).join(", ");
  if (dev && pub) return `${dev} · published by ${pub}`;
  return dev || pub || "";
}

function SpecsSkeleton() {
  return (
    <div className={styles.skeleton} aria-hidden>
      {[70, 55, 80, 45].map((w) => (
        <span key={w} style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}
