export type PersonaKey =
  | 'contrarian'
  | 'risk_architect'
  | 'pattern_analyst'
  | 'stakeholder_mirror'
  | 'elder'
  | 'competitor'
  | 'synthesis'
  | 'decision_brief'

export interface PersonaMeta {
  key: PersonaKey
  label: string
  tagline: string
  prompt: string
  /** Consolidation (round 2): was three independently-maintained copies —
   *  ACCENT_COLORS in PersonaPanel.tsx, ACCENTS in CouncilWeightingStrip.tsx,
   *  personaAccent in CouncilGlanceStrip.tsx — all holding the same six
   *  values. One home now; all three read persona.accentColor instead.
   *  Optional because synthesis/decision_brief (the two non-advisor entries
   *  in PERSONAS) never had one in any of the three original maps — each
   *  consuming file already falls back to its own neutral default when this
   *  is absent, same as before. */
  accentColor?: string
}

export interface Message {
  id?: string
  session_id?: string
  created_at?: string
  persona: PersonaKey
  role: 'assistant' | 'user'
  content: string
}

export type RegisterMode = 'analytical' | 'clarification'

// ── SB-1: Framing intent ───────────────────────────────────────────────────────
// Three-way intent captured at session start.
// Maps to register_mode: 'clarify' → 'clarification', 'challenge'|'right' → 'analytical'.
// The more nuanced signal (vs. binary register_mode) is injected into council context in SB-3.
export type FramingIntent = 'challenge' | 'clarify' | 'right'

// ── SB-1: User profile ─────────────────────────────────────────────────────────
// Archetype values (self-selected, one of 6)
export type Archetype =
  | 'builder'      // Creating something that doesn't exist yet
  | 'steward'      // Protecting and growing what I've been trusted with
  | 'achiever'     // Optimising for outcomes and keeping score
  | 'connector'    // Decisions through relationships and what they signal
  | 'protector'    // Guard against loss before pursuing gain
  | 'challenger'   // Tests assumptions and questions default paths

// Fear values (multi-select up to 2)
export type PrimaryFear =
  | 'wrong'        // Fear of getting it wrong
  | 'judgment'     // Fear of what others will think
  | 'loss'         // Fear of losing what I've built
  | 'missed'       // Fear of missing the better path
  | 'safe'         // Fear of being the person who played it too safe
  | 'irreversible' // Fear of the irreversible mistake

export type LifeStage   = 'building' | 'scaling' | 'transition' | 'legacy'
export type RiskStance  = 'conservative' | 'balanced' | 'bold'

export interface UserProfile {
  id:            string
  user_id:       string
  archetype?:    Archetype | null
  primary_fears?: PrimaryFear[] | null
  mbti_type?:    string | null
  life_stage?:   LifeStage | null
  risk_stance?:  RiskStance | null
  created_at:    string
  updated_at:    string
}

// ── SB-1: Validation state ─────────────────────────────────────────────────────
export type ValidationState = 'pending' | 'confirmed' | 'corrected'

// ── Natural Intake (v1): decision option vocabulary ──────────────────────────
// Missing piece #3 (Kunal's natural-process note): most decisions aren't a
// binary between two named options — "wait", "don't act", and "run a cheap
// experiment first" are frequently the real answer. Used inside
// ChatDecisionState.options[].type and ChatDecisionState.leaningType below.
// Deliberately NOT merged into Session.initial_instinct — that field is the
// classic flow's existing 3-value (accept/reject/unsure) UI and is untouched
// by this addition.
export type DecisionOptionType = 'act' | 'dont_act' | 'wait' | 'gather_info' | 'experiment'

