/**
 * The animation preference (ADR 0020). By default Wishdeck follows the system setting
 * ("reduce motion"); the HUD's toggle lets someone choose full or reduced animation for
 * Wishdeck alone, without changing their operating system.
 *
 * Direct manipulation (a card turning as you drag it) always applies: motion you cause
 * yourself is fine under reduced motion. What gets reduced is motion that plays by itself:
 * throws, flips, the deal, sparkles, the cycling card art and the holo shimmer.
 */

export type MotionChoice = "full" | "reduced";
const KEY = "wishdeck:motion";
const EVENT = "wishdeck:motion";
const SYSTEM_QUERY = "(prefers-reduced-motion: reduce)";

function stored(): MotionChoice | null {
  const value = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
  return value === "full" || value === "reduced" ? value : null;
}

/** Whether animation should be reduced right now (stored choice, else the system setting). */
export function shouldReduceMotion(): boolean {
  if (typeof window === "undefined") return false;
  const choice = stored();
  return choice ? choice === "reduced" : window.matchMedia(SYSTEM_QUERY).matches;
}

export function setMotionChoice(choice: MotionChoice): void {
  localStorage.setItem(KEY, choice);
  window.dispatchEvent(new Event(EVENT));
}

/** For useSyncExternalStore: notify when the choice or the system setting changes. */
export function subscribeMotion(onChange: () => void): () => void {
  const media = window.matchMedia(SYSTEM_QUERY);
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  media.addEventListener("change", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
    media.removeEventListener("change", onChange);
  };
}
