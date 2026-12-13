import type { Metadata } from "next";
import Link from "next/link";
import { TableMessage, tableAction } from "@/components/states/TableMessage";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "Not found · Wishdeck" };

/** Any address that isn't a page of ours. (Shared player cards have their own answer.) */
export default function NotFound() {
  return (
    <main className={styles.page}>
      <TableMessage
        kicker="404"
        title="Not in this deck"
        actions={
          <Link href="/" className={tableAction.primary}>
            Deal me cards
          </Link>
        }
      >
        <p>There&apos;s no page at this address. The link may be mistyped or out of date.</p>
      </TableMessage>
    </main>
  );
}