export interface Session {
  id: string
  user_id?: string
  created_at: string
  decision_text: string
  context_text?: string
  status: 'active' | 'completed'
  register_mode?: RegisterMode
  decision_type_primary?: string | null
  stakes_reversibility?: string | null
  // ── Sprint Chunk 1: commitment capture + rule recall ─────────────────────
  // commitment_leaning:      "Where are you leaning + first move?" (clubbed)
  // commitment_switch:       "What would change your course?" (clubbed)
  // commitment_review_date:  ISO date string (YYYY-MM-DD) — primary retention hook
  // commitment_captured_at:  ISO timestamp — null means not yet captured
  // rule_recall_choice:      user action when a rule was surfaced mid-session
  // rule_recall_rule_text:   the rule text that was surfaced
  commitment_leaning?:      string | null
  commitment_switch?:       string | null
  commitment_review_date?:  string | null
  commitment_captured_at?:  string | null
  rule_recall_choice?:      'applied' | 'exception' | 'ignored' | null
  rule_recall_rule_text?:   string | null
  // ── RET-5 Sprint 1: linked revisit ────────────────────────────────────────
  // Set when this session originated from a "Reanalyze" on another session.
  // Resolved server-side in /api/session POST and validated against the
  // requester's identity — never trust this field if it appears client-side.
  parent_session_id?:       string | null
  // ── Identity chain ─────────────────────────────────────────────────────────
  user_email?:              string | null
  device_id?:               string | null
  // ── SB-1: Framing intent + validation ──────────────────────────────────────
  framing_intent?:               FramingIntent | null
  validation_state?:             ValidationState
  validation_emotion_confirmed?: boolean | null
  validation_correction?:        string | null
  // S2-05: prior session correction carried into this session at creation time
  // so council context can inject it at persona-call time (before current-session validation runs)
  validation_correction_carry?:  string | null
  // S2-01: post-synthesis confidence re-rate (1–10 tap widget in SynthesisCard)
  post_decision_confidence?:     number | null
  // O3: cached Decision-Maker Observation line, Mirror subscribers only
  decision_observation?:         string | null
  // ── Unified Session, Tier 2: prediction layer (sprint_prediction_layer.sql) ──
  // All nullable — absent on any session created before the migration ran,
  // or with the flag off. Fetched automatically since app/session/[id]/page.tsx
  // uses select('*'); typed here so SessionView can read them without a cast.
  initial_instinct?:               'accept' | 'reject' | 'unsure' | null
  // R1-4: true when the person chose not to say where they were leaning, so the session page does not block on it.
  instinct_skipped?:               boolean | null
  optimization_priority?:          string | null
  quorum_predicted_choice?:        string | null
  quorum_prediction_reasoning?:    string | null
  quorum_prediction_used_search?:  boolean | null
  final_decision?:                 string | null   // encrypted at rest — decrypt() before display
  final_decision_locked_at?:       string | null
  prediction_matched_final?:       boolean | null
  // ── Natural Intake (v1): provenance + depth ────────────────────────────────
  // intake_mode:     which front door produced this session. 'classic' is the
  //                  default and column default in Postgres — every session
  //                  created before this migration, and every classic-form
  //                  session created after it, reads 'classic'.
  // chat_intake_id:  links back to the pre-session chat transcript, when
  //                  intake_mode === 'chat'.
  // session_depth:   null until the session reaches a depth milestone this
  //                  v1 drop actually sets — 'checkpoint' when the chat
  //                  checkpoint creates the session, 'council' if Convene
  //                  the Council is chosen afterward. NOT currently read by
  //                  any shipped Mirror code (see docs/MIRROR_TOUCHPOINTS_v1.md)
  //                  — reserved for the deferred fast-follow.
  intake_mode?:              'classic' | 'chat'
  chat_intake_id?:           string | null
  session_depth?:            'checkpoint' | 'council' | null
}

export interface DecisionRecord {
  session: Session
  messages: Message[]
}

// ── Natural Intake (v1): pre-session chat ─────────────────────────────────────
// A chat_intake exists before a `sessions` row does — see
// supabase/sprint_natural_intake_v1.sql for the full rationale. Once the
// checkpoint fires, the assembled decision_text/context_text is sent through
// the EXISTING POST /api/session, and this record is linked to the session
// it produced.

export type ChatIntakeStatus = 'active' | 'checkpointed' | 'abandoned'

export interface ChatDecisionOption {
  label:  string
  type:   DecisionOptionType
}

export interface ChatStakeholderMention {
  name:          string
  role?:         string | null
  // Missing piece #6 (Kunal's natural-process note): why this person, not
  // just that they exist. User-stated only — Quorum never infers this.
  consultReason?: 'expertise' | 'challenge' | 'approval' | 'affected' | 'trust' | null
}

