import type { AppDetailsData } from "@/lib/steam/schemas";

/**
 * Screenshots and trailers for the details sheet and the cycling card art (ADR 0017),
 * picked from the same store details response that carries the system requirements.
 */
export interface Media {
  /** `thumb` is 600x338 (cards, gallery); `full` is 1920x1080. */
  screenshots: { thumb: string; full: string }[];
  /** Steam serves trailers only as HLS/DASH streams now; `hls` is an .m3u8 playlist. */
  trailers: { name: string; poster: string | null; hls: string }[];
}

export const MAX_SCREENSHOTS = 8;
export const MAX_TRAILERS = 3;

export function pickMedia(data: AppDetailsData | null): Media {
  const screenshots = (data?.screenshots ?? [])
    .slice(0, MAX_SCREENSHOTS)
    .map((s) => ({ thumb: s.path_thumbnail, full: s.path_full }));

  const trailers = (data?.movies ?? [])
    .filter((movie) => movie.hls_h264)
    // Steam's "highlight" trailers first; otherwise keep Steam's order (sort is stable).
    .sort((a, b) => Number(b.highlight ?? false) - Number(a.highlight ?? false))
    .slice(0, MAX_TRAILERS)
    .map((movie) => ({ name: movie.name, poster: movie.thumbnail ?? null, hls: movie.hls_h264! }));

  return { screenshots, trailers };
}
