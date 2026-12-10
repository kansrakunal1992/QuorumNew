// tests/sprint3-optional-lean.test.ts
// Sprint 3: R1-4 (lean + priority optional, skipped = unanswered), R1-3 (business priorities), R1-7 (funnel events).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BUSINESS_PRIORITIES, PRIORITIES, VALID_PRIORITY_VALUES, prioritiesFor, priorityLabel } from '@/lib/chat-intake-lean'
import { suggestPriority } from '@/lib/chat-intake-priority'
import { isIntakeEvent, sanitizeIntakeProps } from '@/lib/event-props'

const src = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

describe('R1-4 the confirm screen no longer blocks on lean + priority', () => {
  const cp = src('components/DecisionCheckpoint.tsx')
  it('Convene is always live; nothing is greyed or gated, and the hint that blocked it is gone', () => {
    expect(cp).not.toContain('canConfirm')
    expect(cp).not.toContain('LEAN_HINT')
    expect(cp).toContain('LEAN_EXPLAINER')
    expect(cp).toContain('(optional)')
  })
  it('sends only what the person gave: a skipped tap is never sent, so it is never stored as "not sure yet"', () => {
    expect(cp).toContain('if (unified && (leanPick || priorityPick))')
    expect(cp).toContain('...(leanPick ? { initialInstinct: leanPick.value')
    expect(cp).toContain('...(priorityPick ? { optimizationPriority: priorityPick } : {})')
  })
  it('a chosen chip can be tapped again to clear it (so even a pre-filled suggestion can be removed)', () => {
    expect(cp).toContain('setLeanPick(sel ? null : c)')
    expect(cp).toContain('setPriorityPick(priorityPick === pr.value ? null : pr.value)')
  })
  it('each is reported separately', () => {
    expect(cp).toContain('priority_saved:   !!priorityPick')
  })
})