// ── Natural Intake (v7): adaptive decision brief ──────────────────────────────
// The chat no longer works through a fixed checklist. It fills a "brief" whose
// slots depend on the KIND of decision (see lib/chat-intake-brief.ts), and
// each slot ends up known, explicitly unknown, or not applicable.
// The broad TYPES of decision. Each has its own required questions (lib/chat-intake-brief.ts KIND_SLOTS).
export type BaseDecisionKind =
  | 'career_exit' | 'job_offer' | 'relocation' | 'money' | 'business'
  | 'relationship' | 'education' | 'purchase' | 'other'
  // Nov 2026: decision types that used to collapse into `other` or be force-fit into `purchase` / `money`.
  | 'housing' | 'health' | 'family' | 'team' | 'product'
  // Nov 2026 (playbook library): work decisions that are not quitting or an offer, and everyday / small decisions.
  | 'career_move' | 'lifestyle'

// A PLAYBOOK is a specific, ready-made situation inside a type: 'housing.buy', 'relationship.breakup',
// 'lifestyle.pet'. It inherits from its parent type and adds sharper questions and answer cards
// (lib/decision-playbooks.ts + lib/playbook-data.ts). Namespacing the id under the parent means everything that already
// carries a decisionKind around (state, analytics, the planner) carries a playbook for free.
export type PlaybookId = `${Exclude<BaseDecisionKind, 'other'>}.${string}`

export type DecisionKind = BaseDecisionKind | PlaybookId

export type ChatRichness = 'rich' | 'medium' | 'sparse'
export type ChatPhase    = 'gathering' | 'playback' | 'done'

// What the last Quorum message is waiting on — lets the next turn map a
// short answer or tapped chip onto the right slot, and lets a resumed chat
// show the same chips again.
export interface ChatPendingTurn {
  kind:     'ask' | 'smart_friend' | 'playback' | 'correct'
  slotKey?: string | null
  chips:    string[]
  /** v8: the card group shown for this question, so a resumed chat shows the same cards. */
  card?:    ChatCardGroup | null
  /** v9: a second, related card group shown in the SAME message (progressive: it opens after the first is answered). */
  companion?: ChatCardGroup | null
  /** v11: a third related group in the same message (opens after the second). */
  companion2?: ChatCardGroup | null
  /** v9: what the extra (smart-friend) question was about, so the answer can settle the right thing. */
  gap?:       string | null
}

// Returned to the client with every reply.
export interface ChatQuickReplies {
  kind:     'ask' | 'playback' | 'none'
  slotKey?: string | null
  chips:    string[]
  /** v8: when present the client renders selectable cards instead of plain chips. `chips` stays populated as a fallback for older clients. */
  card?:    ChatCardGroup | null
  /** v9: second related group in the same step (see ChatPendingTurn.companion). */
  companion?: ChatCardGroup | null
  /** v11: third related group in the same step (see ChatPendingTurn.companion2). */
  companion2?: ChatCardGroup | null
}

// ── Natural Intake (v8): card groups inside the chat ─────────────────────────
// A card group is ONE brief slot's question shown as selectable cards. The slot
// list (lib/chat-intake-brief.ts) is still what decides what is asked and when
// the chat is done; cards only change how an answer is given. Typing always
// works. Built by lib/chat-intake-cards.ts (approved templates + model
// adaptation + validation); never hand-built by the model.
export type ChatCardResponseType =
  | 'cards'            // one or more cards selected (free text optional)
  | 'free_text_only'   // ignored the cards and typed
  | 'none_fit'         // "None of these fit" + their own words
  | 'not_sure'
  | 'prefer_not'
  | 'skip'

export interface ChatCardOption {
  /** Stable analytics id. Approved templates: "why_now.burnout". Model-adapted options: "why_now.a1". */
  id:           string
  label:        string
  description?: string
  /** "Nothing really" style options: selecting one clears the others (and vice versa). */
  exclusive?:   boolean
}

