import { describe, expect, it } from "vitest";
import { diffGameTags } from "@/lib/catalog/tags";

describe("diffGameTags", () => {
  it("changes nothing when tags are identical (the idempotent case)", () => {
    const tags = [
      { appid: 1, tagId: 10, weight: 500 },
      { appid: 1, tagId: 20, weight: 300 },
    ];
    expect(diffGameTags(tags, [...tags])).toEqual({ upsert: [], remove: [] });
  });

  it("upserts new and re-weighted tags, and removes dropped ones", () => {
    const existing = [
      { appid: 1, tagId: 10, weight: 500 },
      { appid: 1, tagId: 20, weight: 300 },
      { appid: 1, tagId: 30, weight: 100 },
    ];
    const desired = [
      { appid: 1, tagId: 10, weight: 500 }, // unchanged
      { appid: 1, tagId: 20, weight: 350 }, // weight changed
      { appid: 1, tagId: 40, weight: 90 }, // new
    ];
    expect(diffGameTags(existing, desired)).toEqual({
      upsert: [
        { appid: 1, tagId: 20, weight: 350 },
        { appid: 1, tagId: 40, weight: 90 },
      ],
      remove: [{ appid: 1, tagId: 30 }],
    });
  });

  it("keeps different games apart even when they share tag IDs", () => {
    const existing = [{ appid: 1, tagId: 10, weight: 5 }];
    const desired = [{ appid: 2, tagId: 10, weight: 5 }];
    expect(diffGameTags(existing, desired)).toEqual({
      upsert: [{ appid: 2, tagId: 10, weight: 5 }],
      remove: [{ appid: 1, tagId: 10 }],
    });
  });
});
