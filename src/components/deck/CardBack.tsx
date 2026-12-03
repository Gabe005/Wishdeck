"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import {
  formatCount,
  RARITY_LABEL,
  rarityFor,
  serialNumber,
  starsFor,
  type CardData,
} from "@/lib/cards/card";
import type { GameDetails } from "@/lib/details/details";
import { compactAgo, freshness, FRESHNESS, relativeTime } from "@/lib/details/freshness";
import type { Requirement } from "@/lib/details/requirements";
import styles from "./card-back.module.css";
import { loadDetails } from "./details-cache";
import { Gallery } from "./Gallery";

/** A button in the card back footer. The deck shows Pass / Open / Want; the binder its own. */
export interface BackAction {
  label: string;
  onClick: () => void;
  /** "steam": the wider middle button. "accent": the filled red button. */
  kind?: "steam" | "accent";
  /** Makes it a real link (middle-click, copy link); a plain click still runs onClick. */
  href?: string;
  /** For a button whose job is done, e.g. "Sent to Steam". */
  disabled?: boolean;
}

interface CardBackProps {
  card: CardData | null;
  onClose: () => void;
  actions: (card: CardData) => BackAction[];
}

/**
 * The back of the card (ADR 0020): swiping up flips the card over to a stat sheet with the
 * media gallery, stat blocks, credits and the system "loadout".
 */
export function CardBack({ card, onClose, actions }: CardBackProps) {
  return (
    <AnimatePresence>
      {card && <Back key={card.appid} card={card} onClose={onClose} actions={actions} />}
    </AnimatePresence>
  );
}

const FLIP = { type: "spring", stiffness: 240, damping: 24, mass: 0.9 } as const;

function Back({ card, onClose, actions }: CardBackProps & { card: CardData }) {
  const [details, setDetails] = useState<GameDetails | null>(null);
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const rarity = rarityFor(card.popularityRank, card.catalogSize);
  const stars = starsFor(card.reviewPct);

  useEffect(() => {
    let active = true;
    loadDetails(card.appid)
      .then((d) => active && setDetails(d))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [card.appid]);

  // Move focus into the card back when it opens, and give it back when it closes.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => previous?.focus?.();
  }, []);

  const released = details?.releasedAt ? new Date(details.releasedAt) : null;
  const patch = details?.latestPatch ? new Date(details.latestPatch.date) : null;
  const fresh = freshness(patch);

  return (
    <motion.div
      className={styles.overlay}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <motion.div
        ref={dialog}
        className={styles.card}
        data-rarity={rarity}
        role="dialog"
        aria-modal="true"
        aria-labelledby="back-title"
        tabIndex={-1}
        style={{ transformPerspective: 1400 }}
        initial={{ rotateY: -105, scale: 0.7, opacity: 0 }}
        animate={{ rotateY: 0, scale: 1, opacity: 1 }}
        exit={{ rotateY: 105, scale: 0.7, opacity: 0, transition: { duration: 0.22 } }}
        transition={FLIP}
      >
        <div className={styles.frame}>
          <div className={styles.face}>
            <header className={styles.top}>
              <span className={styles.badge}>{RARITY_LABEL[rarity]}</span>
              <span className={styles.serial}>
                {serialNumber(card.popularityRank, card.catalogSize)}
              </span>
              <button type="button" className={styles.flipBack} onClick={onClose}>
                <svg viewBox="0 0 16 16" aria-hidden>
                  <path
                    d="M3 8a5 5 0 1 0 1.6-3.7M3 2.5v2.8h2.8"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  />
                </svg>
                Flip back
              </button>
            </header>

            <div className={styles.scroll}>
              {details ? (
                <Gallery media={details.media} title={card.name} />
              ) : (
                !failed && <div className={styles.gallerySkeleton} aria-hidden />
              )}

              <h2 id="back-title" className={styles.title}>
                {card.name}
              </h2>
              <p className={styles.stars} role="img" aria-label={`${stars} of 10 stars`}>
                {Array.from({ length: stars }, (_, i) => (
                  <svg key={i} viewBox="0 0 24 24" aria-hidden>
                    <path d="M12 1.8l3.1 6.6 7.1.9-5.2 4.9 1.3 7.1L12 17.8l-6.3 3.5 1.3-7.1-5.2-4.9 7.1-.9z" />
                  </svg>
                ))}
              </p>
              {details && (
                <Credits developers={details.developers} publishers={details.publishers} />
              )}

              <section className={styles.stats} aria-label="Stats">
                <Stat label="Rating" value={`${card.reviewPct}%`} note={card.reviewLabel}>
                  <span className={styles.gauge}>
                    <motion.span
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: card.reviewPct / 100 }}
                      transition={{ delay: 0.25, type: "spring", stiffness: 120, damping: 20 }}
                    />
                  </span>
                </Stat>
                <Stat
                  label="Reviews"
                  value={formatCount(card.reviewCount)}
                  note={
                    rarity === "holo" || rarity === "gold" ? "A hidden gem" : "Players weighed in"
                  }
                />
                <Stat
                  label="Released"
                  value={released ? String(released.getUTCFullYear()) : "—"}
                  note={released ? relativeTime(released) : details ? "Date unknown" : "…"}
                />
                <Stat
                  label="Last patch"
                  value={patch ? compactAgo(patch) : details ? "—" : "…"}
                  note={FRESHNESS[fresh].label}
                  href={details?.latestPatch?.url ?? undefined}
                >
                  <span className={styles.meter} data-level={fresh} aria-hidden>
                    {[1, 2, 3, 4].map((bar) => (
                      <span key={bar} data-on={bar <= FRESHNESS[fresh].bars ? "" : undefined} />
                    ))}
                  </span>
                </Stat>
              </section>

              <section className={styles.loadout} aria-labelledby="loadout-title">
                <h3 id="loadout-title" className={styles.sectionTitle}>
                  {details?.requirements?.level === "minimum"
                    ? "Minimum loadout"
                    : "Recommended loadout"}
                </h3>
                {!details && !failed && <div className={styles.chipsSkeleton} aria-hidden />}
                {details?.requirements ? (
                  <ul className={styles.chips}>
                    {details.requirements.items.map((row, i) => (
                      <SpecChip key={i} row={row} />
                    ))}
                  </ul>
                ) : (
                  details && (
                    <p className={styles.muted}>Steam doesn&apos;t list PC specs for this game.</p>
                  )
                )}
                {(failed || details?.partial) && (
                  <p className={styles.muted}>
                    Some details couldn&apos;t load from Steam right now.
                  </p>
                )}
              </section>

              <a
                className={styles.reviewsLink}
                href={`https://store.steampowered.com/app/${card.appid}/#app_reviews_hash`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Read reviews on Steam →
              </a>
            </div>

            <footer className={styles.actions}>
              {actions(card).map((action) =>
                action.href ? (
                  <a
                    key={action.label}
                    className={styles.action}
                    data-kind={action.kind}
                    href={action.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => {
                      event.preventDefault();
                      action.onClick();
                    }}
                  >
                    {action.label}
                  </a>
                ) : (
                  <button
                    key={action.label}
                    type="button"
                    className={styles.action}
                    data-kind={action.kind}
                    disabled={action.disabled}
                    onClick={action.onClick}
                  >
                    {action.label}
                  </button>
                ),
              )}
            </footer>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

function Stat({
  label,
  value,
  note,
  href,
  children,
}: {
  label: string;
  value: string;
  note: string;
  href?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={styles.stat}>
      <span className={styles.statLabel}>{label}</span>
      <span className={styles.statValue}>
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer">
            {value}
          </a>
        ) : (
          value
        )}
      </span>
      {children}
      <span className={styles.statNote}>{note}</span>
    </div>
  );
}