export interface ChatCardGroup {
  questionId:               string          // stable: "<kind>.<slotKey>"
  slotKey:                  string
  decisionCategory:         string          // a DecisionKind, or "other"
  title:                    string          // the question — used as the group's accessible name
  instruction:              string          // "Choose at least one. Select as many as apply."
  options:                  ChatCardOption[]
  minSelections:            number
  maxSelections:            number | null   // null = no maximum
  allowSelectAll:           boolean
  essential:                boolean
  allowSkip:                boolean
  allowNotSure:             boolean
  allowNoneOfThese:         boolean
  allowPreferNotToSay:      boolean
  freeTextCanSatisfyMinimum: boolean
  freeTextLabel:            string
  freeTextPlaceholder:      string
  freeTextMaxLength:        number
  sensitivity:              'normal' | 'sensitive'
  adaptive:                 boolean         // true when any option was adapted by the model
}

/** What the client reports about a card answer. Never contains free text — that travels as the chat message. */
export interface ChatCardResponseMeta {
  questionId:      string
  responseType:    ChatCardResponseType
  selectedIds:     string[]
  usedFreeText:    boolean
}

/** What is kept in decision_state about a card answer: ids and labels only, never the person's free text. */
export interface ChatCardAnswer {
  questionId:     string
  slotKey:        string
  responseType:   ChatCardResponseType
  selectedIds:    string[]
  selectedLabels: string[]
  usedFreeText:   boolean
  selectedAll:    boolean
  exchange:       number
  /** The person later changed their mind about this slot in their own words (the tap is kept, flagged — never silently dropped). */
  superseded?:    boolean
}

// The running notes state a fast, cheap model updates after every chat turn.
// Every field is optional by design (section 4C of the plan: "only what has
// evidence" gets filled in — no field is required to progress the chat).
export interface ChatDecisionState {
  decisionStatement?:  string | null
  options?:            ChatDecisionOption[]
  leaningOptionType?:  DecisionOptionType | null
  stakeholders?:       ChatStakeholderMention[]
  deadline?:           string | null
  reversibility?:      'reversible' | 'somewhat_reversible' | 'irreversible' | null
  assumptions?:        string[]
  unknowns?:           string[]
  evidence?:           string[]
  // Missing piece #5: "what would be enough evidence to change your mind" —
  // used as the stop-early signal, not just a field for its own sake.
  decisionThreshold?:  string | null
  // The very first chat turn's answer, before Quorum has said anything.
  // Missing piece #1 — kept distinct from any later, more considered lean.
  initialReaction?:    DecisionOptionType | null
  userCorrections?:    string[]
  // ── v4: Examiner-aligned slots, captured conversationally ────────────────
  // The Examiner always asks E0 (gut / emotion) and C0 (what a good outcome
  // looks like). Capturing them in the chat lets the checkpoint confirm them
  // with one tap instead of asking the person the same thing twice.
  // Both are the person's own words, as closely as the transcript allows.
  gutFeeling?:         string | null
  successPicture?:     string | null
  // -- Oct 2026: in-chat gating (lib/chat-intake-gates.ts) ----------------------
  // The upstream DECISION this one hinges on, if the person said so (Examiner rule R1, caught
  // inside the chat instead of after the Council has run), and what they chose to do about it.
  dependency?:         { text: string; choice?: 'keep_going' | 'park_this' } | null
  // ── v4: set ONLY by the end-of-chat chips (POST /api/chat-intake/lean) ───
  // Never written by the extraction model, and carried forward across
  // extraction runs by lib/chat-intake-state.ts so a later chat turn can't
  // silently drop them. chosenLean uses the same 3-value contract as
  // sessions.initial_instinct; chosenLeanLabel is the exact option text the
  // person tapped (null for "not sure yet").
  chosenLean?:           'accept' | 'reject' | 'unsure' | null
  chosenLeanLabel?:      string | null
  optimizationPriority?: string | null
  // ── v7: adaptive decision brief (all written by the server, never the client) ──
  decisionKind?:          DecisionKind | null
  facts?:                 Record<string, string>   // slot key -> the person's own words, short
  unknownFacts?:          string[]                 // slot keys the person said they don't know
  naSlots?:               string[]                 // slot keys that don't apply to this person
  todos?:                 string[]                 // "find out" items created from unknowns
  askCounts?:             Record<string, number>   // slot key -> times asked (never more than 2)
  richness?:              ChatRichness | null      // how much the first message already told us
  walkthrough?:           boolean                  // person chose "Walk me through it"
  phase?:                 ChatPhase
  playbackShown?:         number
  smartFriendAsked?:      boolean
  pending?:               ChatPendingTurn | null
  // ── v8: cards ─────────────────────────────────────────────────────────────
  cardAnswers?:           Record<string, ChatCardAnswer>   // slot key -> how it was answered (ids / labels only)
  skippedSlots?:          string[]                         // slots the person skipped or preferred not to answer (no to-do is made)
  contradictions?:        string[]                         // tensions the model noticed — Quorum's reading, NOT confirmed by the person
  // ── v9: depth, readiness, reflection ─────────────────────────────────────
  stakes?:                'low' | 'medium' | 'high'        // model's read of the decision's weight (see lib/chat-intake-depth.ts effectiveStakes)
  deferredSlots?:         string[]                         // required slots deliberately NOT asked because they were not material — handed to the Council as "not asked"
  gapSlots?:              string[]                         // CRITICAL slots still unresolved when the chat had to stop (ceiling / "that's enough")
  closedBy?:              'ready' | 'ceiling' | 'user'
  reflectionCount?:       number                           // reflections shown (counts only; the text lives in the transcript)
  turnsSinceReflection?:  number                           // consecutive question turns without a grounded reflection
  flowVersion?:           string                           // intake flow identifier, for historical comparison (lib/chat-intake-depth.ts INTAKE_FLOW_VERSION)
  correctedSlots?:        string[]                         // notes only (never persisted): slots whose earlier answer the person has just changed
  reflectionPrints?:      string[][]                       // hashed word-sets of recent reflections — to stop near-repeats (hashes, never text)
  userEditedDecision?:    string                           // the person's own rewrite of the decision — authoritative over every Quorum inference
}

