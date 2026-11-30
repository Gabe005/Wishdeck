"use client";

import { MotionConfig } from "motion/react";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { shouldReduceMotion, subscribeMotion } from "@/lib/motion-preference";

/** The current animation preference, live (server and first paint assume full motion). */
export function useReduceMotion(): boolean {
  return useSyncExternalStore(subscribeMotion, shouldReduceMotion, () => false);
}

/**
 * Applies the animation preference to the whole app: Motion components (via MotionConfig)
 * and CSS (via `data-motion` on <html>, which the stylesheets read instead of the media
 * query, so the in-app toggle can override the system setting).
 */
export function MotionPreference({ children }: { children: ReactNode }) {
  const reduce = useReduceMotion();

  useEffect(() => {
    document.documentElement.dataset.motion = reduce ? "reduced" : "full";
  }, [reduce]);

  return <MotionConfig reducedMotion={reduce ? "always" : "never"}>{children}</MotionConfig>;
}
