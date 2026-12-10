// lib/decision-reroute.ts
// ── Keeping the kind of decision honest (R2-1) ───────────────────────────────────────────────────────────────────
//
// Seen in a first-visitor test: "I'm considering taking a lower-paid role at a startup" was filed as "Leaving to work
// for yourself". The questions, the "Still open" list, the Council brief and the saved record all hang off that label,
// so one wrong label put founder questions (clients, income to replace) into a salaried-job decision.
//
// Two jobs, both pure (no network, no storage), so the server turns and the confirm screen can share them:
//   1. employmentOfferOverride / rerouteForText — notice when the person's own words describe a salaried role at a startup
//      while the decision is filed under a self-employment / founding kind, and move it to the job-offer playbook.
//      The person's words win over the label; a clear self-employment signal ("my own", "freelance", "co-founder") stops it.
//   2. resetForKindChange — whenever the kind changes (this guard, the planner re-picking, or the person correcting the
//      statement), drop everything that belonged only to the OLD kind's slots, so stale answers, "not sure" marks, to-dos
//      and pending questions from the wrong playbook cannot reach the checkpoint, the Council brief or the record.

import type { ChatDecisionState, DecisionKind } from '@/lib/types'
import { baseKindOf, classifyPlaybook, isPlaybookId, matchesPlaybook } from '@/lib/decision-playbooks'
import { slotsFor } from '@/lib/chat-intake-brief'
import { auditKind, SELF_EMPLOYMENT } from '@/lib/decision-kind-audit'

export const STARTUP_JOB_KIND = 'job_offer.startup_vs_corporate' as const

// A salaried role / offer at a startup: "take a role at a startup", "offer from a startup", "join a startup", "startup job".
const EMPLOYMENT_AT_STARTUP = new RegExp(
  [
    '\\b(?:take|taking|accept|accepting|join|joining|move to|moving to|switch to|switching to|go to|going to|work (?:at|for))\\b[^.?!\\n]{0,40}\\b(?:start-?up)\\b',
    // {0,40}, not {0,15}: "role at an early-stage startup" has 16 characters between the preposition and "startup" and used to slip through.
    '\\b(?:role|job|position|offer|employee|employment|salary|pay|paid)\\b[^.?!\\n]{0,30}\\b(?:at|with|from|in|for)\\b[^.?!\\n]{0,40}\\b(?:start-?up)\\b',
    '\\b(?:start-?up)\\b[^.?!\\n]{0,25}\\b(?:offer|role|job|position)\\b',
  ].join('|'), 'i')

// Kinds that the guard may move away from: founding / self-employment. A job-offer or toxic-job kind chosen by the
// planner is left alone — the guard exists for the "startup job filed as going it alone" mix-up, not as a general override.
const isFoundingOrSelfEmploymentKind = (kind: string | null | undefined): boolean =>
  kind === 'career_exit.freelance' || kind === 'career_exit' || kind === 'business' || (typeof kind === 'string' && kind.startsWith('business.'))

/** The playbook the person's words point to when they are describing a salaried startup role filed under a founding kind. */
export function employmentOfferOverride(texts: Array<string | null | undefined>, current: string | null | undefined): typeof STARTUP_JOB_KIND | null {
  if (!isFoundingOrSelfEmploymentKind(current)) return null
  const joined = texts.map(t => (t ?? '').trim()).filter(Boolean).join(' \n ')
  if (joined.length < 8) return null
  if (SELF_EMPLOYMENT.test(joined)) return null
  return EMPLOYMENT_AT_STARTUP.test(joined) ? STARTUP_JOB_KIND : null
}

const without = <T>(list: T[] | undefined, drop: Set<T>): T[] | undefined => list ? list.filter(x => !drop.has(x)) : list
const omitKeys = <V>(rec: Record<string, V> | undefined, drop: Set<string>): Record<string, V> | undefined => {
  if (!rec) return rec
  const out: Record<string, V> = {}
  for (const [k, v] of Object.entries(rec)) if (!drop.has(k)) out[k] = v
  return out
}

/**
 * Drop every per-slot record that belonged only to the previous kind's questions. Slots with the same key in the new kind
 * (for example "alternatives") keep their answers. Pending questions about a dropped slot are cleared.
 */
export function resetForKindChange(s: ChatDecisionState, previousKind: DecisionKind | string | null | undefined): ChatDecisionState {
  if (!previousKind || previousKind === s.decisionKind) return s
  const prev    = slotsFor(previousKind as DecisionKind)
  const keep    = new Set(slotsFor(s.decisionKind).map(x => x.key))
  const stale   = new Set(prev.map(x => x.key).filter(k => !keep.has(k)))
  if (!stale.size) return s
  const keepFindOut = new Set(slotsFor(s.decisionKind).map(x => x.findOut).filter((x): x is string => !!x))
  const staleFindOut = new Set(prev.filter(x => stale.has(x.key)).map(x => x.findOut).filter((x): x is string => !!x && !keepFindOut.has(x)))
  const out: ChatDecisionState = {
    ...s,
    facts:         omitKeys(s.facts, stale),
    cardAnswers:   omitKeys(s.cardAnswers, stale),
    askCounts:     omitKeys(s.askCounts, stale),
    unknownFacts:  without(s.unknownFacts, stale),
    naSlots:       without(s.naSlots, stale),
    skippedSlots:  without(s.skippedSlots, stale),
    deferredSlots: without(s.deferredSlots, stale),
    gapSlots:      without(s.gapSlots, stale),
    todos:         without(s.todos, staleFindOut),
  }
  if (s.pending && 'slotKey' in s.pending && s.pending.slotKey && stale.has(s.pending.slotKey)) out.pending = null
  return out
}

/**
 * Apply the person's own words to the kind. Used on the confirm screen after "Not quite — let me fix it", and by the
 * checkpoint route before the Council brief is built, so a corrected decision is briefed as what it now is.
 * Moves the kind only when (a) a salaried startup role is described under a founding kind, or (b) the words clearly point
 * to a DIFFERENT specific situation and no longer fit the current one. Anything else returns the state unchanged.
 */
export function rerouteForText(state: ChatDecisionState, text: string | null | undefined): ChatDecisionState {
  const words = (text ?? '').trim()
  if (!words) return state
  const current = state.decisionKind ?? null
  let target: DecisionKind | null = employmentOfferOverride([words], current)
  if (!target && current) {
    // The corrected sentence is the person's own word on it: apply the same audit the planner's pick gets (veto + cross-family).
    const audit = auditKind(current, [words], { allowCrossFamily: true })
    if (audit.changed && audit.kind && audit.kind !== 'other') target = audit.kind
  }
  if (!target && isPlaybookId(current)) {
    const best = classifyPlaybook(words)
    if (best && best.playbook.id !== current && !matchesPlaybook(words, current) && baseKindOf(best.playbook.id) !== null) {
      target = best.playbook.id as DecisionKind
    }
  }
  if (!target || target === current) return state
  return resetForKindChange({ ...state, decisionKind: target }, current)
}
