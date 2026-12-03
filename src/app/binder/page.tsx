import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { currentUserId } from "@/app/_lib/session";
import { Binder } from "@/components/binder/Binder";
import { getBinder } from "@/lib/binder/binder";
import { getDb } from "@/lib/db";
import styles from "../page.module.css";

export const metadata: Metadata = {
  title: "Binder · Wishdeck",
  description: "Every game you swiped right on, sleeved in a 9-pocket binder.",
};

/** The want list as a binder (ADR 0021). The shell is prerendered; the cards stream in. */
export default function BinderPage() {
  return (
    <main className={styles.page}>
      <Suspense fallback={<p className={styles.loading}>Opening the binder…</p>}>
        <LoadedBinder />
      </Suspense>
    </main>
  );
}

async function LoadedBinder() {
  await connection();
  const userId = await currentUserId();
  const entries = userId ? await getBinder(getDb(), userId) : [];
  return <Binder initialEntries={entries} />;
}
