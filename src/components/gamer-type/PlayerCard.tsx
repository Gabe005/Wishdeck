"use client";

import { useRef, type PointerEvent } from "react";
import type { Described } from "@/lib/gamer-type/copy";
import styles from "./player-card.module.css";

interface Props {
  described: Described;
  /** The line above the title: "Your Gamer Type", "Ada's Gamer Type"... */
  kicker: string;
  /** The type's number in the set, printed in the foot like a card's serial. */
  serial: { index: number; of: number };
}

/**
 * The Gamer Type player card (ADRs 0007, 0034): a holo card in the deck's print language,
 * with the type's name, three real stats, the copy and the modifier. With a mouse it tilts
 * toward the pointer and the foil moves with it, as the game cards do; it's motion you
 * cause yourself, so it runs under reduced motion too, but the slow drift doesn't.
 */
export function PlayerCard({ described: d, kicker, serial }: Props) {
  const ref = useRef<HTMLElement>(null);
  const frame = useRef(0);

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
      data-rarity="holo"
      aria-labelledby="player-card-title"
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      <div className={styles.frame}>
        <div className={styles.face}>
          <p className={styles.kicker}>{kicker}</p>
          <h1 id="player-card-title" className={styles.title}>
            {d.name}
          </h1>
          <p className={styles.tagline}>{d.tagline}</p>

          <dl className={styles.stats}>
            {d.stats.map((s) => (
              <div key={s.label} className={styles.stat}>
                <dt className={styles.statLabel}>{s.label}</dt>
                <dd className={styles.statValue}>{s.value}</dd>
              </div>
            ))}
          </dl>

          {d.topTags.length > 0 && (
            <ul className={styles.tags} aria-label="Your top tags">
              {d.topTags.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}

          <div className={styles.flavor}>
            <p>{d.body}</p>
            {d.modifier && <p className={styles.modifierLine}>{d.modifier.line}</p>}
          </div>

          <p className={styles.strip}>
            {d.modifier ? (
              <>
                <span className={styles.stripLabel}>Modifier</span> {d.modifier.name}
              </>
            ) : (
              <span className={styles.stripLabel}>No modifier</span>
            )}
          </p>

          <footer className={styles.foot}>
            <span>
              Type {String(serial.index).padStart(2, "0")} / {serial.of}
            </span>
            <span className={styles.wordmark}>Wishdeck</span>
          </footer>
        </div>
      </div>
      {d.provisional && (
        <p className={styles.stamp}>
          Provisional<span className={styles.srOnly}>: worked out from swipes, not playtime</span>
        </p>
      )}
      <div className={styles.glare} aria-hidden />
    </article>
  );
}
