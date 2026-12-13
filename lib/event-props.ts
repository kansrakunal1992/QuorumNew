// lib/event-props.ts
// ── Privacy guard for intake / Council-launch analytics props (pure) ─────────
//
// `cleanProps` in app/api/events/route.ts stores any string up to 200 characters a client sends, so privacy
// used to depend entirely on every caller. For the Natural Intake events this is now enforced on the server:
// only known prop KEYS are kept, and string VALUES must look like identifiers (letters, digits and . _ : , | -
// — no spaces), so a sentence of free text, an option label or a name cannot be stored even if a future caller
// passes one by mistake. Numbers and booleans pass through. Everything else is dropped silently.

import { CONTEXT_KEYS } from '@/lib/event-context'

type Prim = string | number | boolean | null

const INTAKE_EVENTS = new Set([
  'intake_card_group_shown', 'intake_card_answered', 'intake_card_freetext_opened', 'intake_council_ready',
  'intake_summary_shown', 'intake_summary_action', 'intake_summary_feedback', 'intake_reflection_shown',
  'intake_step_shown', 'intake_checkpoint_error', 'council_launch_requested', 'council_execution_started',
  'council_specificity_feedback',
  // R1-7: the website's anonymous visit / click counts. A page name and a button name only.
  'site_view', 'site_cta_click',
  // R1-7: verdict timing, save funnel, optional tour. Timings and booleans only.
  'verdict_shown', 'record_save_clicked', 'record_saved', 'record_save_failed', 'tour_offer_shown', 'tour_offer_accepted', 'tour_offer_dismissed',
  // v14: cookie banner outcome, errors, sign-in-before-Council gate, payment funnel, record + outcome, guest orders.
  // Same rule as above: known keys only, identifier-shaped values only.
  'consent_shown', 'consent_accepted', 'consent_rejected', 'client_error', 'convene_gate_shown',
  'paywall_viewed', 'checkout_opened', 'payment_success', 'payment_failed', 'checkout_dismissed',
  'record_viewed', 'outcome_recorded', 'guest_order_created', 'guest_order_paid',
  // Nov 2026: prepopulated decision link. Length and flags only; the sanitizer below drops any free text.
  'decision_prefill_loaded',
  // v15: commit step, Decision Desk, front door. Counts and identifiers only.
  'decision_locked', 'commit_deferred', 'desk_viewed', 'desk_card_clicked', 'nav_clicked', 'front_door_section_opened',
  // v16: Mirror overview. Counts and fixed labels only.
  'mirror_overview_viewed', 'mirror_insight_expanded',
  // Dec 2026: first-visit introduction. viewport, ms_watched and via only.
  'intro_started', 'intro_skipped', 'intro_completed',
  // v17: "something we didn't ask". Counts and the flow cohort only.
  'left_out_shown', 'left_out_submitted', 'left_out_dismissed', 'mirror_insight_dismissed', 'mirror_preview_viewed',
])

const ALLOWED_KEYS = new Set([
  'chat_intake_id', 'flow_version', 'viewport', 'intake_step',
  'question_id', 'slot_key', 'decision_category', 'select_mode', 'min_selections', 'max_selections', 'option_count',
  'adaptive', 'essential', 'sensitive', 'companion', 'group_count',
  'response_type', 'selected_count', 'option_ids', 'used_free_text', 'all_selected', 'met_minimum', 'ms_to_answer',
  'readiness_state', 'unknown_count', 'card_groups_answered', 'skipped_count', 'has_tension', 'ms_to_ready',
  'user_submissions', 'card_taps', 'stakes', 'deferred_count', 'gap_count', 'reflections_shown', 'changed_from_original',
  'action', 'edited', 'shown', 'reason', 'stage', 'captured',
  'derived_answers', 'typed_answers', 'derived_reviewed_on_reveal', 'lean_saved',
  // v10: whether the quick check was shown, how many chat-covered answers were recorded without a screen, and the
  // post-Council "did this feel specific to you?" answer (yes | partly | no)
  'check_shown', 'auto_recorded', 'specific', 'priority_source',
  // v14: timings (ms), where an error happened and what kind, consent choice, payment plan/surface, notification source
  'ms_on_confirm', 'api_ms', 'where', 'kind', 'status', 'via', 'functional', 'plan', 'surface', 'trigger',
  'source', 'helped', 'from_notification', 'founding',
  // Nov 2026: decision_prefill_loaded (number of characters loaded, and whether the link carried more than we keep)
  'prefill_chars', 'prefill_truncated',
  // v15: commit step (days_out, signed_in, via), Desk (per-section counts, section, action), nav (to)
  'days_out', 'signed_in', 'due_count', 'open_count', 'waiting_count', 'unexamined_count', 'parked_count', 'total_count',
  'section', 'to',
  // v16: Mirror overview (confidence is one of early / emerging / established / fact)
  'confidence', 'learned_count', 'watch_count', 'mode',
  // v17
  'items_count', 'answered_count',
  // v18: the topic group of a decision (a fixed small set of labels, never text)
  'decision_kind', 'segment',
  // R1-7 / R1-4: time from page load to the finished verdict, whether it streamed live, and whether the priority was given
  'ms_to_verdict', 'live', 'priority_saved',
  // Dec 2026: first-visit introduction (milliseconds the film was watched)
  'ms_watched',
  // R1-7: website beacon (which page, which button)
  'page', 'cta', 'target',
])
const CONTEXT_KEY_SET: ReadonlySet<string> = new Set(CONTEXT_KEYS)

// Identifier-looking strings only: no spaces, no sentence punctuation.
const SAFE_STRING = /^[A-Za-z0-9._:,|\-]{1,120}$/

export const isIntakeEvent = (event: string): boolean => INTAKE_EVENTS.has(event)

export function sanitizeIntakeProps(event: string, raw: Record<string, Prim>): Record<string, Prim> {
  if (!INTAKE_EVENTS.has(event)) return raw
  const out: Record<string, Prim> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (!ALLOWED_KEYS.has(k) && !CONTEXT_KEY_SET.has(k)) continue
    if (v === null || typeof v === 'boolean' || typeof v === 'number') out[k] = v
    else if (typeof v === 'string' && SAFE_STRING.test(v)) out[k] = v
  }
  return out
}
