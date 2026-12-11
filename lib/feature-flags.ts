// lib/feature-flags.ts
// Sprint W1 — feature flags controlled via Railway environment variables.
//
// Deliberately a single NEXT_PUBLIC_-prefixed var, used identically from both
// server and client code. NEXT_PUBLIC_ is required for anything read in a
// 'use client' component (app/page.tsx, SessionView.tsx) — Next.js inlines
// NEXT_PUBLIC_ vars into the client bundle at build time. Server-only code
// (API routes) can read the same var just fine via process.env, so there's
// no need for a second, unprefixed variable for the same concept — one flag,
// one name, checked the same way everywhere.
//
// Default is OFF when unset, matching how every other feature-flag-shaped
// decision in this codebase has defaulted (safer for a new, user-facing
// surface — see ADVISORY_BYPASSES_THRESHOLDS in lib/mirror-tier-config.ts
// for the same pattern).
//
// To enable in Railway: set NEXT_PUBLIC_WATCHLIST_ENABLED=true on the
// service, then redeploy (NEXT_PUBLIC_ vars are baked in at build time, so a
// plain restart without a rebuild will NOT pick up a change to this var).

export function isWatchlistEnabled(): boolean {
  return process.env.NEXT_PUBLIC_WATCHLIST_ENABLED === 'true'
}

// Institutional layer master kill switch (Institutional Sprint 1).
// Same pattern as isWatchlistEnabled() above: one NEXT_PUBLIC_ var, default
// OFF when unset, read identically client and server, baked in at build
// time (redeploy required after changing it in Railway).
//
// Difference from the Watchlist precedent: this flag gates real permission
// logic — institution/membership rows, code redemption, admin routes — not
// just a UI surface. So every institution-related API route checks this
// server-side too, not just the client hiding the badge/switcher. See
// app/api/institutions/redeem/route.ts and
// app/api/admin/create-institution/route.ts.

export function isInstitutionalModeEnabled(): boolean {
  return process.env.NEXT_PUBLIC_INSTITUTIONAL_MODE_ENABLED === 'true'
}

// Context Ingestion master kill switch — same pattern as the two flags above:
// one NEXT_PUBLIC_ var, default OFF when unset, checked identically client
// and server, baked in at build time (redeploy required after changing it).
//
// Like isInstitutionalModeEnabled(), this gates real logic (Elite-tier check,
// extraction pipeline, encrypted storage), not just a UI surface — every
// app/api/context-ingestion/* route checks this server-side in addition to
// the client hiding the entry points in ProfileCaptureOverlay/Mirror/Settings.
//
// To enable in Railway: set NEXT_PUBLIC_CONTEXT_INGESTION_ENABLED=true on
// the service, then redeploy.

export function isContextIngestionEnabled(): boolean {
  return process.env.NEXT_PUBLIC_CONTEXT_INGESTION_ENABLED === 'true'
}

// Whether an accepted context-ingestion fact is allowed to override a
// conflicting structured UserProfile field (archetype/fears/life_stage/
// risk_stance) inside buildCouncilContext(). Server-only — never read from a
// client component — so no NEXT_PUBLIC_ prefix. Default OFF: imported facts
// stay strictly supplementary; explicit profile picks always win.
//
// To allow override in Railway: set CONTEXT_INGESTION_ALLOW_PROFILE_OVERRIDE=true.

export function contextIngestionCanOverrideProfile(): boolean {
  return process.env.CONTEXT_INGESTION_ALLOW_PROFILE_OVERRIDE === 'true'
}

// Unified session experience — same pattern as the three flags above: one
// NEXT_PUBLIC_ var, default OFF when unset, checked identically client and
// server, baked in at build time (redeploy required after changing it).
//
// This is a presentation-layer flag, not a reasoning-layer one. When ON:
//   - Examiner renders at the top of the session, before Council/Synthesis,
//     instead of after Synthesis/Validation/EarlyEcho/MirrorEcho/RuleRecall
//     (see SessionView.tsx — the old position is suppressed, not duplicated).
//   - The six-persona grid ("Council") is still generated exactly as today —
//     nothing changes in app/api/persona/route.ts — but it renders collapsed
//     behind a "See how Quorum got here" disclosure instead of always-open.
//     Hidden by default, never removed: a user who wants to inspect the
//     six perspectives still can, one click away.
//   - The Mirror calibration gate (getMirrorAccessState) is bypassed in
//     app/api/mirror/calibration/route.ts so free-tier sessions can see
//     their own pre/retro confidence delta from session one, not only
//     after 3 sessions on Elite.
//
// To enable in Railway: set NEXT_PUBLIC_UNIFIED_SESSION_ENABLED=true on the
// service, then redeploy.

