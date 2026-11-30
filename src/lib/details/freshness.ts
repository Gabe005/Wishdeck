/**
 * Helpers for the card back's stat blocks: "3 days ago", and how actively a game is being
 * updated, judged by its latest patch notes (ADR 0016).
 */

const DAY = 24 * 60 * 60 * 1000;

/** "today", "yesterday", "12 days ago", "4 months ago", "3 years ago". */
export function relativeTime(date: Date, now: number = Date.now()): string {
  const days = Math.floor((now - date.getTime()) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 45) return `${days} days ago`;
  const months = Math.round(days / 30.44);
  if (months < 18) return `${months} months ago`;
  return `${Math.round(days / 365.25)} years ago`;
}

export type Freshness = "fresh" | "active" | "quiet" | "dormant" | "unknown";

/** How recently the developer shipped a patch: 4 bars (fresh) down to 0 (unknown). */
export const FRESHNESS: Record<Freshness, { bars: number; label: string }> = {
  fresh: { bars: 4, label: "Fresh" },
  active: { bars: 3, label: "Active" },
  quiet: { bars: 2, label: "Quiet" },
  dormant: { bars: 1, label: "Dormant" },
  unknown: { bars: 0, label: "No patch notes" },
};

export function freshness(lastPatch: Date | null, now: number = Date.now()): Freshness {
  if (!lastPatch) return "unknown";
  const days = (now - lastPatch.getTime()) / DAY;
  if (days < 30) return "fresh";
  if (days < 180) return "active";
  if (days < 730) return "quiet";
  return "dormant";
}

/** A shorter "ago" for big stat numbers: "today", "12d ago", "4 mo ago", "6 yrs ago". */
export function compactAgo(date: Date, now: number = Date.now()): string {
  const days = Math.floor((now - date.getTime()) / DAY);
  if (days <= 0) return "today";
  if (days < 45) return `${days}d ago`;
  const months = Math.round(days / 30.44);
  if (months < 18) return `${months} mo ago`;
  const years = Math.round(days / 365.25);
  return `${years} yr${years === 1 ? "" : "s"} ago`;
}
