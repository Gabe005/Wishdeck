# 0015. Serve game art straight from Steam's CDN

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

Every card shows a game's banner (460×215 JPEG). By default, Next.js's `<Image>` sends remote images through an image optimizer: on Vercel, that's Vercel's Image Optimization, which resizes and re-encodes each image and counts toward a free-tier quota. The catalog has about 12,000 games, and people swipe through many cards quickly.

## Options considered

**A. Load images directly from Steam's CDN (`unoptimized`) (chosen)**

- Pros: Steam already serves small, right-sized JPEGs from Akamai's global CDN with long cache lifetimes; zero quota used; one network hop instead of two.
- Cons: no automatic WebP/AVIF conversion (Steam serves JPEG); we depend on Steam's CDN being up (it is the same dependency the cards already have).

**B. Optimize through Vercel**

- Pros: modern formats, resized per device.
- Cons: thousands of distinct images would exhaust the free tier's optimization quota quickly; every first view pays an extra hop; the savings on already-small JPEGs are modest.

## Decision

Option A: `<Image unoptimized>` for every Steam asset. Because nothing goes through the optimizer, no `remotePatterns` are needed. (This also sidesteps a Next 16 detail: a remote pattern with `search: ''` would reject Steam's `?t=` cache-busting query.)

## Consequences

- Image bytes never touch our servers, so they cost nothing to serve.
- `sizes` still tells the browser how big the image will be drawn, for good loading priority.

## Revisit if

- Steam starts serving large originals, or we add our own artwork that would benefit from optimization.
