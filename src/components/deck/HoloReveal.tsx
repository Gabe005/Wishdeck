"use client";

import { motion } from "motion/react";
import { useEffect, useEffectEvent } from "react";
import { sfx } from "@/lib/sfx/sfx";
import styles from "./deck.module.css";

/** Sixteen sparks flying out in a ring, each a little different. */
const SPARKS = Array.from({ length: 16 }, (_, i) => {
  const angle = (i / 16) * Math.PI * 2 + (i % 2) * 0.2;
  const distance = 150 + (i % 4) * 28;
  return {
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance * 1.25,
    delay: (i % 5) * 0.03,
    size: 14 + (i % 3) * 6,
    spin: (i % 2 ? 1 : -1) * 120,
  };
});

/**
 * The pack-pull moment when a Holo card (one of the least-reviewed 8%) reaches the top of
 * the deck: a flash of foil light, a ring of sparks, a "Holo pull" banner and a chime.
 */
export function HoloReveal({ onDone }: { onDone: () => void }) {
  // The parent passes a new callback every render. useEffectEvent always calls the latest
  // one without making the effect re-run, so the chime, vibration and timer happen once.
  const finish = useEffectEvent(onDone);
  useEffect(() => {
    sfx.holo();
    if ("vibrate" in navigator) navigator.vibrate([14, 50, 14]);
    const timer = window.setTimeout(() => finish(), 1700);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className={styles.reveal} aria-hidden>
      <motion.div
        className={styles.revealFlash}
        initial={{ opacity: 0.95 }}
        animate={{ opacity: 0 }}
        transition={{ duration: 0.8, ease: "easeOut" }}
      />
      {SPARKS.map((spark, i) => (
        <motion.svg
          key={i}
          viewBox="0 0 24 24"
          className={styles.spark}
          style={{ width: spark.size, height: spark.size }}
          initial={{ x: 0, y: 0, scale: 0, opacity: 1, rotate: 0 }}
          animate={{
            x: spark.x,
            y: spark.y,
            scale: [0, 1.2, 0.5],
            opacity: [1, 1, 0],
            rotate: spark.spin,
          }}
          transition={{ duration: 1.1, delay: spark.delay, ease: "easeOut" }}
        >
          <path d="M12 0c.6 6.2 5.8 11.4 12 12-6.2.6-11.4 5.8-12 12-.6-6.2-5.8-11.4-12-12C6.2 11.4 11.4 6.2 12 0z" />
        </motion.svg>
      ))}
      <motion.span
        className={styles.revealBanner}
        initial={{ scale: 0.4, opacity: 0, rotate: -10 }}
        animate={{ scale: [0.4, 1.18, 1, 1], opacity: [0, 1, 1, 0], rotate: -6 }}
        transition={{ duration: 1.6, times: [0, 0.18, 0.3, 1] }}
      >
        Holo pull
      </motion.span>
    </div>
  );
}