export function isUnifiedSessionEnabled(): boolean {
  return process.env.NEXT_PUBLIC_UNIFIED_SESSION_ENABLED === 'true'
}

// ── Natural Intake — master kill switch (Natural Intake Sprint 1, v1) ───────
// Same pattern as every flag above: one NEXT_PUBLIC_ var, default OFF when
// unset, checked identically client and server, baked in at build time
// (redeploy required after changing it in Railway).
//
// When ON:
//   - app/page.tsx renders the new chat entry point (components/ChatIntake.tsx)
//     instead of the classic decision-input form in HomeClient.tsx. The
//     classic form is untouched and still exists — a user only ever sees
//     one or the other, decided by this flag, never both.
//   - The checkpoint screen (components/DecisionCheckpoint.tsx) runs after
//     the chat, reusing the EXISTING /api/session (→ ontology tagger) and
//     /api/examiner pipeline exactly as the classic flow does — no second
//     structural-analysis or bias-scoring code path is created.
//   - app/api/examiner/route.ts's derive-and-confirm check (see
//     lib/examiner-derive.ts) only runs for sessions with intake_mode ===
//     'chat'. A classic-flow session's Examiner behaviour is byte-for-byte
//     unchanged, flag on or off.
//   - Six mechanical Mirror/outcome-tracking queries additionally match on
//     commitment_captured_at rather than only status = 'completed' (see
//     docs/MIRROR_TOUCHPOINTS_v1.md) — this half of the fix is NOT gated by
//     this flag, since it only ever widens eligibility (a session that
//     already matched status = 'completed' still matches), so it's safe to
//     ship active even before the flag is flipped on anywhere.
//
// To enable in Railway: set NEXT_PUBLIC_NATURAL_INTAKE_ENABLED=true on the
// service, then redeploy.

export function isNaturalIntakeEnabled(): boolean {
  return process.env.NEXT_PUBLIC_NATURAL_INTAKE_ENABLED === 'true'
}

// -- Reuse of earlier decisions in the chat (v11) ------------------------------
// A returning, signed-in person is not re-asked situation facts (role, money runway, who depends on them) they gave in
// an earlier confirmed chat in the last few months (lib/chat-intake-history.ts). Each reused fact is marked
// "(from earlier)" so it can be corrected on the confirm screen. Opt-in, like the other experiments: meaningful only
// when isNaturalIntakeEnabled() is also true. To enable: NEXT_PUBLIC_INTAKE_HISTORY_REUSE=true, then redeploy.
export function isIntakeHistoryReuseEnabled(): boolean {
  return isNaturalIntakeEnabled() && process.env.NEXT_PUBLIC_INTAKE_HISTORY_REUSE === 'true'
}

// ── Examiner-in-chat (Oct 2026) ──────────────────────────────────────────────
// Moves two things the Examiner did AFTER the chat into the chat itself (lib/chat-intake-gates.ts):
//   - the combined E0 + C0 "outlook" probe, asked in the single existing smart-friend turn;
//   - the R1 "this hinges on another decision" gate, caught the moment it is said.
// OFF by default: it can add one extra chat turn for people who would otherwise wrap with none (the v9
// "rich opener wraps with zero questions" contract), so it ships as an experiment. Meaningful only when
// isNaturalIntakeEnabled() is also true. To enable: NEXT_PUBLIC_EXAMINER_IN_CHAT=true, then redeploy.
export function isExaminerInChatEnabled(): boolean {
  return isNaturalIntakeEnabled() && process.env.NEXT_PUBLIC_EXAMINER_IN_CHAT === 'true'
}