export interface ChatIntake {
  id:               string
  user_id?:         string | null
  user_email?:      string | null
  device_id?:       string | null
  status:           ChatIntakeStatus
  exchange_count:   number
  decision_state:   ChatDecisionState | null
  initial_reaction: DecisionOptionType | null
  session_id?:      string | null
  created_at:       string
  last_turn_at:     string
}

export interface ChatIntakeMessage {
  id:              string
  chat_intake_id:  string
  role:            'user' | 'quorum'
  content:         string
  turn_order:      number
  created_at:      string
}

// ── Mirror Module Types (Sprint 7a, updated Sprint 19) ────────────────────────

// Gate states:
//   auth    → not authenticated
//   locked  → authenticated, < 3 sessions, no access row
//   teaser  → ≥ 3 sessions, no valid subscription (shows teaser UI)
//   unlocked → valid subscription (advisory always; annual/monthly if not expired)
export type MirrorGateState = 'auth' | 'locked' | 'teaser' | 'unlocked'

// Internal access-check result (used by getMirrorAccessState helper)
export type MirrorAccessState = 'unlocked' | 'teaser' | 'locked'

// Sprint 21: Style calibration — which advisor lens the user responds to most
export type StyleCue = 'direct' | 'challenge' | 'pattern' | 'risk' | 'stakeholder' | 'long'

// Subscription plan types
// 'lifetime' retired (Phase 2, repricing sprint) — no longer offered or grantable.
// getMirrorAccessState() retains a defensive check for any legacy 'lifetime' rows.
export type SubscriptionPlan = 'monthly' | 'annual' | 'advisory'

// ── Product tier (Locked v1 pricing doc) ────────────────────────────────────
// Orthogonal to SubscriptionPlan/MirrorTier above — those describe the Mirror
// *feature* subscription (billing cycle, advisory cohort). ProductTier
// describes which of the three named plans (Free/Elite/Private) the account
// is on, and is what lib/ai-client.ts's tiered routing reads to pick a model.
// 'free' has no mirror_access row at all (same absence-means-free convention
// getMirrorAccessState() already uses) — only 'elite'/'private' are ever
// stored in mirror_access.product_tier.
export type ProductTier = 'free' | 'elite' | 'private'

