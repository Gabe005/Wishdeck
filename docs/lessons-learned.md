# Lessons learned

What building Wishdeck taught, milestone by milestone, in the order it was learned. Each lesson names what actually happened, so it can be checked against the code and the decision records, and what it changes next time.

## 1. Spike the data source before designing around it

**What happened.** The plan ([ADR 0005](decisions/0005-catalog-prebuilt-ingestion.md)) was to build the catalog from Steam's per-game `appdetails` plus SteamSpy: about 45,000 requests and hours per run. A day of trying every endpoint first found `GetItems`, which returns name, art, price, reviews and tags for a whole batch per call. The job shrank to about a thousand requests, and SteamSpy was dropped ([ADR 0014](decisions/0014-catalog-from-steam-getitems.md)). The same habit paid off in M3: real private profiles turned out to fail _silently_ (an empty object, or every game at 0 minutes), so the app was built to detect that rather than show an empty library ([ADR 0028](decisions/0028-private-profiles-name-the-exact-setting.md)).

**Next time.** Before a design depends on an external API, call it with real data, save the responses as test fixtures, and write down what surprised you.

## 2. Measure the thing, then fix what the measurement shows

**What happened.** Three times, the measurement contradicted the obvious fix.

- **The recommender** (M4) looked right by eye but lost its first offline evaluation to "just show popular games". Tag similarity ignores that people mostly play popular games. Adding a popularity prior took the library hit rate from 10% to 24% (the baseline was 17%) ([ADR 0033](decisions/0033-popularity-prior-and-hidden-gem-slot.md)).
- **The speed goal** (M6) was tested before any tuning: 23.1 seconds. The cause was 30 images sharing a slow line, not the code that would have been the first guess. Loading the art in two waves and caching the starter grid got it to 9.2 seconds in CI.
- **Database indexes** (M6) were checked with `EXPLAIN ANALYZE`, and none were needed: the slowest per-request query took 3 ms. The time was in round trips, not queries.

**Next time.** Write the test for the goal (hit rate, seconds, query time) before changing anything, and keep the before and after numbers in the docs.

## 3. A measurement can mislead you about _where_ the cost is

**What happened.** From a home PC 235 ms from the database, the speed test said 12 seconds, 6 of them waiting on the server. In CI, next to the database, the server's share was 1.5 seconds. Optimizing the local number would have spent effort on a cost real visitors never pay. Splitting the time into "browser" and "server" made the difference visible.

**Next time.** Report the parts of a timing separately, and run the gate where the real system runs.

## 4. Fixing one metric can break another

**What happened.** The popularity prior that fixed accuracy cut Holo cards, the obscure "hidden gems", to under 2% of the deck. Instead of one weight that compromises both, one card in ten is now a hidden gem ranked _without_ the prior. Accuracy and discovery became separate slots.

**Next time.** When a change helps the main metric, check what it costs the others, and solve them separately if they pull in opposite directions.

## 5. Optimistic UI has to undo itself honestly

**What happened.** Swipes leave the screen before the server answers, so the deck never waits. The browser tests found the costs: a game wanted just before opening the binder could be missing (fixed in M2 by having the Binder link wait for saves in flight), and a failed save silently lost the choice. In M6, a failed swipe comes back on top with its XP taken back and a "Not saved" notice.

**Next time.** Design the failure path of an optimistic update at the same time as the happy path, and test it by making the request fail on purpose (the browser tests abort Server Action requests).

## 6. Security checks belong at the boundary, and the boundary is wider than it looks

**What happened.** Steam sign-in is OpenID 2.0, where the browser carries the claim, so nothing in the callback is trusted until Steam confirms the signature; each local check has a test that forges the login it stops ([ADR 0026](decisions/0026-steam-openid-hand-rolled-verifier.md)). Two less obvious gaps showed up: _login CSRF_ (someone signing you in to their account), closed with a one-time state, and the _Host header_, which is attacker-controlled, so the sign-in origin comes from an allowlist. Server Actions validate input with Zod because anyone can send the POST behind one. And there is no test-only login in the app, because a switch that can forge logins is the bug the verifier exists to stop ([ADR 0031](decisions/0031-testing-sign-in-seeded-sessions.md)).

**Next time.** List every input an attacker controls (headers, form fields, redirects, cookies) before writing the handler, not after.

## 7. Accessibility is a failing test, not a checklist

**What happened.** axe runs on every screen the browser tests reach, on a phone and on desktop ([ADR 0024](decisions/0024-browser-tests-playwright-axe.md)). Its first run found four real problems, including the accent red at 4.2:1 on small text. It kept paying off: in M6, making the pages transparent for the playmat let axe measure labels it had previously skipped, and they failed at 3.8:1. Reduced motion also turned out to be a design question: motion you cause (a card following your finger) always runs, and motion that plays by itself follows the setting.

**Next time.** Put the accessibility scan in the first browser test, so every new screen is checked by default.

## 8. Tests need a real, disposable world

**What happened.** The browser tests write to the database (guests, fake Steam users), so in CI each run gets its own copy-on-write Neon branch of production, with the real catalog, deleted at the end. Locally, every test deletes what it created. Fake Steam users have IDs that can't belong to a real person.

**Next time.** Decide early where tests write, and make cleanup part of every test rather than a separate job.

## 9. Write decisions down while they're fresh

**What happened.** 37 decision records, each with the options it beat. Eight later records superseded parts of earlier ones (the database driver, the catalog source, what rarity means, the guest merge rule, the details sheet), and because old records are never rewritten, the history shows how the thinking changed. They also made reviews faster: a checkpoint could ask "is this still true?" instead of "why is it like this?".

**Next time.** Keep doing it, including small "measured, nothing to change" results, which are easy to forget and expensive to re-measure.

## What's left, honestly

- **Rate limiting covers actions and API routes, not page loads.** Built right after launch ([ADR 0038](decisions/0038-rate-limits-postgres-fixed-window.md)): a counter per person in Postgres. Rendering a page isn't counted, and a refused request still starts a function. If quotas ever run low, Vercel's firewall rules go in front.
- **The speed margin is thin.** 9.2 seconds against a 10-second budget. If it creeps over, the deal request's database round trips (about 14 in a row) are the next thing to cut.
- **No real-device timing.** The 4G phone is emulated. A run on an actual mid-range phone over mobile data would confirm the profile matches.
