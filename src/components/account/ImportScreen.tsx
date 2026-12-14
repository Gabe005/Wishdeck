"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { importFromSteamAction, type ImportResult } from "@/app/actions";
import type { SteamAccount } from "@/lib/account/import";
import type { LoginProblem } from "@/lib/steam/openid";
import { PRIVACY_HELP, STEAM_PRIVACY_URL } from "./privacy-help";
import styles from "./account.module.css";

/**
 * The screen after signing in through Steam (ADR 0027): it runs the import while you
 * watch, then shows what it read, what changes in the deck, and how to fix anything Steam
 * kept private (ADR 0028). It's also where a failed sign-in explains itself.
 */

const LOGIN_PROBLEMS: Record<LoginProblem, { title: string; body: string }> = {
  cancelled: {
    title: "Sign-in cancelled",
    body: "Nothing changed. You're still swiping as before.",
  },
  expired: {
    title: "That sign-in expired",
    body: "It took too long, or it was started in another tab. Start again from here.",
  },
  refused: {
    title: "Steam couldn't confirm that sign-in",
    body: "So we didn't use it, and nothing changed. Please try again.",
  },
  steam_down: {
    title: "Steam isn't answering",
    body: "Its login service didn't reply, so we couldn't confirm who you are. Your swipes are safe: try again in a few minutes.",
  },
  too_many: {
    title: "Too many sign-ins at once",
    body: "Nothing changed, and your swipes are safe. Wait a minute, then try again.",
  },
};

const IMPORT_PROBLEMS: Record<Extract<ImportResult, { ok: false }>["problem"], string> = {
  steam_unavailable:
    "Steam didn't send your library just now. Your deck works as before; we'll try again on your next visit, or you can check again now.",
  not_configured:
    "This copy of Wishdeck has no Steam API key, so it can't read libraries. Your swipes and binder still work.",
  not_signed_in: "You're not signed in through Steam on this browser.",
};

const number = (n: number) => n.toLocaleString("en-US");

interface Props {
  problem: LoginProblem | null;
  merged: boolean;
  account: SteamAccount | null;
}

