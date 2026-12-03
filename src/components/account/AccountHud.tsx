"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { importFromSteamAction, signOutAction } from "@/app/actions";
import type { SteamAccount } from "@/lib/account/import";
import { PRIVACY_HELP } from "./privacy-help";
import styles from "./account.module.css";

/**
 * Sign-in in the deck's HUD (ADR 0030). Signed out: Valve's own "Sign in through Steam"
 * button, unchanged, served from Steam's CDN like the game art (ADR 0015). Signed in: your
 * Steam avatar, opening a small menu to refresh the import or sign out. A dot on the
 * avatar means Steam is hiding something we need (ADR 0028).
 */

const VALVE_BUTTON =
  "https://community.fastly.steamstatic.com/public/images/signinthroughsteam/sits_01.png";

export function AccountHud({ account }: { account: SteamAccount | null }) {
  if (!account) {
    // A plain link, not <Link>: the route sets a cookie, so it must never be prefetched.
    return (
      <a className={styles.signIn} href="/api/auth/steam">
        <Image src={VALVE_BUTTON} alt="Sign in through Steam" width={180} height={35} unoptimized />
      </a>
    );
  }
  return <AccountMenu initial={account} />;
}

function ago(iso: string | null, now: number): string {
  if (!iso) return "never";
  const minutes = Math.round((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
}

function AccountMenu({ initial }: { initial: SteamAccount }) {
  const [account, setAccount] = useState(initial);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const issue = account.issues[0];

  // Close on Escape (focus back to the chip) or a click anywhere else.
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      chip.current?.focus();
    }
    function onPointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  async function refresh() {
    setBusy(true);
    setMessage(null);
    const before = account.importedAt;
    const result = await importFromSteamAction();
    setBusy(false);
    setNow(Date.now());
    if (!result.ok) {
      setMessage("Steam didn't answer. Try again in a few minutes.");
      return;
    }
    setAccount(result.account);
    setMessage(
      result.account.importedAt === before
        ? "Checked under a minute ago already."
        : `Updated: ${result.account.report?.ownedCount.toLocaleString("en-US") ?? 0} games.`,
    );
  }

  return (
    <div ref={root} className={styles.account}>
      <button
        ref={chip}
        type="button"
        className={styles.chip}
        data-issue={!!issue}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => {
          setNow(Date.now());
          setOpen((o) => !o);
        }}
      >
        {account.avatarUrl ? (
          <Image src={account.avatarUrl} alt="" width={30} height={30} unoptimized />
        ) : (
          <span className={styles.monogram} aria-hidden="true">
            {Array.from(account.personaName?.trim() || "S")[0]!.toUpperCase()}
          </span>
        )}
        <span className={styles.chipName}>
          {account.personaName ?? "Steam account"}
          {issue && <span className={styles.srOnly}>: Steam is hiding some of your data</span>}
        </span>
      </button>

      {open && (
        <div id={menuId} className={styles.menu} data-account-menu>
          <p>
            Signed in through Steam as <strong>{account.personaName ?? "you"}</strong>
          </p>
          <p className={styles.menuMeta}>Library checked {ago(account.importedAt, now)}</p>
          {issue && (
            <p>
              {PRIVACY_HELP[issue].title}. <Link href="/import">See how to fix it</Link>
            </p>
          )}
          <div className={styles.menuGroup}>
            <button type="button" className={styles.menuButton} onClick={refresh} disabled={busy}>
              {busy ? "Refreshing…" : "Refresh from Steam"}
            </button>
            <p className={styles.menuMeta} role="status">
              {message}
            </p>
          </div>
          <form action={signOutAction}>
            <button type="submit" className={styles.menuButton}>
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
