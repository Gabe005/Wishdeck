# 0001. Ship a responsive web app

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

Swiping is a phone gesture. But a portfolio project's main audience is someone clicking a link on a resume, often on a laptop, who won't install anything. One person builds and maintains the whole thing.

## Options considered

**A. A responsive web app, installable as a PWA (chosen)**

- Pros: one codebase; anyone can try it from a link; no app-store review; pointer events plus spring animations give a convincing swipe in mobile browsers; "Add to Home Screen" makes it feel like an app.
- Cons: no native haptics (the web Vibration API only works on Android Chrome); opening a `steam://` link from a desktop browser shows an "Open Steam?" prompt.

**B. Native mobile with Expo (React Native)**

- Pros: the best gesture and haptic feel; mobile-first like real swipe apps.
- Cons: trying it means Expo Go, TestFlight or an APK, which most reviewers won't bother with; it still needs a separate web backend; the Steam login redirect has to go through an in-app browser.

**C. Web + mobile in a monorepo**

- Pros: the biggest scope; TypeScript logic shared between both.
- Cons: about 1.7× the build and docs work, and a real risk of ending up with two half-finished apps.

## Decision

Build a responsive web app. Design it phone-first (375 px wide) and scale up to desktop, and add a PWA manifest so it can be installed.

## Consequences

- Every screen is designed at phone width first; on desktop the deck sits centered with keyboard controls (← pass, → want, Enter opens on Steam, Z undoes).
- Every swipe can also be done with buttons or the keyboard. That's the accessibility path too, not an afterthought.
- Haptics are a bonus where available (Android), never something the app relies on.

## Revisit if

- We want sale notifications for games on the want list. Web push covers most devices; a native app covers all of them.
- After Milestone 2, swiping in mobile Safari doesn't feel good enough.
