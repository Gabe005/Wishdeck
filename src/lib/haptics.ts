/**
 * A short vibration where supported (Android Chrome). A bonus: nothing depends on it.
 * Browsers refuse (and log an error) until the person has tapped the page, so check first.
 */
export function buzz(pattern: number | number[]): void {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  navigator.vibrate(pattern);
}
