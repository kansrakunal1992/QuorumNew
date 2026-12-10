// lib/decision-kind-audit.ts
// ── Is the kind the planner picked consistent with what the person actually wrote? (pure) ───────────────────────────
//
// WHY THIS EXISTS (two live observations, Dec 2026)
//   1. "Move our support team to a contractor in the Philippines" was filed as "Moving to another city".
//   2. One sentence about a salaried product role at an early-stage startup was filed correctly on one run and
//      differently on the next.
//
// ROOT CAUSE (same for both)
//   The kind is chosen by an LLM planner (temperature 0.3) from a CLOSED menu of 16 types + 80 situations, and from that
//   point on it is final: lib/chat-intake-turn.ts mergeNotes only let the deterministic read fill a kind that was MISSING
//   or sharpen it *inside* the family the planner had already picked (classifyPlaybook(words, { within })). So
//     - when the menu has no home for the decision (outsourcing a function), the planner takes the nearest-sounding label,
//       and the surface verb "move" is nearer to "Moving to another city" than anything else;
//     - when the planner's pick is in the wrong family (product / career_exit / business for a salaried startup role),
//       the phrase library that would have caught it is never consulted, because it is fenced to the planner's family;
//     - and since the planner is sampled, the same words give different families on different runs.
//   Nothing audited the pick against the person's words, so a wrong pick was as final as a right one.
//
// WHAT THIS DOES
//   The planner proposes, the person's words dispose, and only when the words are conclusive:
//     VETO          structural contradictions that no amount of sampling should survive. Relocation is about the PERSON
//                   changing where they live; if the thing being moved is a team / function / piece of work, it is not one.
//     CROSS-FAMILY  the words clearly point at family B (a phrase-library hit or a strong rule) and give family A, the
//                   planner's pick, no support at all -> B wins. Only while nothing has been answered yet, so answers already
//                   given are never orphaned (resetForKindChange covers the rest).
//     FILL          no kind, or the generic `other`, -> the deterministic first read, as before.
//   When the words are silent the planner's pick stands (a wrong kind is bad, but overruling on no evidence is worse).
//   Net effect: for any sentence the lexicon can read, the final kind no longer depends on which kind the planner sampled.

import type { DecisionKind } from '@/lib/types'
import { baseKindOf, classifyPlaybook } from '@/lib/decision-playbooks'
import { classifyDecision, scoreKinds, SCORE_THRESHOLD } from '@/lib/decision-taxonomy'

export type AuditReason = 'kept' | 'filled' | 'vetoed' | 'cross_family'

export interface KindAudit {
  kind:    DecisionKind | null
  changed: boolean
  reason:  AuditReason
  /** One line a human (or a log) can read: what the words said that the pick could not explain. */
  why?:    string
}

// ── Vetoes: what the pick cannot be, whatever else is true ──────────────────────────────────────────────────────────

const MOVE_VERB   = '(?:move|moving|moved|shift|shifting|relocat\\w+|transfer\\w*|migrat\\w+|offshor\\w+)'
// The things that get moved when it is NOT the person: a team, a function, a piece of work, a site.
const WORK_OBJECT = '(?:team|teams|support|operations|ops|function|department|unit|office|offices|work|workload|production|manufacturing|jobs|roles|headcount|staff|employees|engineers|developers|agents|call cent(?:er|re)s?|data cent(?:er|re)s?|servers?|infrastructure|customer (?:service|support)|back[- ]?office|help ?desk)'
// "move to a team" / "move for a job" / "move in with" are the person moving: the object must follow the verb directly.
const NOT_A_PREPOSITION = '(?!(?:to|from|in|into|out|back|abroad|overseas|away|for|with|near|across|up|over)\\b)'

const MOVING_WORK_NOT_PERSON = new RegExp(
  `\\b${MOVE_VERB}\\s+${NOT_A_PREPOSITION}(?:(?:all|most|some|part|half)\\s+(?:of\\s+)?)?(?:(?:our|my|the|its|their|his|her)\\s+)?(?:[\\w-]+\\s+){0,3}?${WORK_OBJECT}\\b`, 'i')

