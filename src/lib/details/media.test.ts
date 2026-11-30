import { describe, expect, it } from "vitest";
import appdetailsFixture from "@/lib/steam/__fixtures__/appdetails.json";
import { MAX_SCREENSHOTS, pickMedia } from "@/lib/details/media";
import type { AppDetailsData } from "@/lib/steam/schemas";

// Real Steam responses (trimmed), captured 2026-11-30.
const stardew = appdetailsFixture["413150"].data as AppDetailsData;
const eldenRing = appdetailsFixture["1245620"].data as AppDetailsData;

describe("pickMedia", () => {
  it("keeps screenshot thumbnails and full-size URLs", () => {
    const { screenshots } = pickMedia(stardew);
    expect(screenshots).toHaveLength(3);
    expect(screenshots[0]?.thumb).toMatch(/\.600x338\.jpg/);
    expect(screenshots[0]?.full).toMatch(/\.1920x1080\.jpg/);
  });

  it("keeps trailers that have an HLS stream, with poster and name", () => {
    const { trailers } = pickMedia(eldenRing);
    expect(trailers.map((t) => t.name)).toEqual([
      "ELDEN RING - Accolades Trailer",
      "ELDEN RING - Story Trailer",
    ]);
    expect(trailers[0]?.hls).toMatch(/\.m3u8/);
    expect(trailers[0]?.poster).toMatch(/movie\.293x165\.jpg/);
  });

  it("puts highlight trailers first and drops ones without a stream", () => {
    const { trailers } = pickMedia({
      movies: [
        { name: "Old teaser", hls_h264: "a.m3u8", highlight: false },
        { name: "No stream", highlight: true },
        { name: "Launch trailer", hls_h264: "b.m3u8", highlight: true },
      ],
    });
    expect(trailers.map((t) => t.name)).toEqual(["Launch trailer", "Old teaser"]);
  });

  it("caps screenshots and copes with no data", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      path_thumbnail: `t${i}`,
      path_full: `f${i}`,
    }));
    expect(pickMedia({ screenshots: many }).screenshots).toHaveLength(MAX_SCREENSHOTS);
    expect(pickMedia(null)).toEqual({ screenshots: [], trailers: [] });
  });
});
