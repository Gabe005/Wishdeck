import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/**
 * Milestone 2's accessibility check: axe scans every screen against WCAG 2.2 A and AA. A
 * critical or serious finding fails the test; minor ones are left to review.
 */
export async function audit(page: Page, only?: string) {
  // `only` scans one part, e.g. a popup: what it covers isn't visible, so axe would
  // measure the covered text against the popup's background.
  const builder = new AxeBuilder({ page }).withTags([
    "wcag2a",
    "wcag2aa",
    "wcag21a",
    "wcag21aa",
    "wcag22aa",
  ]);
  const { violations } = await (only ? builder.include(only) : builder).analyze();
  const blocking = violations.filter((v) => v.impact === "critical" || v.impact === "serious");
  expect(
    blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target).join(" | ")})`),
  ).toEqual([]);
}
