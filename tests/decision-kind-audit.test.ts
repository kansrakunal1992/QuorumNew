// tests/decision-kind-audit.test.ts
// Dec 2026 — two live misfilings, fixed at the root rather than per sentence:
//   1. "move our support team to a contractor in the Philippines" -> "Moving to another city"
//   2. a salaried product role at an early-stage startup with equity -> a different kind on a repeat run
// Cause: the kind came from a sampled LLM pick from a closed menu, and nothing audited it against the person's words.
// These tests pin PROPERTIES, not the two sentences:
//   (a) PLANNER-INVARIANCE: for a sentence the lexicon can read, the final kind is the same whatever the planner picked;
//   (b) NO FALSE OVERRIDES: a correct planner pick is never moved (the number that matters most — wrong overrides are worse than none);
//   (c) SILENCE: when the words give nothing, the planner's pick stands;
//   (d) the vetoes do not fire on a person who really is moving.
import { describe, it, expect } from 'vitest'
import { DECISION_KINDS } from '@/lib/chat-intake-brief'
import { PLAYBOOKS, baseKindOf, classifyPlaybook, tokens } from '@/lib/decision-playbooks'
import { auditKind, kindSupport } from '@/lib/decision-kind-audit'
import { employmentOfferOverride } from '@/lib/decision-reroute'
import { mergeNotes } from '@/lib/chat-intake-turn'
import { DECISION_CORPUS } from './fixtures/decision-corpus'
import { LURES, SILENT } from './fixtures/kind-lure-corpus'
import type { ChatDecisionState, DecisionKind } from '@/lib/types'

// Every way a sampled planner could answer: each base type, plus one situation per type.
const PICKS: DecisionKind[] = [
  ...DECISION_KINDS.filter(k => k !== 'other'),
  ...Array.from(new Set(PLAYBOOKS.map(p => p.base))).map(b => PLAYBOOKS.find(p => p.base === b)!.id as DecisionKind),
]
const finalKind = (text: string, pick: DecisionKind) =>
  mergeNotes({} as ChatDecisionState, { decisionStatement: text, decisionKind: pick } as never, { userText: text }).decisionKind

describe('observation 1: a support team moved to a contractor is not a relocation', () => {
  const VARIANTS = [
    'Should I move our customer support team to a contractor in the Philippines?',
    'I am thinking of moving our support team to a contractor in the Philippines',
    "We're thinking of shifting our support function to an outsourced team in Manila to cut costs",
    'Should I offshore our accounting to India?',
    'Replace our in-house support team with a BPO in the Philippines?',
  ]
  it.each(VARIANTS)('%s -> a team decision, for EVERY planner pick', text => {
    for (const pick of PICKS) {
      const base = baseKindOf(finalKind(text, pick))
      expect(base, `planner picked ${pick}`).toBe('team')
    }
  })
  it('the deterministic read alone now names the situation', () => {
    expect(classifyPlaybook(VARIANTS[0])?.playbook.id).toBe('team.outsource')
  })
  it('relocation is vetoed even when nothing else supports an alternative: the honest answer is the generic kind', () => {
    const a = auditKind('relocation.domestic', ['Should we move our servers from AWS to Azure?'])
    expect(a.reason).toBe('vetoed')
    expect(a.kind).toBe('other')
  })
})

describe('observation 2: a salaried startup role is a job-offer decision whatever the planner sampled', () => {
  const VARIANTS = [
    'Should I take a salaried product role at an early-stage startup that includes equity?',
    'I got an offer for a product manager job at a seed-stage startup. Pay is 20% lower but there is equity.',
    'Should I join an early stage startup as employee number five on a salary plus options?',
    'Is a lower paid position at a Series A startup worth it for a senior engineer?',
  ]
  it.each(VARIANTS)('%s -> job_offer.startup_vs_corporate, for EVERY planner pick', text => {
    for (const pick of PICKS) expect(finalKind(text, pick), `planner picked ${pick}`).toBe('job_offer.startup_vs_corporate')
  })
  it('the R2-1 guard no longer misses "early-stage" (16 characters between "at" and "startup")', () => {
    expect(employmentOfferOverride(['a salaried product role at an early-stage startup with equity'], 'career_exit.freelance')).toBe('job_offer.startup_vs_corporate')
  })
  it('does not hijack founders: "join a startup as a co-founder" and "start my own startup" are never filed as a salaried job', () => {
    for (const text of ['Should I join a startup as a co-founder or keep my job?', 'I am a product manager and I want to start my own startup']) {
      for (const pick of PICKS) expect(baseKindOf(finalKind(text, pick)) === 'job_offer' && !['job_offer'].includes(baseKindOf(pick) as string), `${pick} | ${text}`).toBe(false)
    }
    // and the clear founder sentence is repaired TOWARD founding, not away from it
    for (const pick of ['career_exit', 'product', 'lifestyle'] as DecisionKind[]) expect(baseKindOf(finalKind('I am a product manager and I want to start my own startup', pick))).toBe('business')
  })
})

