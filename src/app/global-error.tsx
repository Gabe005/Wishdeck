"use client";

import { useEffect } from "react";
import { Playmat } from "@/components/site/Playmat";
import { TableMessage, tableAction } from "@/components/states/TableMessage";
import { fontVariables } from "./fonts";
import "./globals.css";
import styles from "./page.module.css";

/**
 * The last resort: the root layout itself failed, so this replaces the whole document
 * (and has to bring its own <html>, <body>, fonts and styles). Every other failure gets
 * app/error.tsx, inside the normal layout.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error("[layout] failed to render", error);
  }, [error]);

  return (
    <html lang="en" className={`h-full antialiased ${fontVariables}`}>
      <body className="flex min-h-full flex-col">
        <title>Misdeal · Wishdeck</title>
        <Playmat />
        <main className={styles.page}>
          <TableMessage
            kicker="Something broke on our side"
            title="Misdeal"
            role="alert"
            actions={
              <button type="button" className={tableAction.primary} onClick={() => retry()}>
                Try again
              </button>
            }
          >
            <p>Wishdeck couldn&apos;t start this page. It wasn&apos;t anything you did.</p>
          </TableMessage>
        </main>
      </body>
    </html>
  );
}