export function ImportScreen({ problem, merged, account: initialAccount }: Props) {
  const [account, setAccount] = useState(initialAccount);
  const [phase, setPhase] = useState<"reading" | "done">(problem || !account ? "done" : "reading");
  const [failure, setFailure] = useState<Extract<ImportResult, { ok: false }>["problem"] | null>(
    null,
  );
  const [stillCached, setStillCached] = useState(false);
  const started = useRef(false);

  async function runImport() {
    setPhase("reading");
    setFailure(null);
    const before = account?.importedAt ?? null;
    const result = await importFromSteamAction();
    if (result.ok) {
      setAccount(result.account);
      setStillCached(before !== null && result.account.importedAt === before);
    } else {
      setFailure(result.problem);
    }
    setPhase("done");
  }

  useEffect(() => {
    // Once, even though development mode runs effects twice.
    if (started.current || problem || !initialAccount) return;
    started.current = true;
    void runImport();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on arrival
  }, []);

  if (problem) {
    const copy = LOGIN_PROBLEMS[problem];
    return (
      <section className={styles.screen} aria-labelledby="import-title">
        <h1 id="import-title" className={styles.title}>
          {copy.title}
        </h1>
        <p className={styles.lede}>{copy.body}</p>
        <div className={styles.actions}>
          <a className={styles.button} data-kind="primary" href="/api/auth/steam">
            Try again
          </a>
          <Link className={styles.button} href="/">
            Back to the deck
          </Link>
        </div>
      </section>
    );
  }

  if (!account) {
    return (
      <section className={styles.screen} aria-labelledby="import-title">
        <h1 id="import-title" className={styles.title}>
          Not signed in
        </h1>
        <p className={styles.lede}>{IMPORT_PROBLEMS.not_signed_in}</p>
        <div className={styles.actions}>
          <a className={styles.button} data-kind="primary" href="/api/auth/steam">
            Sign in through Steam
          </a>
          <Link className={styles.button} href="/">
            Back to the deck
          </Link>
        </div>
      </section>
    );
  }

  const reading = phase === "reading";
  const report = reading ? null : account.report;
  const issues = reading || failure ? [] : account.issues;
  const hours = report ? Math.round(report.playtimeMinutes / 60) : 0;
  // A private profile or hidden game details hide the library and the wishlist alike:
  // there is nothing to count, so no sheet of zeros (ADR 0028).
  const nothingRead = !!report && (report.profile === "not_public" || report.library === "hidden");
  const title = reading
    ? "Reading your Steam library"
    : failure
      ? "Signed in"
      : nothingRead
        ? "Nothing imported yet"
        : "Library imported";

  return (
    <section className={styles.screen} aria-labelledby="import-title" aria-busy={reading}>
      <div className={styles.who}>
        {account.avatarUrl && (
          <Image
            className={styles.avatar}
            src={account.avatarUrl}
            alt=""
            width={44}
            height={44}
            unoptimized
          />
        )}
        <span className={styles.whoText}>
          Signed in through Steam as <strong>{account.personaName ?? "you"}</strong>
        </span>
      </div>

      <h1 id="import-title" className={styles.title}>
        {title}
      </h1>

      {merged && (
        <p className={styles.note}>
          The swipes and binder cards from this device are now part of your account.
        </p>
      )}

      <p className={styles.srOnly} role="status">
        {reading
          ? "Reading your Steam library…"
          : failure
            ? IMPORT_PROBLEMS[failure]
            : nothingRead
              ? "Steam kept your library private, so nothing was imported."
              : report
                ? `Import finished: ${number(report.ownedCount)} games, ${number(report.wishlistCount)} on your Steam wishlist.`
                : ""}
      </p>

      {failure ? (
        <p className={styles.lede}>{IMPORT_PROBLEMS[failure]}</p>
      ) : nothingRead ? null : (
        <dl className={styles.sheet}>
          <Stat label="Games owned" value={report ? number(report.ownedCount) : null} />
          <Stat
            label="Hours played"
            value={report ? (report.playtime === "hidden" ? "Hidden" : number(hours)) : null}
          />
          <Stat
            label="On your Steam wishlist"
            value={
              report
                ? report.wishlist === "hidden"
                  ? "Hidden"
                  : number(report.wishlistCount)
                : null
            }
          />
          <Stat
            label="Binder cards now On Steam"
            value={report ? number(report.newlyConfirmed) : null}
          />
        </dl>
      )}

      {report && !failure && <DeckChange report={report} />}

      {issues.map((issue) => {
        const help = PRIVACY_HELP[issue];
        return (
          <article key={issue} className={styles.issue} aria-labelledby={`issue-${issue}`}>
            <h2 id={`issue-${issue}`} className={styles.issueTitle}>
              {help.title}
            </h2>
            <p>{help.why} Your swipes keep working in the meantime.</p>
            <ol className={styles.steps}>
              {help.steps.map((step, i) =>
                i === 0 ? (
                  <li key={step}>
                    Open your{" "}
                    <a href={STEAM_PRIVACY_URL} target="_blank" rel="noopener noreferrer">
                      Steam privacy settings
                      <span className={styles.srOnly}> (opens in a new tab)</span> ↗
                    </a>
                    .
                  </li>
                ) : (
                  <li key={step}>{step}</li>
                ),
              )}
            </ol>
          </article>
        );
      })}

      {stillCached && issues.length > 0 && (
        <p className={styles.note}>
          Checked under a minute ago. Steam can take a moment to apply a privacy change: try again
          shortly.
        </p>
      )}

      <div className={styles.actions}>
        <Link className={styles.button} data-kind="primary" href="/" aria-disabled={reading}>
          Deal my deck
        </Link>
        {!reading && (issues.length > 0 || failure === "steam_unavailable") && (
          <button type="button" className={styles.button} onClick={() => void runImport()}>
            Check again
          </button>
        )}
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string | null }) {
  return (
    <div className={styles.stat}>
      <dt className={styles.statLabel}>{label}</dt>
      <dd className={styles.statValue}>{value ?? <span aria-label="loading">—</span>}</dd>
    </div>
  );
}

/** One sentence on what the import changes in the deck (ADR 0029). */
function DeckChange({ report }: { report: NonNullable<SteamAccount["report"]> }) {
  if (report.library !== "visible") return null;
  const skips = [
    `the ${number(report.ownedCount)} ${report.ownedCount === 1 ? "game" : "games"} you own`,
    report.wishlistCount > 0 &&
      `the ${number(report.wishlistCount)} already on your Steam wishlist`,
  ].filter(Boolean);
  return (
    <p className={styles.lede}>
      Your deck now skips {skips.join(" and ")}
      {report.playtime === "visible" && report.ownedInCatalog > 0
        ? ", and deals more games like the ones you've played most."
        : "."}
    </p>
  );
}