function Credits({ developers, publishers }: { developers: string[]; publishers: string[] }) {
  const pub = publishers.filter((p) => !developers.includes(p));
  if (developers.length === 0 && pub.length === 0) return null;
  return (
    <dl className={styles.credits}>
      {developers.length > 0 && (
        <div>
          <dt>Developed by</dt>
          <dd>{developers.join(", ")}</dd>
        </div>
      )}
      {pub.length > 0 && (
        <div>
          <dt>Published by</dt>
          <dd>{pub.join(", ")}</dd>
        </div>
      )}
    </dl>
  );
}

type SpecKind = "os" | "cpu" | "ram" | "gpu" | "disk" | "dx" | "net" | "note";

function specKind(label: string | null): SpecKind {
  const l = (label ?? "").toLowerCase();
  if (/\bos\b|operating/.test(l)) return "os";
  if (/processor|cpu/.test(l)) return "cpu";
  if (/memory|ram/.test(l)) return "ram";
  if (/graphics|video|gpu/.test(l)) return "gpu";
  if (/storage|hard|disk|space/.test(l)) return "disk";
  if (/directx|vulkan|opengl/.test(l)) return "dx";
  if (/network|internet/.test(l)) return "net";
  return "note";
}

const ICONS: Record<SpecKind, string> = {
  os: "M2 4h12v8H2zM5 14h6M8 12v2",
  cpu: "M4 4h8v8H4zM6 1v3M10 1v3M6 12v3M10 12v3M1 6h3M1 10h3M12 6h3M12 10h3",
  ram: "M1 5h14v6H1zM4 11v2M7 11v2M10 11v2M13 11v2M4 7h2v2H4zM8 7h2v2H8z",
  gpu: "M1 4h14v8H1zM1 12v2M10 8a2 2 0 1 0-4 0 2 2 0 0 0 4 0",
  disk: "M2 3h12v10H2zM2 9h12M11 11h1",
  dx: "M3 3l10 10M13 3L3 13",
  net: "M2 6a9 9 0 0 1 12 0M4.5 8.5a5.5 5.5 0 0 1 7 0M7 11a2 2 0 0 1 2 0",
  note: "M3 2h7l3 3v9H3zM6 7h5M6 10h5",
};

function SpecChip({ row }: { row: Requirement }) {
  const kind = specKind(row.label);
  return (
    <li className={styles.chip} data-kind={kind}>
      <svg viewBox="0 0 16 16" className={styles.chipIcon} aria-hidden>
        <path
          d={ICONS[kind]}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
      <span className={styles.chipText}>
        {row.label && <span className={styles.chipLabel}>{row.label}</span>}
        <span className={styles.chipValue}>{row.value}</span>
      </span>
    </li>
  );
}
