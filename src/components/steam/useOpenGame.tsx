"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { openGame, storeUrl } from "@/lib/steam/open";
import styles from "./open-notice.module.css";

interface Blocked {
  appid: number;
  name: string;
}

/**
 * Opening games on Steam (ADR 0022), plus the notice for the one case that needs a person:
 * the Steam app didn't answer and the browser blocked the fallback tab. The notice offers
 * a plain link, which always works because clicking it is a fresh click.
 */
export function useOpenGame() {
  const [blocked, setBlocked] = useState<Blocked | null>(null);

  const open = useCallback(async (appid: number, name: string) => {
    setBlocked(null);
    if ((await openGame(appid)) === "blocked") setBlocked({ appid, name });
  }, []);

  const dismiss = useCallback(() => setBlocked(null), []);

  useEffect(() => {
    if (!blocked) return;
    const timer = window.setTimeout(dismiss, 9000);
    return () => window.clearTimeout(timer);
  }, [blocked, dismiss]);

  const notice = (
    <AnimatePresence>
      {blocked && (
        <motion.div
          key={blocked.appid}
          className={styles.notice}
          role="status"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
        >
          <span>Steam didn&apos;t open.</span>
          <a
            href={storeUrl(blocked.appid)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={dismiss}
          >
            Open {blocked.name} on the website ↗
          </a>
          <button type="button" aria-label="Dismiss" onClick={dismiss}>
            ×
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return { open, notice };
}
