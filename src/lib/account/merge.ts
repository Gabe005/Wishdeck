/**
 * Merging a guest into an existing account at sign-in (ADR 0025). Pure: given both sides'
 * data, it returns what the account should hold afterwards. sign-in.ts reads and writes.
 *
 * When this runs: you swiped as a guest on this device, then signed in with a Steam
 * account that already has Wishdeck data from another device. (A Steam account signing in
 * for the first time just takes over the guest row: no merge needed.)
 *
 * The rule for a game both sides swiped: **the newest swipe wins**, and the want list
 * follows it. Your latest opinion counts, and a game you took out of the binder on one
 * device stays out.
 */

export type Direction = "want" | "pass";

export interface SwipeRow {
  appid: number;
  direction: Direction;
  createdAt: Date;
}

export interface WantRow {
  appid: number;
  createdAt: Date;
  sentToSteamAt: Date | null;
  confirmedOnSteamAt: Date | null;
}

export interface AchievementRow {
  achievementId: string;
  unlockedAt: Date;
}

export interface UserData {
  swipes: SwipeRow[];
  wants: WantRow[];
  starterPicks: number[];
  achievements: AchievementRow[];
  xp: number;
  onboardedAt: Date | null;
}

const earliest = (...dates: (Date | null | undefined)[]): Date | null =>
  dates.reduce<Date | null>((min, d) => (d && (!min || d < min) ? d : min), null);

export function planMerge(account: UserData, guest: UserData): UserData {
  // Swipes: per game, the newer one. A tie keeps the account's.
  const swipes = new Map(account.swipes.map((s) => [s.appid, s]));
  for (const s of guest.swipes) {
    const theirs = swipes.get(s.appid);
    if (!theirs || s.createdAt > theirs.createdAt) swipes.set(s.appid, s);
  }

  // Want list: a game stays wanted only if its winning swipe is a want. When both sides
  // wanted it, the row keeps the earliest of each time: when you first wanted it, first
  // sent it to Steam, and when Steam first confirmed it.
  const wants = new Map<number, WantRow>();
  for (const w of [...account.wants, ...guest.wants]) {
    const swipe = swipes.get(w.appid);
    if (swipe && swipe.direction !== "want") continue;
    const other = wants.get(w.appid);
    wants.set(w.appid, {
      appid: w.appid,
      createdAt: earliest(w.createdAt, other?.createdAt)!,
      sentToSteamAt: earliest(w.sentToSteamAt, other?.sentToSteamAt),
      confirmedOnSteamAt: earliest(w.confirmedOnSteamAt, other?.confirmedOnSteamAt),
    });
  }

  // Achievements: everything either side unlocked, at the earliest time.
  const achievements = new Map<string, AchievementRow>();
  for (const a of [...account.achievements, ...guest.achievements]) {
    const other = achievements.get(a.achievementId);
    achievements.set(a.achievementId, {
      achievementId: a.achievementId,
      unlockedAt: earliest(a.unlockedAt, other?.unlockedAt)!,
    });
  }

  return {
    swipes: [...swipes.values()],
    wants: [...wants.values()],
    // The account's own taste seed wins; the guest's fills in only if it has none.
    starterPicks: account.starterPicks.length > 0 ? account.starterPicks : guest.starterPicks,
    achievements: [...achievements.values()],
    // Every swipe really happened, so all of the guest's XP comes along (the same rule as
    // removing a card from the binder, ADR 0021: XP is never taken back for a real swipe).
    xp: account.xp + guest.xp,
    onboardedAt: earliest(account.onboardedAt, guest.onboardedAt),
  };
}
