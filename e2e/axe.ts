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

/**
 * Wait until an element has stopped moving and fading. Mid-animation, a card is partly
 * transparent, and axe measures its text as low contrast (seen in Milestone 6, where the
 * faster production build scanned the top card while it was still being dealt).
 */
export async function settled(page: Page, selector: string) {
  await page.waitForFunction(async (sel) => {
    const element = document.querySelector(sel);
    if (!element) return false;
    const look = () => {
      let opacity = 1;
      for (let node: Element | null = element; node; node = node.parentElement) {
        opacity *= Number(getComputedStyle(node).opacity);
      }
      const box = element.getBoundingClientRect();
      return `${opacity}|${box.x}|${box.y}|${box.width}`;
    };
    const before = look();
    await new Promise((resolve) => setTimeout(resolve, 150));
    return before === look() && before.startsWith("1|");
  }, selector);
}
