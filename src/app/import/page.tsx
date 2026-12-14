import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { currentUserId } from "@/app/_lib/session";
import { ImportScreen } from "@/components/account/ImportScreen";
import { getSteamAccount } from "@/lib/account/import";
import { getDb } from "@/lib/db";
import type { LoginProblem } from "@/lib/steam/openid";
import styles from "../page.module.css";

export const metadata: Metadata = { title: "Steam import · Wishdeck" };

const PROBLEMS = new Set<LoginProblem>([
  "cancelled",
  "expired",
  "refused",
  "steam_down",
  "too_many",
]);

/**
 * Where Steam sign-in lands (ADR 0027): it imports your library while you watch, or
 * explains why a sign-in didn't work. The query string only selects one of four fixed
 * messages; nothing from it is ever shown as text.
 */
export default function ImportPage({ searchParams }: PageProps<"/import">) {
  return (
    <main className={styles.page}>
      <Suspense fallback={<p className={styles.loading}>Checking your sign-in…</p>}>
        <Landing searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Landing({ searchParams }: Pick<PageProps<"/import">, "searchParams">) {
  await connection();
  const params = await searchParams;
  const problem = PROBLEMS.has(params.problem as LoginProblem)
    ? (params.problem as LoginProblem)
    : null;
  const account = await getSteamAccount(getDb(), await currentUserId());
  return <ImportScreen problem={problem} merged={params.merged === "1"} account={account} />;
}
