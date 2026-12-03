import { describe, expect, it } from "vitest";
import getItemsFixture from "@/lib/steam/__fixtures__/get-items.json";
import {
  buildAssetUrl,
  cleanDescription,
  DEFAULT_RULES,
  toCatalogGame,
} from "@/lib/catalog/normalize";
import { getItemsResponseSchema, storeItemSchema, type StoreItem } from "@/lib/steam/schemas";

const items: StoreItem[] = getItemsResponseSchema
  .parse(getItemsFixture)
  .response.store_items.map((raw) => storeItemSchema.parse(raw));
const byId = (id: number) => {
  const item = items.find((i) => i.id === id);
  if (!item) throw new Error(`fixture ${id} missing`);
  return item;
};

describe("toCatalogGame", () => {
  it("builds a full card row from a real paid game (Stardew Valley)", () => {
    const result = toCatalogGame(byId(413150));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.game).toMatchObject({
      appid: 413150,
      name: "Stardew Valley",
      isFree: false,
      priceCents: 1499,
      discountPct: 0,
      reviewLabel: "Overwhelmingly Positive",
      reviewScore: 9,
      contentDescriptorIds: [],
      developers: ["ConcernedApe"],
      publishers: ["ConcernedApe"],
    });
    // Same URL the store's appdetails endpoint reported for this game in the spike.
    expect(result.game.headerImage).toBe(
      "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/413150/header.jpg?t=1786554168",
    );
    expect(result.game.tags.length).toBeGreaterThanOrEqual(5);
    expect(result.game.releasedAt?.getUTCFullYear()).toBe(2016);
  });

  it("handles a discounted game (Hades)", () => {
    const result = toCatalogGame(byId(1145360));
    expect(result.ok && result.game).toMatchObject({
      priceCents: 624,
      originalPriceCents: 2499,
      discountPct: 75,
    });
  });

  it("handles a free game with no purchase option (Counter-Strike 2)", () => {
    const result = toCatalogGame(byId(730));
    expect(result.ok && result.game).toMatchObject({
      isFree: true,
      priceCents: null,
      discountPct: 0,
    });
  });

  it("keeps mature games that aren't adult-only (Elden Ring: violence + mature)", () => {
    const result = toCatalogGame(byId(1245620));
    expect(result.ok && result.game.contentDescriptorIds).toEqual([2, 5]);
  });

  it("rejects adult-only games", () => {
    const adult = { ...byId(1245620), content_descriptorids: [3, 5] };
    expect(toCatalogGame(adult)).toEqual({ ok: false, reason: "adult-only" });
  });

  it("rejects games with frequent nudity or sexual content (descriptor 4)", () => {
    const explicit = { ...byId(1245620), content_descriptorids: [1, 4, 5] };
    expect(toCatalogGame(explicit)).toEqual({ ok: false, reason: "adult-only" });
  });

  it("keeps games with only 'some nudity' (descriptor 1), like Cyberpunk 2077", () => {
    const mature = { ...byId(1245620), content_descriptorids: [1, 2, 5] };
    expect(toCatalogGame(mature).ok).toBe(true);
  });

  it("rejects games tagged Hentai, even when Steam's descriptors miss it", () => {
    const base = byId(1245620);
    const tagged = { ...base, tags: [...(base.tags ?? []), { tagid: 9130, weight: 120 }] };
    expect(toCatalogGame(tagged)).toEqual({ ok: false, reason: "adult-only" });
  });

  it("rejects apps that don't exist", () => {
    expect(toCatalogGame(byId(999999999))).toEqual({ ok: false, reason: "not-found" });
  });

  it("rejects games below the review threshold, reporting their count", () => {
    const result = toCatalogGame(byId(413150), { ...DEFAULT_RULES, minReviews: 10_000_000 });
    expect(result).toEqual({ ok: false, reason: "too-few-reviews", reviewCount: 908405 });
  });

  it("rejects games with too few tags", () => {
    const fewTags = { ...byId(413150), tags: byId(413150).tags?.slice(0, 2) };
    expect(toCatalogGame(fewTags)).toEqual({ ok: false, reason: "too-few-tags" });
  });

  it("rejects non-free games with nothing to buy", () => {
    const { best_purchase_option: _omit, ...noPrice } = byId(620);
    expect(toCatalogGame(noPrice)).toMatchObject({ ok: false, reason: "not-purchasable" });
  });
});

describe("buildAssetUrl", () => {
  it("keeps hash folders that some games' file names include (Portal 2)", () => {
    expect(
      buildAssetUrl(
        "steam/apps/620/${FILENAME}?t=1790187113",
        "faffc0f560786e2f05104a8d2fac837c6969bf13/header.jpg",
      ),
    ).toBe(
      "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/620/faffc0f560786e2f05104a8d2fac837c6969bf13/header.jpg?t=1790187113",
    );
  });
});

describe("cleanDescription", () => {
  it("decodes entities and collapses whitespace, including \\r\\n (as in Elden Ring's)", () => {
    expect(
      cleanDescription("Rise,&nbsp;Tarnished &amp; be guided.\r\n  Brave &#39;the&#x27; Lands  "),
    ).toBe("Rise, Tarnished & be guided. Brave 'the' Lands");
  });

  it("leaves unknown entities alone", () => {
    expect(cleanDescription("Fish &chips; ok")).toBe("Fish &chips; ok");
  });
});
