import { describe, expect, it } from "vitest";
import {
  cardStats,
  closestTypes,
  describe as describeType,
  possessive,
  serialOf,
} from "@/lib/gamer-type/copy";
import { gamerTypeOf } from "@/lib/gamer-type/engine";
import { both, filler, profile } from "@/lib/gamer-type/fixtures";
import { newShareCode, SHARE_CODE } from "@/lib/gamer-type/store";
import type { GamerInput } from "@/lib/gamer-type/types";

// The player card and its share link (Milestone 5). The database side (storing, sharing,
// taking a link down) is exercised by the browser tests in e2e/gamer-type.spec.ts.

const typeOf = (input: GamerInput) => {
  const t = gamerTypeOf(input);
  if (!t) throw new Error("expected a type");
  return t;
};

const tactician = typeOf(
  profile([...both(1, 120), [11, 30], ...filler(10).map((a): [number, number] => [a, 0])]),
);
const guest = typeOf(profile([], { wants: [9, 109, 1], passes: filler(27) }));

describe("cardStats", () => {
  // In these fixtures a game's tags all weigh the same, and ties go alphabetically: 4X
  // before Strategy, Atmospheric before Horror.
  it("a library shows hours, games owned and the top tag's share", () => {
    expect(cardStats(tactician.features)).toEqual([
      { value: "270", label: "hours played" },
      { value: "13", label: "games owned" },
      { value: "89%", label: "in 4X" },
    ]);
  });

  it("a guest shows swipes and the right-swipe rate instead", () => {
    expect(cardStats(guest.features)).toEqual([
      { value: "30", label: "cards swiped" },
      { value: "10%", label: "swiped right" },
      { value: "67%", label: "in Atmospheric" },
    ]);
  });
});

describe("closestTypes", () => {
  it("lists the strongest matches first, out of 100, and skips zeros", () => {
    const closest = closestTypes(tactician);
    expect(closest[0]).toEqual({ name: "The Tactician", match: 100 });
    expect(closest.every((c) => c.match > 0)).toBe(true);
    expect(closest.length).toBeLessThanOrEqual(3);
  });
});

describe("the card's words", () => {
  it("survive being stored as JSON and read back", () => {
    // gamer_types.features is jsonb: the card must read the same after the round trip.
    const stored = JSON.parse(JSON.stringify(tactician)) as typeof tactician;
    expect(describeType(stored)).toEqual(describeType(tactician));
  });

  it("number each type in the set, Tourist last", () => {
    expect(serialOf("devotee")).toEqual({ index: 1, of: 15 });
    expect(serialOf("tourist")).toEqual({ index: 15, of: 15 });
  });

  it("put the owner's name on a shared card", () => {
    expect(possessive("Ada")).toBe("Ada's");
    expect(possessive("Charles")).toBe("Charles'");
    expect(possessive("  ")).toBe("A player's");
    expect(possessive(null)).toBe("A player's");
  });
});

describe("share codes", () => {
  it("are 10 characters with no look-alikes, and different every time", () => {
    const codes = Array.from({ length: 500 }, newShareCode);
    for (const code of codes) expect(code).toMatch(SHARE_CODE);
    expect(codes.join("")).not.toMatch(/[01ilo]/);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("anything else is refused before the database is asked", () => {
    for (const bad of ["", "abc", "ABCDEFGHJK", "abcdefghjk1", "abcdefghj0", "../../etc"]) {
      expect(SHARE_CODE.test(bad)).toBe(false);
    }
  });
});
