import { describe, expect, it } from "vitest";
import getItemsFixture from "@/lib/steam/__fixtures__/get-items.json";
import tagListFixture from "@/lib/steam/__fixtures__/tag-list.json";
import {
  appListResponseSchema,
  getItemsResponseSchema,
  storeItemSchema,
  tagListResponseSchema,
} from "@/lib/steam/schemas";

// These fixtures are trimmed copies of real responses captured on 2026-11-30.
// If Steam changes its format, refreshing the fixtures makes these tests show exactly what changed.

describe("GetItems schema", () => {
  const items = getItemsResponseSchema.parse(getItemsFixture).response.store_items;

  it("accepts every item Steam returned, including a missing app", () => {
    expect(items).toHaveLength(6);
    for (const item of items) expect(storeItemSchema.safeParse(item).success).toBe(true);
  });

  it("converts string prices to numbers", () => {
    const hades = storeItemSchema.parse(items.find((i) => (i as { id: number }).id === 1145360));
    expect(hades.best_purchase_option).toMatchObject({
      final_price_in_cents: 624,
      original_price_in_cents: 2499,
      discount_pct: 75,
    });
  });

  it("represents an unknown app as success 15 with appid 0", () => {
    const missing = storeItemSchema.parse(
      items.find((i) => (i as { id: number }).id === 999999999),
    );
    expect(missing).toMatchObject({ success: 15, appid: 0, visible: false });
  });
});

describe("GetTagList schema", () => {
  it("parses tag names", () => {
    const tags = tagListResponseSchema.parse(tagListFixture).response.tags;
    expect(tags.find((t) => t.tagid === 87918)?.name).toBe("Farming Sim");
  });
});

describe("GetAppList schema", () => {
  it("parses a page and treats a missing apps list as empty", () => {
    const page = appListResponseSchema.parse({
      response: {
        apps: [{ appid: 10, name: "Counter-Strike", last_modified: 1 }],
        have_more_results: true,
        last_appid: 10,
      },
    });
    expect(page.response.apps[0]?.appid).toBe(10);
    expect(appListResponseSchema.parse({ response: {} }).response.apps).toEqual([]);
  });
});