// ── Early Council start (Oct 2026) ───────────────────────────────────────────
// Sessions 1-3 hold the six advisors back until the person has (a) cleared the Opening Ceremony and (b) dismissed
// "Quorum's Read" -- so the Council sits idle for however long the person takes to read the hypothesis. ON: advisors
// FETCH as soon as the Examiner is done, and the REVEAL (cards fading in, the tension interstitial, synthesis) stays
// behind those same two gates, so hypothesis-before-advisors ordering is unchanged. The text is simply already there
// when the person gets to it. OFF (default): byte-identical to before. Independent of the Natural Intake flags.
// Trade-off: a person who abandons while reading the hypothesis has already spent the six advisor calls.
// To enable: NEXT_PUBLIC_EARLY_COUNCIL_START=true, then redeploy (baked in at build time).
export function isEarlyCouncilStartEnabled(): boolean {
  return process.env.NEXT_PUBLIC_EARLY_COUNCIL_START === 'true'
}

// ── Natural Intake — connector sub-flags (Phase 2–4) ─────────────────────────
// Each external connector clears its own approval process on its own
// timeline (Slack Marketplace review, Google verification, Microsoft
// publisher checks) — a single flag would force hiding a connector that's
// ready or exposing one that isn't. Same pattern as the master flag; each
// is meaningful only when isNaturalIntakeEnabled() is also true — every
// connector call site checks both, not just its own sub-flag.
//
// No code in this v1 drop reads these yet (Slack/Gmail/Outlook/WhatsApp
// ship in Phases 2–4). Defined now so Phase 2 doesn't need a second flags
// migration, and so Railway's env var list is set up once.

export function isSlackConnectorEnabled(): boolean {
  return isNaturalIntakeEnabled() && process.env.NEXT_PUBLIC_SLACK_CONNECTOR_ENABLED === 'true'
}

export function isGmailConnectorEnabled(): boolean {
  return isNaturalIntakeEnabled() && process.env.NEXT_PUBLIC_GMAIL_CONNECTOR_ENABLED === 'true'
}

export function isOutlookConnectorEnabled(): boolean {
  return isNaturalIntakeEnabled() && process.env.NEXT_PUBLIC_OUTLOOK_CONNECTOR_ENABLED === 'true'
}

export function isWhatsAppShareEnabled(): boolean {
  return isNaturalIntakeEnabled() && process.env.NEXT_PUBLIC_WHATSAPP_SHARE_ENABLED === 'true'
}

// ── Natural Intake — Microsoft Teams connector sub-flag (Phase 3, v2) ───────
// Same pattern as the four sibling sub-flags above (added after them, not
// alongside, since Teams was scoped in after Slack/Gmail/Outlook/WhatsApp
// were already locked). Meaningful only when isNaturalIntakeEnabled() is
// also true, same as every other connector flag.
//
// To enable in Railway: set NEXT_PUBLIC_TEAMS_CONNECTOR_ENABLED=true on the
// service, then redeploy.

export function isTeamsConnectorEnabled(): boolean {
  return isNaturalIntakeEnabled() && process.env.NEXT_PUBLIC_TEAMS_CONNECTOR_ENABLED === 'true'
}

// -- Pre-tag (v13) --------------------------------------------------------------
// While the person is on the confirm screen the ontology tagger is run early and parked on the chat
// (chat_intakes.pre_tag*), so "Convene the Council" doesn't wait for it (lib/chat-intake-pretag.ts). Adds no rows to
// `sessions`. Opt-in: needs supabase/sprint_intake_v13_pretag.sql run first. Meaningful only when natural intake is on.
// To enable: NEXT_PUBLIC_PRETAG_ENABLED=true, then redeploy. Off = exactly the previous behaviour everywhere.
export function isPreTagEnabled(): boolean {
  return isNaturalIntakeEnabled() && process.env.NEXT_PUBLIC_PRETAG_ENABLED === 'true'
}

// ── v15: three journey flags, all default ON with an explicit "off" kill switch ───────────────────────────────────────
// Unlike the flags above these are DEFAULT ON: they fix a leak rather than add an experiment. Each can be switched off in
// Railway (set the var to `off`, then redeploy -- NEXT_PUBLIC_ vars are baked in at build time) and the previous behaviour
// returns exactly.

/**
 * v15 Phase 1. Under the unified-session flag the Council page used to hide the Brief, "Save to Record", the Record Receipt
 * and the whole continuity block (prediction tally, cross-decision line, "bring me another decision", the reminder-channel
 * ask) until the person had locked a final decision AND a review date. In the 20 Nov snapshot 2 people finished a Council
 * and 0 locked, so none of that was ever seen. With this ON, finishing the Council is enough to see all of it; committing
 * stays one tap, prominent, and optional. NEXT_PUBLIC_LOCK_OPTIONAL=off restores the old hard gate.
 */
