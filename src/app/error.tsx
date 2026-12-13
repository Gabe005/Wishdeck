"use client";

import Link from "next/link";
import { useEffect } from "react";
import { TableMessage, tableAction } from "@/components/states/TableMessage";
import styles from "./page.module.css";

/**
 * What any page shows when something on our side fails while drawing it: most often the
 * database not answering. (Steam being down has its own messages, on the import screen and
 * the card backs.) Production hides the error's details; the digest matches the server log.
 */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error("[page] failed to render", error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;

  return (
    <main className={styles.page}>
      <TableMessage
        kicker="Something broke on our side"
        title="Misdeal"
        role="alert"
        actions={
          <>
            <button type="button" className={tableAction.primary} onClick={() => retry()}>
              Try again
            </button>
            <Link href="/" className={tableAction.secondary}>
              Back to the deck
            </Link>
          </>
        }
      >
        <p>
          Our server couldn&apos;t finish laying out this page. It wasn&apos;t anything you did.
        </p>
        <p>Your swipes and your binder are kept. Trying again usually works.</p>
        {digest && <p className={styles.digest}>Error code {digest}</p>}
      </TableMessage>
    </main>
  );
}