// Only meaningful when ProductTier === 'private' — the buyer's self-hosted
// Option A (qwen) vs Option B (mistral) choice, TD-LD-7. Option B is
// disclosed as lower reasoning quality; that trade is made at sale time, not
// silently defaulted.
export type PrivateModelFamily = 'qwen' | 'mistral'

// ── Per-user model routing override (TD-LD-10/TD-LD-11) ────────────────────
// Checked BEFORE the tier's default model mapping in lib/ai-client.ts's
// resolveProvider() — lets one account (typically the founder's own, for
// testing) force a specific model regardless of its product_tier, while
// every other account routes normally. Same vocabulary as ai-client.ts's
// internal ResolvedTarget.kind, so there's one taxonomy of "what can handle
// a request" across the whole system. NULL (mirror_access default) means no
// override — use the tier default.
export type RouteOverride = 'deepseek' | 'mistral_cloud' | 'anthropic_elite' | 'qwen_selfhosted' | 'mistral_selfhosted'

// ── Per-customer Private tier deployment (replaces the old global
// QWEN_SELFHOSTED_*/MISTRAL_SELFHOSTED_* env vars) ──────────────────────────
// One customer's self-hosted endpoint — their own cloud account, their own
// URL/key, serving both fast and premium roles. See
// supabase/add_private_deployments.sql and lib/product-tier.ts.
export interface PrivateEndpoint {
  baseUrl:      string
  apiKey:       string
  fastModel:    string
  premiumModel: string
}

// ── Mirror tier (Phase 4) ─────────────────────────────────────────────────────
// 'mirror'   → self-serve Mirror subscription (Elite, ₹2,999/mo · ₹29,999/yr)
// 'advisory' → manually-granted access (access_type === 'advisory') — since
//              Phase 6, a provenance marker only (how this access was
//              provisioned), not a distinct feature tier; 'mirror' and
//              'advisory' get identical features. See
//              supabase/retire_advisory_tier.sql.
// Only meaningful when gateState === 'unlocked'; locked/teaser users are 'mirror'.
export type MirrorTier = 'mirror' | 'advisory'

export interface MirrorStatus {
  authenticated: boolean
  sessionCount: number
  hasAccess: boolean
  gateState: MirrorGateState
  teaserBiases: string[]    // bias_parameter keys shown in teaser state
  tier: MirrorTier           // Phase 4 — drives Advisory-only module gating
  // Founding Elite cohort offer (₹999/mo, cap 20 — see lib/founding.ts).
  // Only meaningful when gateState === 'teaser' (the only state with a
  // purchase CTA); false otherwise. Not a product tier — see lib/founding.ts.
  foundingAvailable: boolean
}

export interface TimelineSession {
  id: string
  decision_text: string
  created_at: string
  register_mode: string | null
  decision_type_primary: string | null
  stakes_reversibility: string | null
  dominant_emotion: string | null
  tagger_status: string | null
  has_outcome: boolean
}

// ── Independence Score (Sprint 7c) ────────────────────────────────────────────

export interface IndependenceScoreEntry {
  score: number
  delta: number | null
  calculated_at: string
  signals: Record<string, number> | null
}

// ── Bias Signal Classification (Sprint 20) ───────────────────────────────────
//
// Contextual read on whether a detected bias is working for or against the
// decision-maker in the specific structural context of a given decision.
// Stored per-session inside activation_contexts JSONB — no new DB column needed.
// Predominant signal across all sessions is surfaced on the fingerprint tile.
export type BiasSignalType = 'distorting' | 'neutral' | 'adaptive'

// ── Mirror Fingerprint (Sprint 7b, updated Sprint 20) ────────────────────────

