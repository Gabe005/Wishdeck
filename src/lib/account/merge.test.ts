import { describe, expect, it } from "vitest";
import { planMerge, type UserData } from "@/lib/account/merge";

const day = (n: number) => new Date(Date.UTC(2026, 11, n));

const empty: UserData = {
  swipes: [],
  wants: [],
  starterPicks: [],
  achievements: [],
  xp: 0,
  onboardedAt: null,
};

const wantRow = (
  appid: number,
  createdAt: Date,
  sent: Date | null = null,
  confirmed: Date | null = null,
) => ({
  appid,
  createdAt,
  sentToSteamAt: sent,
  confirmedOnSteamAt: confirmed,
});

describe("planMerge", () => {
  it("moves over games only the guest swiped", () => {
    const merged = planMerge(empty, {
      ...empty,
      swipes: [
        { appid: 10, direction: "want", createdAt: day(1) },
        { appid: 20, direction: "pass", createdAt: day(1) },
      ],
      wants: [wantRow(10, day(1))],
    });
    expect(merged.swipes.map((s) => s.appid).sort()).toEqual([10, 20]);
    expect(merged.wants).toEqual([wantRow(10, day(1))]);
  });

  it("keeps the newest swipe when both sides swiped a game, and the want list follows it", () => {
    const account: UserData = {
      ...empty,
      swipes: [
        { appid: 1, direction: "want", createdAt: day(1) }, // guest passed it later
        { appid: 2, direction: "pass", createdAt: day(1) }, // guest wanted it later
        { appid: 3, direction: "pass", createdAt: day(5) }, // removed from the binder, after the guest wanted it
      ],
      wants: [wantRow(1, day(1))],
    };
    const guest: UserData = {
      ...empty,
      swipes: [
        { appid: 1, direction: "pass", createdAt: day(2) },
        { appid: 2, direction: "want", createdAt: day(2) },
        { appid: 3, direction: "want", createdAt: day(3) },
      ],
      wants: [wantRow(2, day(2)), wantRow(3, day(3))],
    };
    const merged = planMerge(account, guest);
    const direction = (appid: number) => merged.swipes.find((s) => s.appid === appid)?.direction;
    expect([direction(1), direction(2), direction(3)]).toEqual(["pass", "want", "pass"]);
    expect(merged.wants.map((w) => w.appid)).toEqual([2]);
  });

  it("keeps the account's swipe on an exact tie", () => {
    const merged = planMerge(
      {
        ...empty,
        swipes: [{ appid: 1, direction: "want", createdAt: day(1) }],
        wants: [wantRow(1, day(1))],
      },
      { ...empty, swipes: [{ appid: 1, direction: "pass", createdAt: day(1) }] },
    );
    expect(merged.swipes).toEqual([{ appid: 1, direction: "want", createdAt: day(1) }]);
    expect(merged.wants).toHaveLength(1);
  });

  it("when both wanted a game, keeps the earliest wanted, sent and confirmed times", () => {
    const merged = planMerge(
      {
        ...empty,
        swipes: [{ appid: 1, direction: "want", createdAt: day(4) }],
        wants: [wantRow(1, day(4), day(6), null)],
      },
      {
        ...empty,
        swipes: [{ appid: 1, direction: "want", createdAt: day(2) }],
        wants: [wantRow(1, day(2), null, day(9))],
      },
    );
    expect(merged.wants).toEqual([wantRow(1, day(2), day(6), day(9))]);
  });

  it("keeps the account's starter picks, using the guest's only if it has none", () => {
    expect(
      planMerge({ ...empty, starterPicks: [1, 2, 3] }, { ...empty, starterPicks: [4, 5, 6] })
        .starterPicks,
    ).toEqual([1, 2, 3]);
    expect(planMerge(empty, { ...empty, starterPicks: [4, 5, 6] }).starterPicks).toEqual([4, 5, 6]);
  });

  it("adds the guest's XP, unions achievements and keeps the earliest onboarding", () => {
    const merged = planMerge(
      {
        ...empty,
        xp: 120,
        onboardedAt: day(3),
        achievements: [{ achievementId: "first-want", unlockedAt: day(3) }],
      },
      {
        ...empty,
        xp: 45,
        onboardedAt: day(1),
        achievements: [
          { achievementId: "first-want", unlockedAt: day(1) },
          { achievementId: "night-owl", unlockedAt: day(2) },
        ],
      },
    );
    expect(merged.xp).toBe(165);
    expect(merged.onboardedAt).toEqual(day(1));
    expect(merged.achievements).toEqual([
      { achievementId: "first-want", unlockedAt: day(1) },
      { achievementId: "night-owl", unlockedAt: day(2) },
    ]);
  });

  it("merging an empty guest changes nothing", () => {
    const account: UserData = {
      swipes: [{ appid: 1, direction: "want", createdAt: day(1) }],
      wants: [wantRow(1, day(1), day(2))],
      starterPicks: [7, 8, 9],
      achievements: [{ achievementId: "first-want", unlockedAt: day(1) }],
      xp: 30,
      onboardedAt: day(1),
    };
    expect(planMerge(account, empty)).toEqual(account);
  });
});