// The person is also moving themselves ("should I move to Pune and take my team"): then relocation is a fair read.
const PERSON_ALSO_MOVES = /\b(?:i|we)(?:'m| am| are|'re| should| would| could| might| want to| plan to| need to| have to)?(?: (?:thinking of|thinking about|considering|going to|about to))? (?:move|moving|relocate|relocating|shift|shifting) (?:to|abroad|overseas|back|out of|myself|ourselves)\b/i

// Working for yourself or founding something. Any of these means "a role at a startup" is NOT a salaried job. Shared with
// lib/decision-reroute.ts (which imports it from here), so there is one definition of the boundary.
export const SELF_EMPLOYMENT = /\b(?:freelanc\w*|consult(?:ing|ant)\b|self[- ]?employ\w*|my own\b|for myself|on my own|co-?found\w*|found(?:ing)? (?:a|my|our)\b|launch(?:ing)? (?:a|my|our)\b|go(?:ing)? solo|bootstrap\w*|start(?:ing)? (?:my|a|an|our)(?: own)? (?:company|start-?up|business|firm|agency)|quit (?:to|and) (?:start|build|run))/i

function vetoed(base: string | null, text: string): string | null {
  if (base === 'relocation' && MOVING_WORK_NOT_PERSON.test(text) && !PERSON_ALSO_MOVES.test(text)) {
    return 'what is being moved is a team, function or piece of work, not the person'
  }
  return null
}

// ── Support: does the person's wording give THIS family any reason to exist? ────────────────────────────────────────

/** 0 = nothing in the words points at this family; 3 = a strong rule fires; 2 = a phrase-library alias of this family matches. */
export function kindSupport(base: string | null, text: string): number {
  if (!base || base === 'other') return 0
  const rule = scoreKinds(text)[base as DecisionKind] ?? 0
  if (rule >= SCORE_THRESHOLD) return 3
  return classifyPlaybook(text, { within: base }) ? 2 : 0
}

// ── The audit ───────────────────────────────────────────────────────────────────────────────────────────────────────

export interface AuditOptions {
  /** Let the words move the kind to a DIFFERENT family. False once answers exist: a change of question set would orphan them. */
  allowCrossFamily?: boolean
}

export function auditKind(pick: DecisionKind | null | undefined, texts: Array<string | null | undefined>, opts: AuditOptions = {}): KindAudit {
  const text = texts.map(t => (t ?? '').trim()).filter(Boolean).join(' \n ')
  const base = baseKindOf(pick ?? null)
  const keep: KindAudit = { kind: pick ?? null, changed: false, reason: 'kept' }
  if (text.length < 8) return keep

  // FILL: no kind, or the planner's "I don't know" — take the deterministic read if it has one.
  if (!pick || pick === 'other') {
    const guess = classifyDecision(text)
    return guess ? { kind: guess, changed: true, reason: 'filled', why: 'the planner gave no specific kind; the words did' } : keep
  }

  const evidence = classifyDecision(text)
  const evBase   = baseKindOf(evidence)

  // VETO: a structural contradiction. Replace with whatever the words DO support, else the honest generic kind.
  const why = vetoed(base, text)
  if (why) {
    const replacement = evidence && evBase !== base ? evidence : 'other'
    return { kind: replacement, changed: true, reason: 'vetoed', why }
  }

  // CROSS-FAMILY: the words clearly point elsewhere and give the planner's family nothing to stand on.
  const founderCue = evBase === 'job_offer' && SELF_EMPLOYMENT.test(text)   // "join a startup as a co-founder" is not a job offer
  if (opts.allowCrossFamily && !founderCue && evidence && evBase && evBase !== 'other' && evBase !== base && kindSupport(base, text) === 0) {
    const evStrength = Math.max(kindSupport(evBase, text), 0)
    if (evStrength >= 2) {
      return { kind: evidence, changed: true, reason: 'cross_family', why: `the words match ${evidence}; nothing in them supports ${pick}` }
    }
  }
  return keep
}
