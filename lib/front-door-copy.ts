// lib/front-door-copy.ts
// ── The "disagree" front door: the first five seconds (copy + one pure helper) ───────────────────────────────────────
//
// Dec 2026. The first-visit screen is rebuilt around one feeling: this will disagree with me, not "this is helpful". One primary
// action (the box), one on-ramp (a single rotating example plus a guided link), and four things that stay above the fold by
// decision: the social-proof pill, the intro-video link, "See an example result" and "How it builds as you use it" (both collapsed).
// Behind NEXT_PUBLIC_DISAGREE_FRONT_DOOR (lib/feature-flags.ts); off restores the v18 founder front door exactly.
//
// COPY RULES this file keeps (the locks in tests/first-screen-conversion*.test.ts, v15-journey, v17-phase6, v18-founder-positioning):
//   - no "free", no sign-up / account claims, no timings, no "instantly", no guarantees;
//   - nothing that says Quorum knows or predicts the person;
//   - the sub-line sells independent perspectives, not "six advisors" (the v18 decision).
// Why "free" and "no sign-up" are NOT printed even though the first decision costs nothing: the sign-in step before the Council
// (components/ConveneGate.tsx, lib/convene-gate.ts) is ON by default, so "No sign-up" would be false for a first decision.
// Revisit only together with that gate.

import { FEEDER_STARTER, FOUNDER_STARTERS } from '@/lib/founder-starters'
import type { FounderStarter } from '@/lib/founder-starters'

export const DISAGREE_COPY = {
  headline:    'Tell us what you\u2019ve already decided. We\u2019ll argue the other side.',
  sub:         'Independent perspectives pressure-test it and show you where they genuinely disagree. Anything you\u2019re weighing works.',
  placeholder: 'I\u2019m about to\u2026 (a rough version is fine)',
  button:      'Challenge it \u2192',
  privacy:     'Private \u00b7 nothing is shared without your permission',   // unchanged from the existing line
  starterLead: 'Not sure what to type? Try this one:',
  cycleLabel:  'Show another example',
  guided:      'Can\u2019t put it into words? Answer one question at a time',
  guidedHeading: 'Pick the kind of decision. Quorum asks the rest, one question at a time:',
} as const

/** The rotation: the six founder decisions in their agreed order, then the quieter "thinking of leaving a job" line. */
export const ROTATING_STARTERS: readonly FounderStarter[] = [...FOUNDER_STARTERS, FEEDER_STARTER]

/** Next index in the rotation, wrapping. Pure so it can be tested; guards against a bad length or a bad index. */
export function nextStarterIndex(i: number, n: number = ROTATING_STARTERS.length): number {
  if (!Number.isFinite(n) || n <= 0) return 0
  const cur = Number.isFinite(i) ? Math.trunc(i) : 0
  return (((cur % n) + n) % n + 1) % n
}
