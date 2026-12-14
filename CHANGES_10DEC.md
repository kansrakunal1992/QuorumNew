# Quorum, 10 Dec: classifier fix + first-visit intro + "disagree" front door  (cumulative)

Unzip over the repo root. 28 files (18 revised, 10 new) relative to QuorumZip10Dec; applying it over the earlier
quorum-intro-and-classifier-10dec.zip gives the same result. No dependency or package.json changes.
Full suite: 56 files, 1,089 tests passing (1,002 originally). Every copy-lock test is unchanged.

## What is new in this round: the "disagree" front door
- Headline: "Tell us what you've already decided. We'll argue the other side." Button: "Challenge it ->". Box placeholder: "I'm about to... (a rough version is fine)".
- One primary action (the box). Mic now sits inside the box. One rotating example ("Try this one:" + a refresh) and one guided link
  ("Can't put it into words? Answer one question at a time" -> opens the existing category pills in guided mode).
- Above the fold by decision: the social-proof pill (site-wide VisitorCounter, untouched), "Watch the intro", "See an example result" and
  "How it builds as you use it" (both collapsed). "How a review works" (the steps card) moves below, next to the Council.
- Cut from the first screen: six founder rows, six category pills (one tap behind the guided link), "More examples" + its panel, the labelled voice row.
- Copy locks NOT lifted: "free" / "no sign-up" are not printed (see below). Timing stays locked.

## Switches
NEXT_PUBLIC_DISAGREE_FRONT_DOOR      off | false -> the v18 founder front door, exactly. Anything else / unset -> the new door.   (build-time)
NEXT_PUBLIC_FIRST_VISIT_INTRO        off | false -> no intro overlay and no pre-paint script. Anything else / unset -> intro for new visitors. (build-time)
INTRO_SEEN_NEEDS_CONSENT (code)      lib/first-visit-intro.ts. true (default) | false. See the hand-over note.
NEXT_PUBLIC_CONVENE_GATE             off | 0 | false | disabled | no -> no sign-in step before the Council. Anything else / unset -> ON.

## Why "Your first decision is free. No sign-up." is not printed
lib/convene-gate.ts: the sign-in step before the Council is ON by default and not skippable (components/ConveneGate.tsx). "No sign-up"
would be false for a first decision. The d3 gate (NEXT_PUBLIC_AUTH_GATE_MODE) is OFF by default, but would also contradict the line at
the third decision if switched on. Revisit only with those two switches.

## Verified in a real browser (round 2 addition)
Booted the app locally and drove it with Chromium: a brand-new visitor gets the film from the first paint (no flash of the product); it ends,
removes itself and hands off to the input; Skip, Escape and tap work; the same visitor arriving via ?scenario= / ?q=1 / ?decision= still sees it;
a device id, a signed-in email, the seen flag, a theme choice, reduced motion and an automated browser do not; reloading never flashes it;
on a phone nothing is focused afterwards (no keyboard); the new front door renders hydrated with the mic inside the box, both rows open on
tap, the example refresh and the guided link work; no console or CSP errors. One bug found and fixed this way: the mic edge poked past the box.

## This screen needs these flags ON in the environment (your live app evidently has them)
NEXT_PUBLIC_NATURAL_INTAKE_ENABLED=true   without it the app renders the classic HomeClient, which has neither this front door nor the earlier one.
NEXT_PUBLIC_UNIFIED_SESSION_ENABLED=true  without it a brand-new visitor gets the "Before you begin" profile modal ~1.2s after load, on top of the front door.
(Both pre-existing; no code change. Worth confirming on the live environment.)

## Needs a human
- /videos/quorum-intro.mp4 is not in this repo. "Watch the intro" shows only if that file is deployed (the component HEAD-checks it).
- Dark is the default theme (layout + ThemeToggle). Revert = those two literals back to "light".
- Classifier: see the earlier notes (lib/decision-kind-audit.ts; team.outsource; two old tests rewritten on purpose).
