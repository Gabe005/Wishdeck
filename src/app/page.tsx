import { Suspense } from "react";
import { connection } from "next/server";
import { checkDatabase } from "@/lib/db/health";

/**
 * Milestone 0 status page: proves the app runs and can reach the database.
 * Replaced by the swipe deck in Milestone 2.
 */
export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-6">
      <p className="text-chalk/60 font-mono text-xs tracking-[0.2em] uppercase">
        Milestone 0 · Setup
      </p>
      <h1 className="text-5xl font-black tracking-tight">Wishdeck</h1>
      <p className="text-chalk/80 text-lg leading-relaxed">
        Swipe through Steam games like a deck of cards. The deck arrives in Milestone 2. For now,
        this page proves the plumbing works.
      </p>
      <dl className="border-chalk/20 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-t pt-4 font-mono text-sm">
        <dt className="text-chalk/60">App</dt>
        <dd>running</dd>
        <dt className="text-chalk/60">Database</dt>
        <dd>
          {/* The shell above is prerendered; this part streams in at request time. */}
          <Suspense fallback="checking…">
            <DatabaseStatus />
          </Suspense>
        </dd>
      </dl>
    </main>
  );
}

async function DatabaseStatus() {
  // Opt out of prerendering: check the database on every request, not once at build time.
  await connection();
  const result = await checkDatabase();
  return result.ok ? <span>reachable · {result.latencyMs} ms</span> : <span>unreachable</span>;
}