describe('the audit never moves a correct pick (false-override rate must stay 0)', () => {
  it('on the seed corpus: every row, planner picks the right type', () => {
    const moved = DECISION_CORPUS.filter(r => r[1]).flatMap(([text, exp]) => {
      const a = auditKind(exp as DecisionKind, [text], { allowCrossFamily: true })
      return baseKindOf(a.kind) === exp ? [] : [`${exp} -> ${a.kind} (${a.reason}) | ${text}`]
    })
    expect(moved).toEqual([])
  })
  it('on the held-out lure set (written independently of the rules): every accepted family, through the real mergeNotes', () => {
    const moved: string[] = []
    for (const [text, accept] of LURES) for (const pick of PICKS) {
      if (!(accept as string[]).includes(baseKindOf(pick) as string)) continue
      const f = finalKind(text, pick)
      if (!(accept as string[]).includes(baseKindOf(f) as string)) moved.push(`${pick} -> ${f} | ${text}`)
    }
    expect(moved).toEqual([])
  })
})

describe('planner-invariance is measured, not asserted by example (ratchet)', () => {
  it('at least 27 of 33 held-out lure sentences get the same final kind under all 30 planner picks; ≥ 85% of wrong picks are repaired', () => {
    let invariant = 0, wrong = 0, repaired = 0
    for (const [text, accept] of LURES) {
      const finals = new Set<string>()
      for (const pick of PICKS) {
        const fb = baseKindOf(finalKind(text, pick)) ?? 'other'
        finals.add(fb)
        if (!(accept as string[]).includes(baseKindOf(pick) as string)) { wrong++; if ((accept as string[]).includes(fb)) repaired++ }
      }
      if (finals.size === 1) invariant++
    }
    expect(invariant).toBeGreaterThanOrEqual(27)
    expect(repaired / wrong).toBeGreaterThanOrEqual(0.85)
  })
})

describe('silence: when the words give nothing, the planner stands', () => {
  it.each(SILENT)('%s', text => {
    for (const pick of PICKS) expect(auditKind(pick, [text], { allowCrossFamily: true }).changed, pick).toBe(false)
  })
  it('too-short input is never audited', () => {
    expect(auditKind('money', ['ok?'], { allowCrossFamily: true }).changed).toBe(false)
    expect(auditKind(null, [''], { allowCrossFamily: true }).kind).toBeNull()
  })
})

describe('the vetoes do not fire on a person who really is moving', () => {
  it.each([
    'Should I move to Bangalore for work?',
    'Should I move to Germany with my wife next year?',
    'Thinking about moving out of the city to the suburbs',
    'Should I relocate to Pune and take my team with me?',
    'Should I move to a team in another city?',
    'I want to move for a team job in Austin',
  ])('%s', text => {
    expect(auditKind('relocation', [text], { allowCrossFamily: true }).reason).not.toBe('vetoed')
  })
})

describe('stability rules inside mergeNotes', () => {
  it('cross-family changes happen only while nothing has been answered: answers already given are never orphaned', () => {
    const answered: ChatDecisionState = { decisionKind: 'money', facts: { amount: '5 lakh' } }
    const out = mergeNotes(answered, { decisionKind: 'money' } as never, { userText: 'Should I sell my flat?' })
    expect(out.decisionKind).toBe('money')
  })
  it('the veto applies on any turn, and the old kind\'s answers go with it (resetForKindChange)', () => {
    const wrong: ChatDecisionState = { decisionKind: 'relocation.domestic', facts: { why: 'Cost' } }
    const out = mergeNotes(wrong, { decisionStatement: 'Whether to move our support team to a contractor in the Philippines', decisionKind: 'relocation.domestic' } as never, { userText: 'Should I move our support team to a contractor in the Philippines?' })
    expect(baseKindOf(out.decisionKind)).toBe('team')
    expect(out.facts ?? {}).not.toHaveProperty('why')
  })
  it('"in-house" is one word, not a building', () => {
    expect(tokens('build in-house or use a vendor')).toContain('inhous')   // stemmed, like every token
    expect(classifyPlaybook('Build in house or use a vendor for our payments?')?.playbook.id).toBe('product.build_vs_buy')
  })
})

describe('kindSupport', () => {
  it('is 0 when nothing in the words points at the family, 3 for a strong rule, 2 for a phrase-library alias', () => {
    expect(kindSupport('relocation', 'Should I move our customer support team to a contractor in the Philippines?')).toBe(0)
    expect(kindSupport('team', 'Should I move our customer support team to a contractor in the Philippines?')).toBe(3)
    expect(kindSupport('job_offer', 'a role at a startup')).toBe(2)
  })
})
