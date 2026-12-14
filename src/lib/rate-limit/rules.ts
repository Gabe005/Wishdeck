/**
 * Rate limits for our own Server Actions and API routes (ADR 0038). Pure rules only: the
 * counting lives in ./store.ts (Postgres) and the Next.js side in src/app/_lib/rate-limit.ts.
 *
 * Fixed windows: each key counts its hits in the current window (a minute, say), and the
 * count starts again at the next one. A burst at a window's edge can briefly reach twice
 * the limit; that's fine for the job, which is keeping a script from using up the free
 * Vercel and Neon quotas, not metering people precisely.
 *
 * Nothing here imports Node or React, so client components can use the SlowDown type.
 */

export interface Rule {
  /** Hits allowed per window. */
  limit: number;
  windowSeconds: number;
}

/**
 * What each limit protects, and how much a person could plausibly need. Every limit is
 * several times what fast, real use reaches, so only scripts should ever meet one.
 */
export const RULES = {
  /** A swipe: a fast swiper manages about one a second. */
  swipe: { limit: 90, windowSeconds: 60 },
  /** Dealing 10 more cards runs the recommender: the heaviest call we have. */
  deal: { limit: 30, windowSeconds: 60 },
  /** Starter-pick search, already debounced while typing. */
  search: { limit: 60, windowSeconds: 60 },
  /** Every other small write: undo, binder changes, starter picks, share links. */
  write: { limit: 60, windowSeconds: 60 },
  /** New guest accounts from one address (each first swipe without a cookie makes one). */
  guest: { limit: 20, windowSeconds: 600 },
  /** Steam sign-in: the start and the callback both count. */
  signin: { limit: 10, windowSeconds: 60 },
  /** The card-back details API (most answers come from Vercel's cache and never get here). */
  details: { limit: 120, windowSeconds: 60 },
  /** The health check. */
  health: { limit: 30, windowSeconds: 60 },
} as const satisfies Record<string, Rule>;

export type Bucket = keyof typeof RULES;

/** Who is being counted: a signed-in person or guest where there's a session, else an address. */
export type Subject = { userId: string } | { ip: string };

/** The answer an action returns instead of doing its work: "slow down, try again soon". */
export interface SlowDown {
  slowDown: true;
  retryAfterSeconds: number;
}

export function isSlowDown(value: unknown): value is SlowDown {
  return typeof value === "object" && value !== null && "slowDown" in value;
}

/** When the window containing `now` began. Windows are aligned to the epoch. */
export function windowStart(now: Date, windowSeconds: number): Date {
  const size = windowSeconds * 1000;
  return new Date(Math.floor(now.getTime() / size) * size);
}

/**
 * Is this hit (the `hits`-th in the window starting at `start`) allowed? If not, how long
 * until the window ends, rounded up to whole seconds and at least 1.
 */
export function verdict(rule: Rule, hits: number, start: Date, now: Date): SlowDown | null {
  if (hits <= rule.limit) return null;
  const endsAt = start.getTime() + rule.windowSeconds * 1000;
  return {
    slowDown: true,
    retryAfterSeconds: Math.max(1, Math.ceil((endsAt - now.getTime()) / 1000)),
  };
}

/**
 * The client's address from the request headers, or null if there's none to go by.
 *
 * On Vercel, `x-forwarded-for` is set by Vercel's edge, which overwrites anything the
 * client sent, and its first entry is the client. Elsewhere (the dev server, tests) the
 * header may be missing; then there's no address and address-based limits don't apply.
 */
export function clientIp(forwardedFor: string | null, realIp: string | null): string | null {
  const first = forwardedFor?.split(",")[0]?.trim();
  if (first) return first;
  return realIp?.trim() || null;
}

/** The text a key is made from, before hashing (store.ts stores only the hash). */
export function keySource(bucket: Bucket, subject: Subject): string {
  return "userId" in subject ? `${bucket}:user:${subject.userId}` : `${bucket}:ip:${subject.ip}`;
}

/** Old rows are cleared on roughly one hit in this many, so the table stays small. */
export const PRUNE_ONE_IN = 200;

/** Rows whose window began longer ago than this are deleted when pruning. */
export const PRUNE_AFTER_SECONDS = 24 * 60 * 60;

/** Whether this hit should also prune old rows. `random` is in [0, 1). */
export function shouldPrune(random: number): boolean {
  return random < 1 / PRUNE_ONE_IN;
}

/** "a few seconds", "20 seconds", "2 minutes": how long to wait, in words. */
export function waitInWords(seconds: number): string {
  if (seconds <= 5) return "a few seconds";
  if (seconds < 90) return `${Math.ceil(seconds / 5) * 5} seconds`;
  return `${Math.ceil(seconds / 60)} minutes`;
}
