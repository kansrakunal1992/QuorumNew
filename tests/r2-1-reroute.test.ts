// tests/r2-1-reroute.test.ts
// R2-1: a salaried startup offer routes as an employment decision, and a change of kind cannot leave stale founder
// assumptions in the checkpoint, the Council brief or the record. Wording separates not asked / unanswered / unsure.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ChatDecisionState } from '@/lib/types'
import { classifyPlaybook } from '@/lib/decision-playbooks'
import { employmentOfferOverride, rerouteForText, resetForKindChange } from '@/lib/decision-reroute'
import { mergeNotes } from '@/lib/chat-intake-turn'
import { briefContextLines, slotsFor } from '@/lib/chat-intake-brief'
import { summaryProvenance } from '@/lib/chat-intake-depth'

const src = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')
const TESTER = "I'm considering taking a lower-paid role at a startup"

describe('the tester\'s sentence', () => {
  it('is matched by the startup-job playbook on its own words', () => {
    expect(classifyPlaybook(TESTER)?.playbook.id).toBe('job_offer.startup_vs_corporate')
  })
  it('is moved off "Leaving to work for yourself" by the guard', () => {
    expect(employmentOfferOverride([TESTER], 'career_exit.freelance')).toBe('job_offer.startup_vs_corporate')
    expect(employmentOfferOverride([TESTER], 'career_exit')).toBe('job_offer.startup_vs_corporate')
  })
  it('is left alone when the planner already chose a job-offer or other kind', () => {
    expect(employmentOfferOverride([TESTER], 'job_offer.startup_vs_corporate')).toBeNull()
    expect(employmentOfferOverride([TESTER], 'career_exit.toxic_job')).toBeNull()
    expect(employmentOfferOverride([TESTER], null)).toBeNull()
  })
})

describe('the guard does not hijack real self-employment or founding', () => {
  it.each([
    'I want to quit my job and freelance',
    'Should I leave to start my own company at a startup incubator?',
    'I am thinking of going solo as a consultant',
    'I might join a startup as a co-founder',
    'Should I launch a startup instead of taking the offer?',
  ])('%s', text => {
    expect(employmentOfferOverride([text], 'career_exit.freelance')).toBeNull()
  })
})

describe('mergeNotes: a wrong planner pick is corrected and stale answers go with it', () => {
  const wrong: ChatDecisionState = {
    decisionKind: 'career_exit.freelance',
    facts: { clients: 'None yet', income_gap: '1.5 lakh a month' },
    unknownFacts: ['pricing'], gapSlots: ['clients'], skippedSlots: ['income_gap'], deferredSlots: ['pricing'],
    askCounts: { clients: 2, pricing: 1 },
    todos: [],
  }
  const merged = mergeNotes(wrong, { decisionStatement: 'Whether to take a lower-paid role at a startup', decisionKind: 'career_exit.freelance' } as never, { userText: TESTER })

  it('files it as the startup job-offer playbook', () => {
    expect(merged.decisionKind).toBe('job_offer.startup_vs_corporate')
  })
  it('drops every record that belonged only to the founder questions', () => {
    for (const k of ['clients', 'income_gap', 'pricing']) {
      expect(merged.facts ?? {}).not.toHaveProperty(k)
      expect(merged.askCounts ?? {}).not.toHaveProperty(k)
    }
    expect(merged.unknownFacts ?? []).toHaveLength(0)
    expect(merged.gapSlots ?? []).toHaveLength(0)
    expect(merged.skippedSlots ?? []).toHaveLength(0)
    expect(merged.deferredSlots ?? []).toHaveLength(0)
  })
  it('the checkpoint list and the Council brief no longer mention founder assumptions', () => {
    const labels = summaryProvenance(merged).notKnown.map(x => x.label)
    for (const l of ['Clients so far', 'Income to replace', 'Your rate']) expect(labels).not.toContain(l)
    const brief = briefContextLines(merged).join('\n')
    expect(brief).toContain('Startup or established company')
    for (const l of ['Clients so far', 'Income to replace', 'Leaving to work for yourself']) expect(brief).not.toContain(l)
  })
})

describe('resetForKindChange keeps what both kinds share', () => {
  it('leaves answers to slots that exist in the new kind, and clears a pending question about a dropped slot', () => {
    const shared = slotsFor('job_offer.startup_vs_corporate')[0].key
    const s: ChatDecisionState = {
      decisionKind: 'job_offer.startup_vs_corporate',
      facts: { [shared]: 'Series A', clients: 'None yet' },
      pending: { kind: 'ask', slotKey: 'clients' } as never,
    }
    const out = resetForKindChange(s, 'career_exit.freelance')
    expect(out.facts).toHaveProperty(shared)
    expect(out.facts).not.toHaveProperty('clients')
    expect(out.pending).toBeNull()
  })
  it('does nothing when the kind did not change', () => {
    const s: ChatDecisionState = { decisionKind: 'career_exit.freelance', facts: { clients: 'x' } }
    expect(resetForKindChange(s, 'career_exit.freelance')).toBe(s)
  })
})

describe('the person correcting the statement on the confirm screen', () => {
  const filedWrong: ChatDecisionState = { decisionKind: 'career_exit.freelance', facts: { clients: 'None yet' }, gapSlots: ['clients'] }
  it('re-routes the decision and clears the old open items', () => {
    const out = rerouteForText(filedWrong, 'Take a salaried offer at a startup, lower pay than now')
    expect(out.decisionKind).toBe('job_offer.startup_vs_corporate')
    expect(out.facts ?? {}).not.toHaveProperty('clients')
    expect(out.gapSlots ?? []).toHaveLength(0)
  })
  it('leaves an unchanged, still-fitting decision exactly as it was', () => {
    const fits: ChatDecisionState = { decisionKind: 'career_exit.freelance', facts: { clients: 'None yet' } }
    expect(rerouteForText(fits, 'Should I quit my job and go freelance?')).toBe(fits)
  })
  it('the checkpoint route and the confirm screen both use it', () => {
    expect(src('app/api/chat-intake/checkpoint/route.ts')).toContain('rerouteForText(storedState')
    expect(src('components/DecisionCheckpoint.tsx')).toContain('rerouteForText(state, editedText)')
  })
})

describe('not asked / unanswered / the person said they were unsure are told apart', () => {
  const base: ChatDecisionState = {
    decisionKind: 'job_offer.startup_vs_corporate',
    unknownFacts: ['startup_stage', 'equity', 'cushion'],
    gapSlots: ['startup_stage', 'equity'],
    askCounts: { equity: 1 },
  }
  it('the confirm list: never asked vs asked-no-answer vs said unsure', () => {
    const why = Object.fromEntries(summaryProvenance(base).notKnown.map(x => [x.label, x.why]))
    expect(why['Startup stage']).toBe('not_covered')
    expect(why['Pay and equity']).toBe('unanswered')
    expect(why['Financial cushion']).toBe('unknown')
  })
  it('the Council brief says the same three things', () => {
    const text = briefContextLines(base).join('\n')
    expect(text).toMatch(/Never asked[^\n]*Startup stage/)
    expect(text).toMatch(/Asked, but not answered[^\n]*Pay and equity/)
    expect(text).toMatch(/Not known yet[^\n]*Financial cushion/)
  })
  it('the screen no longer tells anyone "you weren\'t sure" about something never asked', () => {
    const dc = src('components/DecisionCheckpoint.tsx')
    expect(dc).toContain("r.why === 'unknown' ? ' \\u2014 you said you weren\\u2019t sure'")
    expect(dc).not.toContain("r.why === 'gap'")
  })
})
