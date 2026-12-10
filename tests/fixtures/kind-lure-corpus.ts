// tests/fixtures/kind-lure-corpus.ts
// Held-out and ADVERSARIAL phrasings for the decision-kind audit. Written independently of the rules and aliases, and
// on purpose full of LURES: a word that points at one kind (move, startup, product, contractor, offer) attached to a
// decision that is about something else. `accept` = the base kinds that are a defensible answer (null in it = silence is fine).
// The audit's contract is NOT "always right": it is "never overrules a correct pick, and for a sentence it can read, the final
// kind does not depend on which kind the planner happened to sample". Rows the lexicon cannot read are listed in SILENT below.
import type { BaseDecisionKind } from '../../lib/types'

export type LureRow = [text: string, accept: BaseDecisionKind[]]

export const LURES: LureRow[] = [
  // ── "move" that is not the person moving ──────────────────────────────────────────────────────────────────────
  ['Should I move our customer support team to a contractor in the Philippines?', ['team']],
  ["We're thinking of shifting our support function to an outsourced team in Manila to cut costs", ['team']],
  ['Should I offshore our accounting to India?', ['team']],
  ['Should we move our engineering team to a four-day week?', ['team', 'business']],
  ['Should I move my savings from a fixed deposit into mutual funds?', ['money']],
  ['Should I move my son to a different school mid-year?', ['family']],
  ['Should we move our servers from AWS to Azure?', ['product']],
  ['Moving production from China to Vietnam, worth it?', ['business', 'team']],
  // ── the person really is moving (the veto must not fire) ──────────────────────────────────────────────────────
  ['Should I move to Bangalore for work?', ['relocation']],
  ['Should I move to Germany with my wife next year?', ['relocation']],
  ['Thinking about moving out of the city to the suburbs', ['relocation', 'housing']],
  ['Should I relocate to Pune and take my team with me?', ['relocation']],
  ['Should we move my mother-in-law in with us?', ['family']],
  // ── "startup" / "product" / "role" that is a salaried job ─────────────────────────────────────────────────────
  ['Should I take a salaried product role at an early-stage startup that includes equity?', ['job_offer']],
  ['I got an offer for a product manager job at a seed-stage startup. Pay is 20% lower but there is equity.', ['job_offer']],
  ['Should I join an early stage startup as employee number five on a salary plus options?', ['job_offer']],
  ['Is a lower paid position at a Series A startup worth it for a senior engineer?', ['job_offer']],
  ['Should I leave my stable corporate job for a role at a startup?', ['job_offer', 'career_exit']],
  // ── startup / product words that are NOT a salaried job ───────────────────────────────────────────────────────
  ['I am a product manager and I want to start my own startup', ['business', 'career_exit']],
  ['Should I join a startup as a co-founder or keep my job?', ['business', 'career_exit', 'job_offer']],
  ['Should we ship the new product feature before the holidays or wait for QA?', ['product']],
  ['Should we raise prices on our startup\'s product?', ['product', 'business']],
  // ── contractor / agency / vendor words ────────────────────────────────────────────────────────────────────────
  ['Should I hire a contractor in the Philippines to cover support instead of a full-time employee?', ['team']],
  ['Should I fire our contractor in Manila?', ['team']],
  ['Build in house or use a vendor for our payments?', ['product']],
  // ── plain controls across families ────────────────────────────────────────────────────────────────────────────
  ['Should I buy the flat in Pune now or wait a year?', ['housing']],
  ['Should I accept the job offer from Google or stay where I am?', ['job_offer']],
  ['Should I quit my job to freelance full time?', ['career_exit']],
  ['Should we have a second child?', ['family']],
  ['Should I do an MBA?', ['education']],
  ['Should I propose to my girlfriend this year?', ['relationship']],
  ['Should I get knee replacement surgery now or wait?', ['health']],
  ['Should I invest my bonus in index funds or pay off the car loan?', ['money']],
]

/** Sentences the lexicon cannot read. The audit must leave whatever the planner picked alone (silence, not a guess). */
export const SILENT: string[] = [
  'Should I tell my brother what I saw?',
  'Should I take the stairs or the lift?',
  'I cannot decide whether to say yes to the invitation',
]
