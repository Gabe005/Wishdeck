import { headers } from "next/headers";
import { after } from "next/server";
import { getDb } from "@/lib/db";
import { clientIp, RULES, type Bucket, type SlowDown, type Subject } from "@/lib/rate-limit/rules";
import { hit, maybePrune } from "@/lib/rate-limit/store";

/**
 * The Next.js side of rate limiting (ADR 0038): who is asking, and the HTTP answer when
 * they've asked too often. The rules and the counting are in src/lib/rate-limit/.
 */

/**
 * Count a hit against `bucket` for this person (by user ID when there's a session, else
 * by address) and return a SlowDown if they're over the limit.
 *
 * Fails open: if the counter can't be reached, the call goes ahead. The limiter guards
 * quotas; it shouldn't become a second way for the app to break.
 */
export async function limit(
  bucket: Bucket,
  userId: string | null,
  source?: Headers,
): Promise<SlowDown | null> {
  const subject = userId ? { userId } : await ipSubject(source);
  if (!subject) return null; // no address to go by (local dev): nothing to count against
  return count(bucket, subject);
}

/** Count against the client's address only, even if they have a session. */
export async function limitByIp(bucket: Bucket, source?: Headers): Promise<SlowDown | null> {
  const subject = await ipSubject(source);
  return subject ? count(bucket, subject) : null;
}

/** The JSON 429 an API route answers with, with a Retry-After header. */
export function tooManyRequests(slow: SlowDown): Response {
  return Response.json(
    { error: "Too many requests. Slow down and try again shortly.", ...slow },
    { status: 429, headers: { "Retry-After": String(slow.retryAfterSeconds) } },
  );
}

async function ipSubject(source?: Headers): Promise<Subject | null> {
  const h = source ?? (await headers());
  const ip = clientIp(h.get("x-forwarded-for"), h.get("x-real-ip"));
  return ip ? { ip } : null;
}

async function count(bucket: Bucket, subject: Subject): Promise<SlowDown | null> {
  const db = getDb();
  try {
    const slow = await hit(db, bucket, subject);
    after(() => maybePrune(db)?.catch((e) => console.warn(`Rate-limit prune failed: ${e}`)));
    if (slow) console.warn(`Rate limit hit: ${bucket} (${RULES[bucket].limit} per window)`);
    return slow;
  } catch (error) {
    console.warn(
      `Rate limit check failed, allowing: ${error instanceof Error ? error.message : error}`,
    );
    return null;
  }
}
