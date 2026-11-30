/**
 * Working out the smallest set of changes to bring a game's stored tags in line with what
 * Steam reports now. Writing only the differences is what makes re-running the pipeline
 * idempotent: unchanged tags are never touched.
 */

export interface GameTag {
  appid: number;
  tagId: number;
  weight: number;
}

export interface TagChanges {
  /** New tags, or tags whose weight changed. */
  upsert: GameTag[];
  /** Tags Steam no longer reports for that game. */
  remove: { appid: number; tagId: number }[];
}

const keyOf = (t: { appid: number; tagId: number }) => `${t.appid}:${t.tagId}`;

export function diffGameTags(existing: GameTag[], desired: GameTag[]): TagChanges {
  const current = new Map(existing.map((t) => [keyOf(t), t]));
  const wanted = new Set(desired.map(keyOf));

  return {
    upsert: desired.filter((t) => current.get(keyOf(t))?.weight !== t.weight),
    remove: existing
      .filter((t) => !wanted.has(keyOf(t)))
      .map(({ appid, tagId }) => ({ appid, tagId })),
  };
}