export interface FingerprintTile {
  biasKey: string
  biasLabel: string
  detectionCount: number
  confidenceWeight: number        // 0–1 accumulated
  confidenceDots: 1 | 2 | 3      // 1=forming, 2=confirmed, 3=conditional
  asymmetryAvg: number
  activationSummary: string | null // "Activates when: X + Y" — derived from contexts
  interpretation: string           // AI-generated, 25–35 words
  isTeaser: boolean                // detection_count === 1 (blurred in paid view)
  signalType: BiasSignalType | null   // Sprint 20: predominant signal across sessions
  sessionIds: string[]                // Sprint 20: source sessions for drawer
  lastFiredAt: string | null          // Sprint M4: most recent session date — drives "Active" badge
}

export interface FingerprintData {
  narrative: string | null         // null if < 2 confirmed patterns
  confirmedTiles: FingerprintTile[] // detection_count >= CONFIRMED_BIAS_THRESHOLD (lib/bias-scorer.ts)
  formingTiles: FingerprintTile[]   // detection_count === 1 (teasers in unlocked view)
  sessionCount: number
  generatedAt: string
  personalBiasTriggers: import('@/lib/bias-trigger-engine').PersonalBiasTrigger[]  // Sprint BT
  // Phase 2 (backend improvement roadmap): fed into the narrative prompt via
  // lib/decision-patterns.ts; also returned here for any future direct
  // surfacing. Null when the underlying pattern hasn't cleared its
  // MINIMUM_EVENTS gate yet — same meaning as narrative: null.
  decisionSpeedSummary: string | null
  riskToleranceSummary: string | null
}

// ── Session preview (Sprint 20: source-decision drawer) ──────────────────────

export interface SessionPreview {
  id: string
  decision_preview: string   // first 90 chars of decision_text
  created_at: string
}

// ── Pattern Store (Sprint 17 / 18b, updated Sprint 20) ───────────────────────

export type RuleType = 'REDIRECT' | 'GATE' | 'FLAG'

export interface RulePattern {
  rule_id:            string
  label:              string
  description:        string
  type:               RuleType
  fire_count:         number
  pct:                number       // fraction of sessions_with_rules — e.g. 0.67
  session_ids:        string[]     // Sprint 20: sessions that fired this rule
  recent_fire_count?: number       // Sprint M4: fires in last 10 sessions — drives ↑ increasing badge
}

export interface DimPattern {
  dim:        string
  label:      string
  avg_score:  number   // 1–5 scale
  high_count: number   // sessions where score >= 4
}

export interface PatternStoreData {
  threshold_met:         boolean
  session_count:         number
  sessions_with_rules:   number
  sessions_with_vectors: number
  patterns:              RulePattern[]
  top_dimensions:        DimPattern[]
}

// ── Benchmark (Sprint 20) ─────────────────────────────────────────────────────

export interface BenchmarkDimension {
  dim:       string
  label:     string
  avg_score: number
}

export interface BenchmarkData {
  insufficient:    boolean
  cluster_size:    number
  top_dimensions:  BenchmarkDimension[]
  top_biases:      string[]   // bias_parameter keys most common in cluster
}

// ── Session Reliability Index (R4) ────────────────────────────────────────────
//
// Per-session unified score computed from 4 data streams.
// Returned by GET /api/mirror/session-score as SessionScoreData[].
//
// Sub-scores (each 0–100):
//   structural        — maxStructuralScore from matches_json. 50 = no history yet (neutral)
//   biasClarity       — inverse of distorting bias presence × asymmetry. 80 = no signals
//   councilConfidence — deterministic from rule_engine_result mode + flag count
//   calibration       — derived from outcomes.calibration_delta. 70 = outcome pending
//
// score (composite) = structural × 0.25 + biasClarity × 0.30 + councilConfidence × 0.20 + calibration × 0.25
//
// actionPlan is a single global action derived from the user's weakest average
// sub-score across all sessions. Same value on every row — UI reads from [0].

export interface SessionScoreData {
  sessionId:            string
  decisionPreview:      string      // first 90 chars of decision_text
  createdAt:            string      // ISO timestamp
  score:                number      // composite 0–100
  structural:           number      // sub-score: structural match quality
  biasClarity:          number      // sub-score: absence of distorting signals
  councilConfidence:    number      // sub-score: structural clarity for analysis
  calibration:          number      // sub-score: confidence calibration quality
  calibrationPending:   boolean     // true if no outcome logged yet for this session
  distortingBiasLabels: string[]    // labels of biases flagged as distorting this session
  actionPlan:           string      // global: what to improve next — always present
}

