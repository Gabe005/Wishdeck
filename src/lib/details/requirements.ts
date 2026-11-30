import { cleanDescription } from "@/lib/catalog/normalize";
import type { RequirementsHtml } from "@/lib/steam/client";

/**
 * Turning Steam's system-requirements HTML into label/value rows for the details sheet.
 *
 * Steam's markup (from real responses):
 *   <strong>Recommended:</strong><br><ul class="bb_ul">
 *     <li>Requires a 64-bit processor and operating system<br></li>
 *     <li><strong>OS:</strong> Windows 10/11<br></li> ...
 * Some lines have no label; those are kept, with `label: null`, rather than dropped.
 */

export interface Requirement {
  label: string | null;
  value: string;
}

export interface Requirements {
  /** Which list we're showing: "recommended" when the game provides one. */
  level: "recommended" | "minimum";
  items: Requirement[];
}

const stripTags = (html: string) => html.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, " ");

export function parseRequirementsHtml(html: string): Requirement[] {
  const listItems = [...html.matchAll(/<li>([\s\S]*?)<\/li>/gi)].map((m) => m[1]!);
  // Some games skip the list and separate lines with <br> only.
  const chunks = listItems.length > 0 ? listItems : html.split(/<br\s*\/?>/i);

  return chunks
    .map((chunk) => {
      const labelMatch = /^\s*<strong>([\s\S]*?)<\/strong>/i.exec(chunk);
      // "OS *:" -> "OS"
      const label = labelMatch
        ? cleanDescription(stripTags(labelMatch[1]!)).replace(/[\s*:]+$/, "") || null
        : null;
      const rest = labelMatch ? chunk.slice(labelMatch[0].length) : chunk;
      return { label, value: cleanDescription(stripTags(rest)) };
    })
    .filter((row) => row.value !== "" && !/^(minimum|recommended)$/i.test(row.label ?? ""));
}

/** Prefer the recommended list; fall back to minimum; null if Steam lists nothing usable. */
export function pickRequirements(html: RequirementsHtml | null): Requirements | null {
  if (!html) return null;
  const recommended = html.recommended ? parseRequirementsHtml(html.recommended) : [];
  if (recommended.length > 0) return { level: "recommended", items: recommended };
  const minimum = html.minimum ? parseRequirementsHtml(html.minimum) : [];
  return minimum.length > 0 ? { level: "minimum", items: minimum } : null;
}
