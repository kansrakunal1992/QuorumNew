# Quorum, 10 Dec: first-visit intro + decision-kind fix

Unzip over the repo root. 23 files: 16 revised, 7 new. No dependency or package.json changes.
Full suite: 55 files, 1,067 tests passing (1,002 before).

## 1. First-visit brand intro (new)
- Plays once, for every genuinely new visitor, whatever link they arrived by (?scenario=, ?decision=, ?q=1, campaigns).
- Skipped for: already seen/skipped it, signed in, device id, saved decisions, a cookie-banner or theme choice, reduced motion,
  crawlers/automation, and browsers that cannot remember anything.
- One fixed overlay + one 7s CSS timeline; hidden in the server HTML, shown by a tiny pre-paint script in <head> (no flash).
- Skip: button, Escape, or tap after 0.8s. Dark/light by the visitor's theme. 3 panels on phones.
- Kill switch: NEXT_PUBLIC_FIRST_VISIT_INTRO=off (build-time) removes the overlay and the script.
- Events: intro_started / intro_skipped (ms_watched, via) / intro_completed (ms_watched).

DECISIONS FOR YOU
- lib/first-visit-intro.ts -> INTRO_SEEN_NEEDS_CONSENT = true. The "seen" flag outlives the browser session only with functional
  consent. Visitors who ignore the cookie banner see the intro again in each NEW browser session. Set to false to treat the flag
  like the theme preference (quorum_theme is already written with no consent gate). Check with your compliance adviser.
- Dark is now the default theme (app/layout.tsx data-theme="dark" + ThemeToggle fallback). A stored choice still wins.
  Revert = those two literals back to "light".

## 2. Decision-kind classifier (revised + new)
- lib/decision-kind-audit.ts: the planner proposes, the person's words can overrule it when conclusive (veto + cross-family).
- New situation team.outsource; the "in-house" tokenizer fix; R2-1 window 15 -> 40 chars; planner prompt rule.
- Two old tests that asserted "the planner's pick is final" were rewritten on purpose (tests/decision-taxonomy, decision-playbooks).

## Not in this zip
The home-page redesign (Part B spec: hero copy, starters/chips/examples cuts) is NOT implemented.