// ── Context Ingestion (Elite) ─────────────────────────────────────────────────
// Optional, Elite-gated onboarding accelerant. User imports a ChatGPT/Claude
// export (or types a self-description) once; we extract a small set of
// distilled "memory facts" and never persist the raw text. See
// supabase/add_context_ingestion.sql, lib/context-extractor.ts,
// lib/foundational-context.ts, app/api/context-ingestion/*.

export type ContextIngestionSource = 'chatgpt' | 'claude' | 'file_upload' | 'manual' | 'pasted_summary'
// v2: 'file_upload' covers .md/.html/.docx/generic-JSON uploads that aren't
// confidently a native ChatGPT or Claude export shape — see
// lib/context-export-parser.ts. Extraction quality doesn't depend on this
// label; it's provenance only.

export type ContextIngestionStatus =
  | 'uploaded'            // raw text received, not yet processed
  | 'analyzing'           // extraction call in flight (sync or v2 async background task)
  | 'insights_extracted'  // extraction returned; raw_purged_at set atomically
  | 'review_pending'      // candidate facts inserted, awaiting accept/edit/reject
  | 'saved'               // user confirmed with >= 1 fact retained
  | 'discarded'           // v2: user rejected every proposed fact pre-save — distinct from
                          // 'failed' (nothing broke) and 'forgotten' (was saved, then removed).
                          // Bypasses the reimport cooldown, same as 'failed'.
  | 'failed'              // extraction/embedding errored — see error_message
  | 'forgotten'           // user hit "Forget imported context" after a save

export interface ContextIngestion {
  id:                     string
  user_id:                string
  source_type:            ContextIngestionSource
  status:                 ContextIngestionStatus
  char_count:             number | null
  error_message:          string | null
  extraction_model:       string | null
  retry_count:            number
  product_tier_at_import: string | null
  reimport_count:         number
  processed_at:           string | null
  raw_purged_at:          string | null
  last_ingested_at:       string | null
  allow_specific_details: boolean   // v3 — consent for this import; re-asked every time, not sticky
  created_at:             string
  updated_at:             string
}

export type MemoryFactCategory =
  | 'goal'
  | 'value'
  | 'constraint'
  | 'decision_pattern'
  | 'communication_style'
  | 'relationship'
  | 'long_term_context'
  | 'other'

export type MemoryFactStatus = 'proposed' | 'accepted' | 'edited' | 'rejected'

export interface UserMemoryFact {
  id:                string
  user_id:           string
  ingestion_id:      string | null
  category:          MemoryFactCategory
  insight_text:      string     // decrypted, when read via the API
  confidence:        number     // 0–1, LLM-reported
  importance:        number     // 0–1, LLM-reported — used for the top-15 cap
  source:            ContextIngestionSource
  status:            MemoryFactStatus
  is_specific:       boolean   // v3 — true when this fact was extracted under an explicit specific-details opt-in
  last_confirmed_at: string
  created_at:        string
  updated_at:        string
}

// Extraction pipeline's intermediate shape — before embedding/dedup/persistence.
export interface MemoryFactCandidate {
  category:     MemoryFactCategory
  insight_text: string
  confidence:   number
  importance:   number
  is_specific:  boolean   // v3 — always false when the import didn't opt in, regardless of model output
}

export interface MemoryFactCandidateWithEmbedding extends MemoryFactCandidate {
  embedding: number[] | null   // null when the embedding call failed — degrades gracefully
}

// Client → GET /api/context-ingestion response shape.
export interface ContextIngestionStatusResponse {
  enabled:  boolean                 // feature flag state
  locked:   boolean                 // true when tier === 'free' — render the upsell teaser
  tier:     ProductTier
  ingestion: ContextIngestion | null
  facts:     UserMemoryFact[]       // 'proposed' facts during review; 'accepted'/'edited' once saved
  staleFacts: UserMemoryFact[]      // v2: accepted/edited facts past the freshness window — "still true?" nudge
  cooldownDaysRemaining: number     // 0 when a fresh reimport is allowed right now
}
