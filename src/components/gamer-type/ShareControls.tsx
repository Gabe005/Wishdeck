"use client";

import { useState, useSyncExternalStore } from "react";
import { shareTypeAction, stopSharingAction } from "@/app/actions";
import styles from "./gamer-type.module.css";

const noSubscribe = () => () => {};

/**
 * Share your card (ADR 0034, 4B): nothing is public until you press Share, which makes a
 * random /t/<code> link. Stop sharing deletes the code, so the old link dies for good.
 */
export function ShareControls({ initialCode }: { initialCode: string | null }) {
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // The site's address is only known in the browser; the server renders the path alone.
  const origin = useSyncExternalStore(
    noSubscribe,
    () => window.location.origin,
    () => "",
  );
  const url = code ? `${origin}/t/${code}` : null;

  async function share() {
    setBusy(true);
    setMessage("");
    const next = await shareTypeAction().catch(() => null);
    setBusy(false);
    if (!next) {
      setMessage("Couldn't make a link just now. Try again in a moment.");
      return;
    }
    setCode(next);
    setMessage("Link ready. Anyone with it can see this card.");
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Link copied.");
    } catch {
      setMessage("Couldn't copy: select the link and copy it yourself.");
    }
  }

  async function stop() {
    setBusy(true);
    await stopSharingAction().catch(() => {});
    setBusy(false);
    setCode(null);
    setMessage("Stopped sharing. The old link now shows “not found”.");
  }

  return (
    <section className={styles.panel} aria-labelledby="share-heading">
      <h2 id="share-heading" className={styles.panelTitle}>
        Share your card
      </h2>
      {url ? (
        <>
          <label className={styles.linkLabel} htmlFor="share-link">
            Your link
          </label>
          <input
            id="share-link"
            className={styles.link}
            readOnly
            value={url}
            onFocus={(event) => event.currentTarget.select()}
          />
          <div className={styles.actions}>
            <button type="button" className={styles.button} data-kind="primary" onClick={copy}>
              Copy link
            </button>
            <button type="button" className={styles.button} onClick={stop} disabled={busy}>
              Stop sharing
            </button>
          </div>
        </>
      ) : (
        <>
          <p className={styles.panelText}>
            Nothing is public until you press Share. You get a random link (your Steam profile
            isn&rsquo;t in it), and you can take it down whenever you like.
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.button}
              data-kind="primary"
              onClick={share}
              disabled={busy}
            >
              {busy ? "Making a link…" : "Share my card"}
            </button>
          </div>
        </>
      )}
      <p className={styles.status} role="status">
        {message}
      </p>
    </section>
  );
}