export function isLockOptionalEnabled(): boolean {
  const v = process.env.NEXT_PUBLIC_LOCK_OPTIONAL
  return v !== 'off' && v !== 'false'
}

/**
 * True when the lock still gates the Brief / Save / continuity block (unified session ON and the v15 relaxation OFF).
 * The one place SessionView, SynthesisCard and PredictionReveal ask "is the lock mandatory?".
 */
export function isLockRequired(): boolean {
  return isUnifiedSessionEnabled() && !isLockOptionalEnabled()
}

/**
 * v15 Phase 2. The Decision Desk: for anyone with decisions on this device or account, `/` shows their open decisions,
 * check-ins that are due, parked items and recent decisions around the "bring a decision" box, instead of the intake
 * screen with a history strip underneath. Only applies on the natural-intake front door (the Desk lives inside it).
 * NEXT_PUBLIC_DESK=off restores the previous returning-user screen.
 */
export function isDeskEnabled(): boolean {
  const v = process.env.NEXT_PUBLIC_DESK
  return isNaturalIntakeEnabled() && v !== 'off' && v !== 'false'
}

/**
 * v15 Phase 3. The first-visit front door names the Council, shows what happens next, an illustrative example result and how
 * the record compounds. Copy-only; no behaviour changes. NEXT_PUBLIC_FRONT_DOOR_V15=off restores the previous hero copy.
 */
export function isFrontDoorV15Enabled(): boolean {
  const v = process.env.NEXT_PUBLIC_FRONT_DOOR_V15
  return v !== 'off' && v !== 'false'
}

/**
 * v17 Phase 6. A signed-out visitor to /mirror sees a first look (built from the decisions saved on this browser) before the ask
 * to link an email, instead of the email box alone. NEXT_PUBLIC_MIRROR_PREVIEW=off restores the email box alone.
 */
export function isMirrorPreviewEnabled(): boolean {
  const v = process.env.NEXT_PUBLIC_MIRROR_PREVIEW
  return v !== 'off' && v !== 'false'
}

/**
 * v18. The first-visit screen leads with consequential business decisions: the headline and sub-line, six founder starting points
 * above the existing category pills, and a founder sample result. The product itself is not narrowed: the box accepts anything,
 * every existing category remains, and personal decisions are supported. NEXT_PUBLIC_FOUNDER_FRONT_DOOR=off restores the v15
 * first-visit screen exactly. Build-time (NEXT_PUBLIC_): needs a fresh build.
 */
export function isFounderFrontDoorEnabled(): boolean {
  const v = process.env.NEXT_PUBLIC_FOUNDER_FRONT_DOOR
  return v !== 'off' && v !== 'false'
}

/**
 * Dec 2026. The first-visit brand introduction (components/FirstVisitIntro.tsx): a ~7 second full-screen film that plays once for a
 * brand-new visitor, then dissolves to the product screen. On by default. NEXT_PUBLIC_FIRST_VISIT_INTRO=off removes the overlay and
 * its pre-paint script entirely. Build-time (NEXT_PUBLIC_): needs a fresh build.
 */
export function isFirstVisitIntroEnabled(): boolean {
  const v = process.env.NEXT_PUBLIC_FIRST_VISIT_INTRO
  return v !== 'off' && v !== 'false'
}

/**
 * Dec 2026. The "disagree" front door: the first-visit screen leads with "Tell us what you've already decided. We'll argue the other
 * side.", one primary action, one rotating example plus a guided link, and (by decision) the social-proof pill, the intro-video
 * link and the two collapsed disclosures above the fold. NEXT_PUBLIC_DISAGREE_FRONT_DOOR=off|false restores the v18 founder front
 * door exactly (which itself still has its own NEXT_PUBLIC_FOUNDER_FRONT_DOOR switch). Build-time (NEXT_PUBLIC_): needs a fresh build.
 */
export function isDisagreeFrontDoorEnabled(): boolean {
  const v = process.env.NEXT_PUBLIC_DISAGREE_FRONT_DOOR
  return v !== 'off' && v !== 'false'
}