describe('R1-4 server: partial answers are accepted, a skipped lean is marked, nothing else changes', () => {
  const lean = src('app/api/chat-intake/lean/route.ts')
  const cpr  = src('app/api/chat-intake/checkpoint/route.ts')
  it('the lean route needs at least one valid field and writes only the fields it was given', () => {
    expect(lean).toContain('initialInstinct === undefined && optimizationPriority === undefined')
    expect(lean).toContain('...(initialInstinct !== undefined ? { chosenLean')
    expect(lean).toContain('...(optimizationPriority !== undefined ? { optimizationPriority } : {})')
  })
  it('the checkpoint copies whichever exist and flags a missing lean in a separate, best-effort write', () => {
    expect(cpr).toContain("if (state.chosenLean)            sessionPatch.initial_instinct")
    expect(cpr).toContain("if (!state.chosenLean) {")
    expect(cpr).toContain("update({ instinct_skipped: true })")
    expect(cpr).toContain('leanSaved: !!(state.chosenLean && state.optimizationPriority)')   // the prediction still needs both
  })
  it('the session page opens on the verdict after a deliberate skip, and does not ask for a prediction it cannot make', () => {
    const sv = src('components/SessionView.tsx')
    expect(sv).toContain('!!initialSession.initial_instinct || !!initialSession.instinct_skipped')
    expect(sv).toMatch(/examinerSubmitted && !!lockedInstinct && !!lockedPriority && \(/)
  })
  it('the SQL is additive and says deploying the app first is safe', () => {
    const sql = src('supabase/sprint_instinct_skipped_v1.sql')
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS instinct_skipped BOOLEAN NOT NULL DEFAULT FALSE')
    expect(sql).not.toMatch(/DROP COLUMN|DELETE FROM/i)
  })
})

describe('R1-3 business decisions get business priorities', () => {
  it('business, team and product decisions get Revenue / Customer retention / Execution risk / Something else', () => {
    for (const kind of ['business', 'team', 'product', 'business.pricing']) {
      expect(prioritiesFor(kind).map(p => p.label)).toEqual(['Revenue', 'Customer retention', 'Execution risk', 'Something else'])
    }
  })
  it('every other decision keeps the original six, in the original order', () => {
    for (const kind of ['career', 'job_offer.startup_vs_corporate', 'money', 'housing', null, undefined]) {
      expect(prioritiesFor(kind as string | null)).toBe(PRIORITIES)
    }
    expect(PRIORITIES.map(p => p.value)).toEqual(['career_growth', 'security', 'money', 'time_freedom', 'family', 'other'])
  })
  it('the new values are accepted by the save routes and have readable labels everywhere they can appear', () => {
    for (const p of BUSINESS_PRIORITIES) expect(VALID_PRIORITY_VALUES).toContain(p.value)
    expect(priorityLabel('customer_retention')).toBe('Customer retention')
    expect(priorityLabel('money')).toBe('Money')
    expect(src('app/api/record/[id]/brief/route.ts')).toContain("customer_retention: 'Customer retention'")
  })
  it('a pricing decision gets a business suggestion; a personal one never gets a business value', () => {
    const words = ['We want to raise our price but worry about churn and renewals', 'Our customers might leave, retention matters']
    expect(suggestPriority(words, 'business')).toBe('customer_retention')
    expect(suggestPriority(['more salary and a bigger raise, better pay and income'], 'job_offer.startup_vs_corporate')).toBe('money')
    expect(['revenue', 'customer_retention', 'execution_risk']).not.toContain(suggestPriority(['more salary and a bigger raise, better pay'], 'career'))
  })
  it('the database is allowed to hold the new values, and a database that is not migrated yet cannot lose the session', () => {
    const sql = src('supabase/sprint_business_priorities_v1.sql')
    for (const v of ['revenue', 'customer_retention', 'execution_risk', 'career_growth', 'other']) expect(sql).toContain(`'${v}'`)
    const cpr = src('app/api/chat-intake/checkpoint/route.ts')
    expect(cpr).toContain('if (priority && priorityIsCore) sessionPatch.optimization_priority = priority')
    expect(cpr).toContain("update({ optimization_priority: 'other' })")
  })
})

describe('R1-7 the missing funnel steps are recorded, with safe props only', () => {
  const NEW = ['verdict_shown', 'record_save_clicked', 'record_saved', 'record_save_failed', 'tour_offer_shown', 'tour_offer_accepted', 'tour_offer_dismissed']
  it('each new event is registered in the type, the server allow-list and the privacy guard', () => {
    for (const e of NEW) {
      expect(src('lib/track.ts')).toContain(`'${e}'`)
      expect(src('app/api/events/route.ts')).toContain(`'${e}'`)
      expect(isIntakeEvent(e)).toBe(true)
    }
  })
  it('verdict timing and the live flag pass the guard; free text does not', () => {
    expect(sanitizeIntakeProps('verdict_shown', { live: true, ms_to_verdict: 28123, note: 'some sentence with spaces' }))
      .toEqual({ live: true, ms_to_verdict: 28123 })
  })
  it('the session page reports the verdict once, with timing only for a run that streamed live', () => {
    const sv = src('components/SessionView.tsx')
    expect(sv).toContain('verdictTrackedRef')
    expect(sv).toContain("track('verdict_shown', live ? { live: true, ms_to_verdict: Date.now() - pageLoadedAtRef.current } : { live: false }")
    expect(sv).toContain('synthStreamedLiveRef.current = true')
  })
  it('the Save button reports click, success and failure; the tour offer reports shown / accepted / dismissed', () => {
    const sv = src('components/SessionView.tsx')
    for (const e of ['record_save_clicked', 'record_saved', 'record_save_failed', 'tour_offer_shown', 'tour_offer_accepted', 'tour_offer_dismissed']) {
      expect(sv).toContain(`track('${e}'`)
    }
  })
})
