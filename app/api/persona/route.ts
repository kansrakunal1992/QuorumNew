/**
 * QUORUM — Persona Route (Sprint 19 / R2 / R1 / R3 / R5 / R6 update)
 *
 * Sprint 19 additions:
 *
 *   Council Context Enrichment — extended to all 6 initial personas
 *     Previously (Sprint 12), buildCouncilContext() was only injected for
 *     'synthesis' and 'decision_brief'. Initial Council personas ran blind
 *     to rule engine signals.
 *
 *     Now: fetchCouncilContext() fires for ALL persona calls where
 *     messages.length === 0 (first-pass Council) AND the session has a
 *     stored v2.0 ontology_vector + rule_engine_result.
 *
 *     Pushback calls (messages.length > 0, !rawMessages) are excluded —
 *     they are user-reactive and don't need structural re-injection.
 *
 *     Gracefully no-ops for v1.0 sessions or missing data. Non-blocking.
 *
 * Sprint R2 additions:
 *
 *   Longitudinal Bias Injection — all initial personas + synthesis
 *
 *     fetchUserBiasContext() queries bias_library for the user's bias profile
 *     (detection_count >= 1, so early users with 1–3 sessions are included)
 *     and injects two differentiated blocks:
 *
 *       personaAlert    → appended to each initial persona's system prompt.
 *                         Single sentence. Only fires for CONFIRMED + DISTORTING
 *                         biases (detection_count >= CONFIRMED_BIAS_THRESHOLD,
 *                         currently 3, + signal = distorting — see the
 *                         CONFIRMED_BIAS_THRESHOLD comment in lib/bias-scorer.ts).
 *
 *       synthesisBlock  → appended to synthesis system prompt. Full block with
 *                         all bias rows (confirmed + forming), all scores, and
 *                         a MANDATORY assessment directive.
 *
 *     userId is resolved server-side from the sessions table using sessionId —
 *     no client-side change required (PersonaPanel/SynthesisCard unchanged).
 *
 * Sprint R1 additions:
 *
 *   Persona-specific structural directives
 *     getPersonaStructuralDirective(personaKey) appended to structuralBlock.
 *     contrarian and stakeholder_mirror added to PERSONAS_WITH_STRUCTURAL_CONTEXT.
 *
 *   System prompt layer order (after R1):
 *     1. persona.prompt            — core identity and mandate
 *     2. councilContext            — ontology + rule engine signals
 *     3. synthesisBlock            — longitudinal bias record (synthesis only)
 *     4. pushbackProtocol          — pushback acknowledgment (pushback calls only)
 *     5. personaAlertBlock         — top distorting bias alert (initial personas only)
 *
 * Sprint R3 additions:
 *
 *   Council Weighting Directive — synthesis only, non-negotiable
 *
 *     computePersonaRelevance() scores all 6 advisor personas against the
 *     session's rule engine signals, ontology dimensions, and structural match
 *     quality. buildRelevanceBlock() serialises the result as a MANDATORY
 *     NON-NEGOTIABLE directive appended as the final layer in the synthesis
 *     system prompt.
 *
 *     This prevents synthesis from applying flat equal weight to all 6
 *     advisors regardless of which structural dimensions dominate the decision.
 *     A high-irreversibility session where Risk Architect and Contrarian fired
 *     should resolve Council divergence in their favour — not flatten the blend.
 *
 *     Position: appended LAST in the synthesis system prompt (after synthesisBlock)
 *     so it is the final instruction seen before synthesis output begins.
 *     LLM adherence is highest for terminal system prompt instructions.
 *
 *     fetchCouncilContext() extended to also return:
 *       ruleEngineResult  — the full RuleEngineResult (already fetched, now returned)
 *       maxStructuralScore — extracted from matches_json, sourced from
 *                            structural_matches (NOT sessions_ontology — see
 *                            BUGFIX note at the fetchCouncilContext call site).
 *     One additional DB query (structural_matches, keyed by session_id). No client-side changes.
 *
 *   Updated system prompt layer order (after R3, synthesis calls):
 *     1. persona.prompt            — core identity and mandate
 *     2. councilContext            — ontology + rule engine signals
 *     3. synthesisBlock            — longitudinal bias record (synthesis only)
 *     4. relevanceBlock            — MANDATORY council weighting directive (synthesis only) ← NEW
 *
 * Sprint R5 additions:
 *
 *   Structural output traceability (conditional)
 *     A lightweight output requirement appended to the structuralBlock — inside
 *     the user turn, after the existing persona-specific structural mandate.
 *
 *     Design: conditional, not mandatory. If the structural record genuinely
 *     shaped the persona's angle, they close with one sentence beginning
 *     \"Structurally, this decision [observation].\" If the record did not apply
 *     to their specific analytical angle, the sentence is omitted entirely.
 *
 * Sprint R6 additions:
 *
 *   Structural citation → tag, not free-form sentence
 *     R5's free-form closing sentence was never parsed on the frontend — it
 *     streamed in as anonymous prose, indistinguishable from the rest of the
 *     persona's analysis. Worse, the only visible signal that structural
 *     retrieval had fired at all was a single hardcoded banner on the
 *     pattern_analyst card, driven by a session-wide flag — disconnected from
 *     whether pattern_analyst (or any of the other 4 eligible personas) had
 *     actually produced a citation.
 *
 *     Fix: the conditional sentence is now wrapped in <structural>...</structural>,
 *     matching the existing <lens>/<position>/<realcost>/<lean> tag convention.
 *     PersonaPanel extracts and strips it per-persona and renders a citation
 *     badge ONLY on cards whose own output actually contains the tag — no
 *     more session-wide flag standing in for five personas' individual
 *     editorial judgment.
 *
 * RET-5 Sprint 2 additions:
 *
 *   Council continuity for linked revisits (decision-continuity.ts)
 *
 *     fetchContinuityContext() fires in parallel with fetchCouncilContext() for
 *     all initial persona and synthesis calls. Returns EMPTY_CONTINUITY_CONTEXT
 *     (no-op) when the session has no parent_session_id.
 *
 *     When a parent exists, gathers from it:
 *       - decision text + context text
 *       - prior Council synthesis (capped at 600 chars)
 *       - examiner Q&A + user pushback (up to 6 lines, decrypted)
 *       - logged outcome (what_decided + council_helped)
 *       - commitment_leaning + commitment_switch (where they were leaning
 *         and what they said would change their course)
 *
 *     Two injection points:
 *       personaBlock        → prepended to initial persona user turn.
 *                             Informational framing; not a mandate.
 *       synthesisDirective  → appended AFTER relevanceBlock (Layer 4) as the
 *                             true terminal layer in synthesis system prompt.
 *                             NON-NEGOTIABLE. Forces explicit reference to
 *                             prior synthesis, examiner evidence, and outcome.
 *
 *     Updated system prompt layer order (synthesis, when revisit):
 *       1. persona.prompt
 *       2. councilContext
 *       3. synthesisBlock         — longitudinal bias record
 *       4. relevanceBlock         — MANDATORY council weighting directive
 *       5. synthesisDirective     — MANDATORY continuity / prior-sitting reference ← NEW
 */

import { PERSONAS, MISTRAL_EVIDENCE_DISCIPLINE, MISTRAL_SYNTHESIS_PUSH, MISTRAL_PERSONA_PUSH, PUSHBACK_DETECTION_PREFIX, PUSHBACK_PROTOCOL_ADDENDUM } from '@/lib/personas'
import { createServiceClient }                 from '@/lib/supabase'
import { createStream, getModelFamily, createCompletion } from '@/lib/ai-client'
import {
  PERSONAS_WITH_STRUCTURAL_CONTEXT,
  getPersonaStructuralDirective,             // Sprint R1
}                                            from '@/lib/structural-retrieval'
import { buildCouncilContext }               from '@/lib/rule-engine'
import { computeReadiness, formatUnresolvedForCouncil } from '@/lib/readiness'  // PR5
import { fetchUserBiasContext, EMPTY_USER_BIAS_CONTEXT } from '@/lib/bias-scorer'
import { computePersonaRelevance, buildRelevanceBlock, pickMostRelevantDimension, buildInstitutionalContextBlock, explainPersonaWeights, type BoostEvent } from '@/lib/persona-relevance'  // Sprint R3 + Institutional Sprint 5 + Sprint 1 follow-on + boost logging
import { getWorthConfirmingText } from '@/lib/worth-confirming'  // Sprint 1 follow-on (merged Features #1 + #6)
import { getMindChangePattern } from '@/lib/mind-change-patterns'  // Phase 3
import { getAdvisorDivergencePattern } from '@/lib/advisor-divergence'  // Phase 3
import type { AdvisorKey } from '@/lib/persona-relevance'  // P1: Gap #2 leanShifts typing
import { isInstitutionalModeEnabled, isContextIngestionEnabled } from '@/lib/feature-flags'
import { resolveActiveInstitution }   from '@/lib/active-institution'
import { getBenchmarkForDimension }   from '@/lib/aggregate-benchmark'
import { type CouncilContext, EMPTY_COUNCIL_CONTEXT } from '@/lib/council-context'
import { fetchContinuityContext, EMPTY_CONTINUITY_CONTEXT } from '@/lib/decision-continuity'  // RET-5 Sprint 2
import { fetchFoundationalContext, EMPTY_FOUNDATIONAL_CONTEXT } from '@/lib/foundational-context'  // Context Ingestion (Elite)
import {
  upsertStructuralEdge,            // Sprint G1: live graph edge writes
  fetchGraphSynthesisContext,      // Sprint G4: synthesis integration
  EMPTY_GRAPH_SYNTHESIS_CONTEXT,   // Sprint G4
} from '@/lib/graph-engine'
import type { OntologyScoreMap }             from '@/lib/bias-scorer'
import type { ScoredVector }                 from '@/lib/ontology-tagger'
import type { RuleEngineResult }             from '@/lib/rule-engine'
import type { PersonaKey, Message }          from '@/lib/types'
import { checkLimit, getClientIP, tooManyRequests, LIMITS } from '@/lib/rate-limit'
import { encrypt, decrypt, decryptJson }     from '@/lib/encryption'

// ── Bug fix: messages insert retry ──────────────────────────────────────────
// See usage below (assistant/user message save) for the full root-cause
// writeup. A bare `await supabase.from('messages').insert(...)` with the
// error only logged meant a transient failure silently dropped content that
// the live session UI had already shown the user (it's parsed straight from
// the in-memory stream, independent of whether the DB write succeeded) —
// invisible until they later opened the Record page or PDF, which read from
// this same table and simply found the row missing. Three attempts with a
// short backoff absorbs the transient case (network blip, pooled-connection
// hiccup) without changing the streaming response format at all. A
// persistent failure (e.g. a real RLS/schema problem) still surfaces via the
// final console.error at the call site — this only closes the "should have
// succeeded on retry" gap, not a permanently broken write path.
async function insertMessageWithRetry(
  supabase: ReturnType<typeof createServiceClient>,
  row: { session_id: string; persona: string; role: 'assistant' | 'user'; content: string },
  attempts = 3,
): Promise<{ error: unknown }> {
  let lastError: unknown = null
  for (let i = 0; i < attempts; i++) {
    const { error } = await supabase.from('messages').insert(row)
    if (!error) return { error: null }
    lastError = error
    if (i < attempts - 1) {
      await new Promise(resolve => setTimeout(resolve, 300 * (i + 1)))
    }
  }
  return { error: lastError }
}

// ── Council context fetch (Sprint 12 / R2 / R3 update) ───────────────────────
//
// Sprint R2: return shape extended with userId for fetchUserBiasContext().
// Sprint R3: return shape further extended with ruleEngineResult and
//   maxStructuralScore for computePersonaRelevance() at synthesis time.
//   matches_json is read from structural_matches (its actual home table,
//   populated by the structural-match route) via one additional query —
//   see BUGFIX note at the fetchCouncilContext call site for why this
//   is NOT read from sessions_ontology.
//
// Sprint TB1 (June 2026): this shape was previously hand-typed as an inline
// object literal in 7 separate places across this file (the function
// signature, the retry wrapper's signature, 3 early returns inside the try
// block, the catch block, and the no-fetch fallback in POST) — a diligence
// finding from the same engagement: a function signature extended with new
// optional fields in three places caused exactly one fallback literal
// elsewhere to be missed on first deploy, a TypeScript build failure that
// shipped a partial shape until caught. Named here once; every site below
// now references CouncilContext / EMPTY_COUNCIL_CONTEXT instead of
// retyping the shape. A future field addition that misses one of these
// sites will now fail to compile rather than silently passing partial
// data into synthesis.

async function fetchCouncilContext(sessionId: string): Promise<CouncilContext> {
  try {
    const supabase = createServiceClient()

    const [ontologyResult, sessionResult, structuralMatchResult, examinerResponsesResult] = await Promise.all([
      supabase
        .from('sessions_ontology')
        // Sprint BT Phase 2b: +decision_type_primary, +dominant_emotion — the
        // CURRENT session's own canonical categorical fields, needed to check
        // whether a discovered category trigger (lib/bias-trigger-engine.ts)
        // is active for THIS decision. No race condition here — both are
        // written by the same ontology-tagger call as ontology_vector itself,
        // well before synthesis runs (unlike Phase 2a's flag triggers, which
        // depend on a separate fire-and-forget bias-score call).
        //
        // BUGFIX (root-caused via S2-02 diagnostic, July 2026): matches_json
        // was previously selected here too, but it does NOT exist on
        // sessions_ontology — it lives on the separate structural_matches
        // cache table (populated by /api/structural-match, keyed by
        // session_id). Selecting a nonexistent column makes Postgres reject
        // the ENTIRE query (error 42703), so `data` came back null on every
        // single call — silently collapsing ontology_vector and
        // rule_engine_result to null downstream even though the ontology
        // tagger had written real data. This was the actual cause of
        // computePersonaRelevance always returning flat 0.50 baseline.
        .select('tagger_version, ontology_vector, rule_engine_result, decision_type_primary, dominant_emotion')
        .eq('session_id', sessionId)
        .single(),
      supabase
        .from('sessions')
        // S2-05: read validation_correction_carry (prior session's correction, copied at
        // session creation) rather than validation_correction (current session's own correction,
        // which doesn't exist yet at persona-call time — it's only set after synthesis + validation).
        .select('user_id, user_email, framing_intent, validation_correction_carry')
        .eq('id', sessionId)
        .single(),
      // BUGFIX: matches_json's real source — structural_matches, not sessions_ontology.
      // Encrypted at rest (matches the pattern in app/api/structural-match/route.ts),
      // decrypted below via decryptJson. maybeSingle() because a match cache row may
      // not exist yet (e.g. this session's structural retrieval hasn't run/cached).
      supabase
        .from('structural_matches')
        .select('matches_json')
        .eq('session_id', sessionId)
        .maybeSingle(),
      // PR5 — readiness gate carry-forward: fetch this session's examiner
      // responses so computeReadiness() (lib/readiness.ts) can identify any
      // 'important'-tier question the user left unanswered. Deliberately
      // re-derived server-side from sessionId, same convention as every
      // other field in this function, rather than trusted from the client —
      // see lib/readiness.ts header comment on why this needs to run
      // identically wherever it's called.
      supabase
        .from('examiner_responses')
        .select('question_text, response_text, criticality')
        .eq('session_id', sessionId),
    ])

    const userId             = sessionResult.data?.user_id ?? null
    const userEmail          = sessionResult.data?.user_email ?? null
    const framingIntent      = (sessionResult.data as { framing_intent?: string | null } | null)?.framing_intent ?? null
    const validationCorrection = (sessionResult.data as { validation_correction_carry?: string | null } | null)?.validation_correction_carry ?? null

    const { data, error } = ontologyResult

    // Production warning (not diagnostic-only) — this branch silently discarding
    // real ontology data was the root cause of the flat-0.50 weighting bug
    // (July 2026). Kept permanently so a future schema drift on sessions_ontology
    // surfaces immediately in logs instead of silently degrading synthesis quality.
    if (error || !data) {
      if (error) console.warn('[fetchCouncilContext] sessions_ontology query failed:', JSON.stringify(error), '| sessionId:', sessionId)
      return { ...EMPTY_COUNCIL_CONTEXT, userId, userEmail }
    }
    // .trim() guards against trailing whitespace/control chars in the stored
    // value causing a silent strict-equality mismatch on tagger_version.
    if (data.tagger_version?.trim() !== 'v2.0') {
      return { ...EMPTY_COUNCIL_CONTEXT, userId, userEmail }
    }
    if (!data.ontology_vector || !data.rule_engine_result) {
      return { ...EMPTY_COUNCIL_CONTEXT, userId, userEmail }
    }

    // Sprint R3 / BUGFIX: extract max structural score from matches_json —
    // now correctly sourced from structural_matches (decrypted), not from
    // sessions_ontology (which never had this column — see note above).
    let maxStructuralScore: number | null = null
    try {
      const rawMatchesJson = structuralMatchResult.data?.matches_json
      const decrypted = rawMatchesJson ? decryptJson(rawMatchesJson) : null
      const matches = Array.isArray(decrypted)
        ? decrypted as Array<{ structural_score?: number }>
        : null
      if (matches && matches.length > 0) {
        const scores = matches.map(m => m.structural_score ?? 0).filter(s => s > 0)
        if (scores.length > 0) maxStructuralScore = Math.max(...scores)
      }
    } catch {
      // matches_json absent, malformed, or not yet cached — maxStructuralScore stays null
    }

    // SB-3: fetch user profile for council context injection
    let userProfile: import('@/lib/rule-engine').CouncilUserProfile | null = null
    if (userId) {
      const { data: profileData } = await supabase
        .from('user_profiles')
        .select('archetype, primary_fears, mbti_type, life_stage, risk_stance')
        .eq('user_id', userId)
        .single()
      userProfile = profileData ?? null
    }

    const ruleEngineResult = data.rule_engine_result as RuleEngineResult

    // PR5: decrypt + compute readiness from this session's examiner_responses.
    // Errors here must never break the persona/synthesis call itself — this
    // is enrichment, same fail-open convention as maxStructuralScore above.
    let unresolvedImportant: string[] = []
    try {
      const rows = (examinerResponsesResult.data ?? []) as Array<{
        question_text: string | null
        response_text: string | null
        criticality:   'critical' | 'important' | 'optional' | null
      }>
      const decrypted = rows.map(r => ({
        question_text: decrypt(r.question_text) ?? '',
        response_text: decrypt(r.response_text) ?? null,
        criticality:   r.criticality,
      }))
      unresolvedImportant = formatUnresolvedForCouncil(computeReadiness(decrypted).unresolvedImportant)
    } catch (err) {
      console.warn('[fetchCouncilContext] readiness computation failed (non-fatal):', err)
    }

    return {
      councilContextStr: buildCouncilContext(
        data.ontology_vector as ScoredVector,
        ruleEngineResult,
        userProfile,          // SB-3: profile block
        framingIntent,        // SB-3: framing intent directive
        validationCorrection, // SB-3: prior session correction
        unresolvedImportant,  // PR5: carry-forward block
      ),
      ontologyVector:     data.ontology_vector as OntologyScoreMap,
      userId,
      userEmail,
      ruleEngineResult,                    // Sprint R3
      maxStructuralScore,                  // Sprint R3
      decisionTypePrimary: (data.decision_type_primary as string) ?? null,  // Sprint BT Phase 2b
      dominantEmotion:     (data.dominant_emotion as string) ?? null,        // Sprint BT Phase 2b
      userProfile,                          // Context Ingestion — reused by fetchFoundationalContext()
    }
  } catch (err) {
    console.error('[Persona] fetchCouncilContext failed:', err)
    return EMPTY_COUNCIL_CONTEXT
  }
}

/**
 * Sprint 19 fix — race condition guard for initial personas.
 *
 * Initial personas fire immediately in parallel with ontology tagging.
 * sessions_ontology is often not yet written when the first DB read happens,
 * so fetchCouncilContext returns null silently — context never injected.
 *
 * Fix: retry with 400ms intervals for up to 3 seconds. Ontology typically
 * writes within 1–2 seconds. Adds ≤400ms latency before streaming starts
 * in the common case (first or second retry succeeds), which is imperceptible
 * given personas take 5–15s to complete.
 *
 * Synthesis calls do NOT use this — ontology is always written by then.
 * userId is still returned even when ontology is not yet ready (from sessions table).
 */
async function fetchCouncilContextWithRetry(
  sessionId: string,
  maxWaitMs  = 3000,
  intervalMs = 400,
): Promise<CouncilContext> {
  const start = Date.now()
  while (true) {
    const result = await fetchCouncilContext(sessionId)
    if (result.councilContextStr !== null) return result
    const elapsed = Date.now() - start
    if (elapsed + intervalMs >= maxWaitMs) return result
    await new Promise(r => setTimeout(r, intervalMs))
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// POST
// ─────────────────────────────────────────────────────────────────────────────

export async function POST(req: Request) {
  // S5-01: rate limit persona calls — 60 per 10 min per IP
  const rlResult = checkLimit(getClientIP(req), LIMITS.persona)
  if (!rlResult.allowed) return tooManyRequests(rlResult, 'analysis requests')

  try {
    const {
      sessionId,
      personaKey,
      messages,
      decisionText,
      contextText,
      rawMessages,
      registerMode,
      structuralContext,
      examinerContext,
      resubmitAlertId,
      isExaminerContextCall,
      leanShifts,
    }: {
      sessionId:               string
      personaKey:              PersonaKey
      messages:                Message[]
      decisionText:            string
      contextText?:            string
      rawMessages?:            boolean
      registerMode?:           'analytical' | 'clarification'
      isExaminerContextCall?:  boolean   // set by share-context + examiner updates — skips pushbackProtocol injection only; saves still run
      structuralContext?: string
      examinerContext?:   string
      resubmitAlertId?:   string   // Sprint D3: set when session resubmitted from avoidance alert
      // P1 (Gap #2 fix): personas whose lean changed since the previous synthesis
      // (computed client-side in SynthesisCard, diffing current personaLeans
      // against the last-persisted version snapshot). Synthesis-call only.
      leanShifts?: Partial<Record<string, { from: string; to: string }>>
    } = await req.json()

    const persona = PERSONAS[personaKey]
    if (!persona) return new Response('Unknown persona', { status: 400 })

    // ── Determine call type ───────────────────────────────────────────────────
    const isSynthesisCall  = rawMessages && (personaKey === 'synthesis' || personaKey === 'decision_brief')
    const isInitialPersona = !rawMessages && messages.length === 0

    // ── Fetch council context + userId in one shot ────────────────────────────
    // Sprint R3: councilContextPromise now also resolves ruleEngineResult and
    // maxStructuralScore so computePersonaRelevance() needs no extra DB call.
    const councilContextPromise = (isSynthesisCall || isInitialPersona) && sessionId
      ? isInitialPersona
        ? fetchCouncilContextWithRetry(sessionId)
        : fetchCouncilContext(sessionId)
      : Promise.resolve(EMPTY_COUNCIL_CONTEXT)

    // ── RET-5 Sprint 2: continuity context — fires in parallel with council context ──
    // Only for the two call types that run full system-prompt assembly.
    // Non-blocking: EMPTY_CONTINUITY_CONTEXT returned when session has no parent.
    const continuityContextPromise = (isSynthesisCall || isInitialPersona) && sessionId
      ? fetchContinuityContext(sessionId)
      : Promise.resolve(EMPTY_CONTINUITY_CONTEXT)

    // ── Sprint R2: bias context — chained off councilContextPromise ───────────
    // Sprint BT Phase 2b: also threads the CURRENT session's decisionTypePrimary
    // and dominantEmotion through, so fetchUserBiasContext can check whether a
    // discovered category trigger is active for THIS decision (same pattern as
    // ontologyVector for dimension triggers).
    const biasContextPromise = (isSynthesisCall || isInitialPersona)
      ? councilContextPromise.then(({ ontologyVector, userId, decisionTypePrimary, dominantEmotion }) =>
          userId
            ? fetchUserBiasContext(userId, ontologyVector, decisionTypePrimary, dominantEmotion)
            : Promise.resolve(EMPTY_USER_BIAS_CONTEXT)
        )
      : Promise.resolve(EMPTY_USER_BIAS_CONTEXT)

    // ── Sprint G4: graph synthesis context — synthesis only ───────────────────
    // Fetches edges for the current session from graph_edges, builds a concise
    // synthesis block naming structural connections, contradictions, and shared
    // bias triggers to past decisions. Includes a Pattern Analyst weighting
    // directive when connectedCount >= 2.
    // Non-fatal: EMPTY_GRAPH_SYNTHESIS_CONTEXT on any error ('' = no-op).
    // Runs in parallel with biasContextPromise — no dependency between them.
    const graphContextPromise = isSynthesisCall
      ? councilContextPromise.then(({ userId, decisionTypePrimary }) =>
          fetchGraphSynthesisContext(
            createServiceClient(),
            userId,
            sessionId ?? null,
            decisionTypePrimary,
          ).catch(err => {
            console.warn('[Persona] fetchGraphSynthesisContext failed (non-fatal):', err)
            return EMPTY_GRAPH_SYNTHESIS_CONTEXT
          })
        )
      : Promise.resolve(EMPTY_GRAPH_SYNTHESIS_CONTEXT)

    // ── Context Ingestion (Elite) — Foundational Context ──────────────────────
    // Third memory layer, sibling to continuity (past sessions) and Mirror
    // (long-run patterns) — background the user imported once at onboarding.
    // Deliberately NOT folded into buildCouncilContext()/councilContextStr so
    // each layer's provenance stays legible. Reuses userProfile already
    // fetched by councilContextPromise (SB-3) rather than a second query.
    // Gated by the same flag as the rest of Context Ingestion — a no-op ''
    // when disabled, so this is a zero-cost no-op until turned on.
    const foundationalContextPromise = (isSynthesisCall || isInitialPersona) && isContextIngestionEnabled()
      ? councilContextPromise.then(({ userId, userProfile }) =>
          fetchFoundationalContext(userId, userProfile, decisionText).catch(err => {
            console.warn('[Persona] fetchFoundationalContext failed (non-fatal):', err)
            return EMPTY_FOUNDATIONAL_CONTEXT
          })
        )
      : Promise.resolve(EMPTY_FOUNDATIONAL_CONTEXT)

    // ── Build chat messages ───────────────────────────────────────────────────
    let chatMessages: { role: 'user' | 'assistant'; content: string }[]

    if (rawMessages && messages.length > 0) {
      chatMessages = messages.map(m => ({
        role:    m.role as 'user' | 'assistant',
        content: m.content,
      }))
    } else {
      const registerBlock = registerMode === 'clarification'
        ? `\nSESSION MODE — CLARIFICATION:\nThe decision-maker has indicated they are looking for help understanding what they want, not just analysis of outcomes. They are facing a values or identity question as much as a practical one. Weight your response accordingly: The Elder and Stakeholder Mirror perspectives are most relevant. Surface the values tension before the risk analysis. Do not optimise for a calculable outcome.\n`
        : `\nSESSION MODE — ANALYTICAL:\nThe decision-maker wants rigorous challenge of their thinking. Run your full framework without softening.\n`

      const contextBlock = contextText
        ? `\nCONTEXT PROVIDED BY DECISION-MAKER:\n${contextText}\n`
        : ''

      // Sprint R5 → R6: OUTPUT TRACEABILITY — conditional. Originally instructed a
      // free-form closing sentence ("Structurally, this decision..."), which the
      // frontend never parsed or displayed — it just streamed in as anonymous
      // prose. R6 converts it to a <structural> tag, matching the existing
      // <lens>/<position>/<realcost>/<lean> header-tag convention: the frontend
      // extracts it, strips it from displayed prose, and renders it as a
      // per-persona citation badge (see PersonaPanel extractHeaderTags).
      const structuralBlock = (
        structuralContext &&
        PERSONAS_WITH_STRUCTURAL_CONTEXT.has(personaKey) &&
        messages.length === 0
      )
        ? `\n${structuralContext}\n\nYOUR STRUCTURAL MANDATE: ${getPersonaStructuralDirective(personaKey)}\n\nOUTPUT TRACEABILITY (conditional): If the structural record above has genuinely shaped your angle — if you can draw a specific parallel or contrast — include exactly one <structural>...</structural> tag, placed as the very last thing in your response, after all other prose and tags. Inside it, write one sentence naming the specific observation (e.g. "This echoes the same avoidance-of-conflict pattern that shaped your March decision on the lease renewal."). Write it so it reads naturally as a citation, not as a continuation of your analysis. If the structural memory did not apply to your specific analytical angle, omit the tag entirely. Do not fabricate a citation.\n`
        : ''

      if (messages.length === 0) {
        const examinerBlock = examinerContext
          ? `\n\nEXAMINER CONTEXT — captured before the Council ran:\n${examinerContext}\n`
          : ''
        chatMessages = [{
          role:    'user',
          content: `${registerBlock}${structuralBlock}DECISION: ${decisionText}${contextBlock}${examinerBlock}\nPlease give your full assessment as ${persona.label}.`,
        }]
      } else {
        chatMessages = [
          {
            role:    'user',
            content: `${registerBlock}${structuralBlock}DECISION: ${decisionText}${contextBlock}\nPlease give your full assessment as ${persona.label}.`,
          },
          ...messages.map(m => ({ role: m.role as 'user' | 'assistant', content: m.content })),
        ]
      }
    }

    // ── Resolve council context + bias context + continuity context in parallel ─
    const [councilResult, biasContext, continuityCtx, graphContext, foundationalContext] = await Promise.all([
      councilContextPromise,
      biasContextPromise,
      continuityContextPromise,   // RET-5 Sprint 2
      graphContextPromise,        // Sprint G4
      foundationalContextPromise, // Context Ingestion (Elite)
    ])
    const councilContext = councilResult.councilContextStr

    // ── RET-5 Sprint 2: continuity block — initial personas only ─────────────
    // Injected into the user turn (informational framing, not a mandate).
    // Position: prepended before registerBlock so it reads as the broadest
    // framing before session-mode and decision text. Only fires when this
    // session has a parent (continuityCtx.personaBlock is '' otherwise).
    if (isInitialPersona && continuityCtx.personaBlock) {
      chatMessages[0] = {
        ...chatMessages[0],
        content: `${continuityCtx.personaBlock}\n\n${chatMessages[0].content}`,
      }
      console.log(`[Persona] Continuity block injected for ${personaKey} | ${continuityCtx.isInferredMatch ? 'inferred match' : `parent ${continuityCtx.parentSessionId?.slice(0, 8)}`} | session ${sessionId}`)
    }

    // ── Pushback acknowledgment protocol ──────────────────────────────────────
    // Skipped for examiner-context / share-context calls (isExaminerContextCall) —
    // those are supplemental AI-to-AI updates, not real user challenges. Injecting
    // the protocol causes the model to echo instruction text into its response and
    // the wrapper prompt text to leak into record-page "You challenged" blocks.
    const isPushbackCall = !rawMessages && messages.length > 0
    const lastMsg = messages[messages.length - 1]
    // Message.content is nullable in the shared Message type. Narrow it once
    // before using .trim() or passing it to encrypt().
    const lastUserMessageContent =
    lastMsg?.role === 'user' && typeof lastMsg.content === 'string'
    ? lastMsg.content
    : null

    const pushbackText =
    isPushbackCall &&
    !isExaminerContextCall &&
    lastUserMessageContent?.trim()
    ? lastUserMessageContent.trim()
    : null

    const pushbackProtocol = pushbackText
      ? `\n\nMANDATORY PUSHBACK PROTOCOL — NON-NEGOTIABLE:\nThe decision-maker has just submitted the following challenge or new information:\n"${pushbackText}"\n\nRESPONSE FORMAT — follow exactly, no exceptions:\n\n1. FIRST sentence only: identify what they introduced. One sentence. Nothing before it.\n   Valid forms: "You've introduced [X]." / "Your pushback adds [X]." / "The new information here is [X]."\n\n2. THEN in 3–5 sentences: state specifically what this changes in your prior analysis, and what it does NOT change — and why.\n\n3. Stop. Maximum 150 words total.\n\n4. LEAN TAG (separate from the word count above — does not count toward your 150 words): if this pushback changed your directional lean from your original response, add exactly one line after step 3, containing only <lean>word</lean> using proceed, wait, or mixed. Both the opening tag <lean> and closing tag </lean> must be complete and exactly spelled — never "<mixed</lean>", never "mixed</lean>" with the opening tag missing, never the bare word with no tag at all. If your lean has NOT changed, or if you are at all unsure you can produce the tag correctly, omit the line entirely — a missing lean tag is invisible and harmless; a malformed one leaks broken markup onto the page.\n\nHARD BANS — any violation renders the response invalid:\n• NEVER open with "PUSHBACK MODE" or any other label, header, or prefix\n• NEVER restart your full analysis framework — no "The pre-mortem:", no "Execution risk:", no "Assumption risk:", no "Dependency risk:" headers\n• NEVER repeat analysis you already gave — cover only what the pushback changes\n• NEVER start with "I" as the first word\n• NEVER use transition openers ("I hear you, but…" / "That said…" / "However…")\n• Keep under 150 words — always finish the sentence you are writing before stopping`
      : ''

    // ── Assemble system prompt ────────────────────────────────────────────────
    // Layer order (synthesis):
    //   1. persona.prompt         — core identity and mandate
    //   2. councilContext         — ontology + rule engine signals
    //   2.5. foundationalContext  — imported background (Context Ingestion, Elite) ← distinct from councilContext
    //   3. synthesisBlock         — longitudinal bias record (synthesis only)
    //   4. relevanceBlock         — MANDATORY council weighting directive (synthesis only) ← R3
    //
    // Layer order (initial personas):
    //   1. persona.prompt
    //   2. councilContext
    //   2.5. foundationalContext  — imported background (Context Ingestion, Elite)
    //   4. pushbackProtocol       — pushback acknowledgment enforcement (pushback only)
    //   5. personaAlertBlock      — top confirmed+distorting bias (initial personas only)

    // Rate-limit fix, 2026-08-08 (Step A): PUSHBACK_DETECTION_PREFIX used to
    // be baked into persona.prompt unconditionally, sent on every call
    // including the 6 initial persona calls fired on session mount, where
    // there is nothing to detect yet. Gated here on the same `pushbackText`
    // condition the dynamic pushbackProtocol variable below already uses, so
    // the two pushback-handling instructions can never appear independently
    // of each other. See lib/personas.ts's matching comment on
    // PUSHBACK_PROTOCOL_ADDENDUM for the other half of this.
    const personaPromptWithPushbackPrefix = pushbackText
      ? `${PUSHBACK_DETECTION_PREFIX}${persona.prompt}`
      : persona.prompt

    let basePrompt = councilContext
      ? `${personaPromptWithPushbackPrefix}\n\n${councilContext}`
      : personaPromptWithPushbackPrefix

    // Layer 2.5: Foundational Context — separate from councilContext so the
    // model (and anyone debugging a prompt) can tell "background the user
    // gave once" apart from "structural signals from this decision".
    if (foundationalContext) {
      basePrompt = `${basePrompt}\n\n${foundationalContext}`
    }

    // Layer 3: full bias block for synthesis — MANDATORY directive included
    if (isSynthesisCall && biasContext.synthesisBlock) {
      basePrompt = `${basePrompt}\n\n${biasContext.synthesisBlock}`
      console.log(`[Persona] Longitudinal bias block injected for synthesis | session ${sessionId}`)
    }

    // Layer 3.5 (Sprint G4): Decision Graph context — synthesis only
    // Injected after the bias block and before the relevance directive so it
    // sits with the other longitudinal/historical context layers, not the
    // structural/rule-engine signals which belong to Layer 2. Empty string
    // when no graph edges exist yet for this session (non-fatal no-op).
    if (isSynthesisCall && graphContext.synthesisBlock) {
      basePrompt = `${basePrompt}\n\n${graphContext.synthesisBlock}`
      console.log(`[Persona] Graph context injected for synthesis | ${graphContext.connectedCount} connection(s) | session ${sessionId}`)
    }

    // ── Sprint D3: Resubmission context ───────────────────────────────────────
    // When the user clicked "Bring it back →" from an avoidance alert in Mirror,
    // resubmitAlertId is present. Fetch the alert snapshot and inject a short
    // context block so synthesis acknowledges the elapsed time and asks whether
    // the framing has shifted — without framing it as failure.
    // Non-fatal: if the fetch fails or the userId is unknown, injection is skipped.
    if (isSynthesisCall && resubmitAlertId && councilResult.userId) {
      try {
        const supabaseD3 = createServiceClient()
        const { data: alertRow } = await supabaseD3
          .from('avoidance_alerts')
          .select('days_open, structural_echo, user_id')
          .eq('id', resubmitAlertId)
          .single()

        if (alertRow && (alertRow as any).user_id === councilResult.userId) {
          const daysOpen = (alertRow as any).days_open as number
          const echo     = (alertRow as any).structural_echo as { matchScore: number; decisionSnippet: string } | null

          const echoNote = echo
            ? ` A prior decision was structurally similar to this one (${echo.matchScore}/100 match: "${echo.decisionSnippet.slice(0, 80)}…"). Consider whether the dynamic that applied then is present here.`
            : ''

          const resubmissionBlock = `
RESUBMISSION CONTEXT — read this before synthesising:
This decision was first brought to Quorum ${daysOpen} days ago and was not resolved at that time. The user is now bringing it back.

Your synthesis should:
1. Acknowledge that time has passed — frame elapsed time as information, not as failure or avoidance. Something like: "The fact that this has been open for ${daysOpen} days is itself worth reading — whether that's because the conditions weren't right, or because something has shifted in the framing."
2. Note whether anything in the current Council analysis suggests the question has changed since it was first brought. If the framing, stakes, or options look different, name what changed and what that implies for the direction of this analysis.
3. Do NOT use the phrase "you avoided this" or any language that frames the elapsed time as a failure. The observation is neutral — time open is a signal, not an indictment.${echoNote}

MANDATORY: weave this context into your synthesis naturally. Do not create a separate section header for it.`

          basePrompt = `${basePrompt}\n\n${resubmissionBlock.trim()}`
          console.log(`[Persona] Resubmission context injected for synthesis | alert ${resubmitAlertId.slice(0, 8)} | ${daysOpen}d open`)
        }
      } catch (err) {
        // Non-fatal — synthesis proceeds without resubmission context
        console.warn('[Persona] Resubmission context fetch failed (non-fatal):', err)
      }
    }

    // Layer 4 (R3): council weighting directive — synthesis only, always last
    // Fires even when councilContext is null (persona may still have useful
    // baseline weights from ontology dimensions). No-ops gracefully if both
    // ruleEngineResult and ontologyVector are null (returns baseline 0.50 map
    // which produces a flat directive — still valid, just less informative).
    // Sprint CAL: personalCalibrationZones threaded through from biasContext —
    // already resolved above, no extra DB call needed.
    // S2-02: relevanceMap hoisted to outer scope so it can be exposed to the
    // client via the X-Persona-Relevance response header — this is the exact
    // map used in the MANDATORY directive, not a client-side recomputation.
    let relevanceMapForHeader: Record<string, number> | null = null
    let relevanceReasonsForHeader: Record<string, string> | null = null   // Sprint 1 follow-on
    let worthConfirmingForHeader: string | null = null                    // Sprint 1 follow-on
    if (isSynthesisCall) {
      // P1 (Gap #2 fix): AdvisorKey is a subset of PersonaKey (excludes
      // synthesis/decision_brief) — cast is safe here since leanShifts keys
      // can only ever be one of the 6 advisor keys client-side.
      const typedLeanShifts = leanShifts as Partial<Record<AdvisorKey, { from: string; to: string }>> | undefined
      // Boost-constant logging — see supabase/sprint_weight_boost_events.sql.
      // Populated by computePersonaRelevance below, persisted further down
      // (after synthesis_version is known — see that block for why).
      const boostEvents: BoostEvent[] = []

      // Phase 3 — cross-session personalization signals. Both are cheap,
      // read-only, fail-open (return null on any error) — see their own
      // modules for the MINIMUM_EVENTS gating that keeps a "pattern" from
      // being one or two data points dressed up as a trend.
      const [mindChangePattern, advisorDivergencePattern] = await Promise.all([
        getMindChangePattern(councilResult.userId, councilResult.userEmail),
        getAdvisorDivergencePattern(councilResult.userId, councilResult.userEmail),
      ])

      const relevanceMap = computePersonaRelevance(
        councilResult.ruleEngineResult,
        councilResult.ontologyVector,
        councilResult.maxStructuralScore,
        biasContext.personalCalibrationZones,
        typedLeanShifts ?? null,
        mindChangePattern,
        advisorDivergencePattern,
        boostEvents,
      )

      relevanceMapForHeader = relevanceMap

      // Sprint 1 follow-on (Features #4 polish + #1/#6 merged): same inputs
      // as relevanceMap above, so the displayed "why" and "worth confirming"
      // text can never contradict what actually drove the synthesis directive.
      // Both are cheap, synchronous, deterministic — no new AI calls.
      relevanceReasonsForHeader = explainPersonaWeights(
        councilResult.ruleEngineResult,
        councilResult.ontologyVector,
        councilResult.maxStructuralScore,
        biasContext.personalCalibrationZones,
        typedLeanShifts ?? null,
        mindChangePattern,
        advisorDivergencePattern,
      )

      // Sprint 1 v2 (2026-08): getWorthConfirmingText's tier 1 now checks
      // whether a fired rule's Examiner question was actually answered
      // (not just whether the rule fired), and tier 2 is now scoped to the
      // dimensions that specifically feed the WINNING persona's own
      // relevance score (relevanceMap, already computed above) rather than
      // any high-signal dimension regardless of relevance. One extra,
      // lightweight query — session-scoped, two columns only, and this
      // whole block is already gated behind isSynthesisCall so it only
      // runs once per session, not once per persona call. Fails open to
      // null (worth-confirming.ts's tier-1 fallback still runs on
      // ruleEngineResult alone) rather than blocking synthesis over it.
      let examinerAnswers: { rule_id: string | null; response_text: string | null }[] | null = null
      if (sessionId) {
        try {
          const supabaseWC = createServiceClient()
          const { data } = await supabaseWC
            .from('examiner_responses')
            .select('rule_id, response_text')
            .eq('session_id', sessionId)
          // response_text is stored encrypted (see app/api/examiner/route.ts's
          // POST handler) — must decrypt before the "was this actually
          // answered, not just an empty/blank submission" check in
          // worth-confirming.ts can tell a real answer apart from an empty
          // ciphertext (encrypting '' still produces a non-empty enc:...
          // string, which would otherwise look "answered" to a naive
          // truthiness check on the raw column value). decrypt() is a safe
          // no-op passthrough for null/undefined and for any legacy
          // unencrypted plaintext row, so this is safe either way.
          examinerAnswers = (data ?? []).map(row => ({
            rule_id:       row.rule_id as string | null,
            response_text: decrypt(row.response_text as string | null) ?? null,
          }))
        } catch (err) {
          console.error('[Persona] examiner_responses fetch for worth-confirming failed (non-fatal):', err)
        }
      }

      worthConfirmingForHeader = getWorthConfirmingText(
        councilResult.ruleEngineResult,
        councilResult.ontologyVector,
        examinerAnswers,
        relevanceMap,
      )

      const relevanceBlock = buildRelevanceBlock(
        relevanceMap,
        councilResult.ruleEngineResult,
        councilResult.ontologyVector,
        councilResult.maxStructuralScore,
        biasContext.personalCalibrationZones,
        typedLeanShifts ?? null,
        mindChangePattern,
        advisorDivergencePattern,
      )
      basePrompt = `${basePrompt}${relevanceBlock}`
      console.log(`[Persona] Council weighting directive injected for synthesis | session ${sessionId}`)

      // ── Change 1 (narrow scope, signed off): "why did the verdict hold" ────
      // Feeds the new VERDICT STABILITY instruction in lib/personas.ts.
      // Deliberately reuses existing data rather than computing anything new
      // twice: relevanceMap above is this call's CURRENT weights; typedLeanShifts
      // (already destructured from the request, already used by
      // explainPersonaWeights above) is already exactly "which advisors' leans
      // changed since the last synthesis version" — computed once, client-side,
      // for a different purpose, but precisely the data this needs too. The
      // only genuinely new work here is fetching the PRIOR version's weights
      // and verdict_lean to diff relevanceMap against.
      // Non-fatal by design, matching every other optional context block in
      // this function: a failure here should degrade to "no stability context
      // injected" (the new prompt instruction simply doesn't fire), never
      // break synthesis itself.
      if (sessionId) {
        try {
          const supabaseVS = createServiceClient()
          const { data: priorVersionRow } = await supabaseVS
            .from('synthesis_versions')
            .select('verdict_lean, weights')
            .eq('session_id', sessionId)
            .order('version', { ascending: false })
            .limit(1)
            .maybeSingle()

          if (priorVersionRow?.weights) {
            const priorWeights = (priorVersionRow as any).weights as Record<string, number>
            const priorVerdictLean = (priorVersionRow as any).verdict_lean as string | null

            // Same 8-point bar CouncilWeightingStrip.tsx already uses to decide
            // whether a weight change counts as a real "mover" — kept identical
            // so "meaningful shift" means the same thing everywhere in the app.
            const WEIGHT_MOVER_THRESHOLD = 8
            const weightMovers = (Object.entries(relevanceMap) as [string, number][])
              .map(([key, score]) => {
                const priorPct   = Math.round((priorWeights[key] ?? score) * 100)
                const currentPct = Math.round(score * 100)
                return { key, priorPct, currentPct, delta: currentPct - priorPct }
              })
              .filter(m => Math.abs(m.delta) >= WEIGHT_MOVER_THRESHOLD)

            const leanFlips = Object.entries(typedLeanShifts ?? {})

            // Gate: only inject when something real shifted — an empty or
            // near-identical diff means the model has nothing to react to,
            // and the new prompt instruction is explicit that no context
            // block present means write nothing. This is what prevents the
            // model from manufacturing a stability explanation when nothing
            // actually moved.
            if (weightMovers.length > 0 || leanFlips.length > 0) {
              const leanLines = leanFlips
                .map(([key, shift]) => `- ${key}: ${shift?.from} → ${shift?.to}`)
                .join('\n')
              const weightLines = weightMovers
                .map(m => `- ${m.key}: ${m.priorPct} → ${m.currentPct} (${m.delta > 0 ? '+' : ''}${m.delta})`)
                .join('\n')

              const sinceLastVersionBlock = `

SINCE LAST VERSION — read this before writing Paragraph 1:
The previous synthesis for this session leaned "${priorVerdictLean ?? 'unknown'}". Since then:
${leanFlips.length > 0 ? `Advisor leans that changed:\n${leanLines}` : ''}${leanFlips.length > 0 && weightMovers.length > 0 ? '\n' : ''}${weightMovers.length > 0 ? `Advisor weights that moved meaningfully:\n${weightLines}` : ''}
Apply the VERDICT STABILITY instruction above using this data.`

              basePrompt = `${basePrompt}${sinceLastVersionBlock}`
              console.log(`[Persona] Since-last-version context injected for synthesis | ${leanFlips.length} lean flip(s), ${weightMovers.length} weight mover(s) | session ${sessionId}`)
            }
          }
        } catch (err) {
          // Non-fatal — synthesis proceeds without stability context, same
          // as the institutional block above.
          console.error('[Persona] Since-last-version context fetch failed (non-fatal):', err)
        }
      }

      // ── Boost-constant logging (instrumentation only) ────────────────────
      // Deliberately a separate query rather than reusing priorVersionRow
      // above — that variable is scoped inside a conditional that only runs
      // when a prior version exists, but boosts fire (and are worth logging)
      // on the very first synthesis too. A little redundant querying here
      // is a fair trade for not coupling this block to the internals of the
      // one above. Non-fatal: a failed log write must never affect synthesis.
      if (sessionId && boostEvents.length > 0) {
        try {
          const supabaseBoostLog = createServiceClient()
          const { data: latestVersionRow } = await supabaseBoostLog
            .from('synthesis_versions')
            .select('version')
            .eq('session_id', sessionId)
            .order('version', { ascending: false })
            .limit(1)
            .maybeSingle()
          const currentSynthesisVersion = ((latestVersionRow as any)?.version ?? 0) + 1

          const { error: boostLogError } = await supabaseBoostLog
            .from('weight_boost_events')
            .insert(boostEvents.map(e => ({
              session_id:        sessionId,
              persona_key:       e.persona,
              boost_type:        e.boostType,
              boost_value:       e.boostValue,
              synthesis_version: currentSynthesisVersion,
            })))

          if (boostLogError) {
            console.error('[Persona] Boost event log insert failed (non-fatal):', boostLogError)
          }
        } catch (err) {
          console.error('[Persona] Boost event logging failed (non-fatal):', err)
        }
      }

      // ── Institutional Sprint 5 (task 6) — additive, optional context block ──
      // Deliberately separate from relevanceBlock above (which stays exactly
      // as it was): this can only ever ADD text, never change what the
      // MANDATORY directive says. No-ops entirely (adds nothing) when the
      // flag is off, the user has no active institution, or the segment
      // hasn't cleared K_FLOOR — matching every other "absent, not empty"
      // institutional UI surface in this build.
      if (isInstitutionalModeEnabled() && councilResult.userId) {
        try {
          const dim = pickMostRelevantDimension(councilResult.ontologyVector)
          if (dim) {
            const active = await resolveActiveInstitution(councilResult.userId)
            const benchmark = await getBenchmarkForDimension(dim, active.institutionId)
            const institutionalBlock = buildInstitutionalContextBlock(benchmark)
            if (institutionalBlock) {
              basePrompt = `${basePrompt}${institutionalBlock}`
              console.log(`[Persona] Institutional context block injected (dim=${dim}, scope=${benchmark.scope.type}) | session ${sessionId}`)
            }
          }
        } catch (err) {
          // Never let institutional context break synthesis — this whole
          // block is additive and optional by design; a failure here should
          // degrade to "no institutional context", not fail the request.
          console.error('[Persona] Institutional context block failed (non-fatal):', err)
        }
      }

      // ── RET-5 Sprint 2: continuity directive — terminal layer (after relevanceBlock) ──
      // Position matters: this must be the final instruction before synthesis output
      // begins. LLM adherence is highest for terminal system prompt instructions.
      // NON-NEGOTIABLE — synthesis must explicitly reference prior sitting evidence.
      // No-ops (empty string) when session has no parent_session_id.
      if (continuityCtx.synthesisDirective) {
        basePrompt = `${basePrompt}${continuityCtx.synthesisDirective}`
        console.log(`[Persona] Continuity synthesis directive injected | parent ${continuityCtx.parentSessionId?.slice(0, 8)} | session ${sessionId}`)
      }
    }

    // Layer 5: one-sentence bias alert for initial personas (confirmed + distorting only)
    const personaAlertBlock = (isInitialPersona && biasContext.personaAlert)
      ? `\n\n${biasContext.personaAlert}`
      : ''

    // Layer 6: Mistral-family-only prompt extension (evidence discipline + depth push).
    // getModelFamily() peeks the SAME `provider` flag the createStream call below will
    // use, so this can never resolve differently from the actual call a few lines down
    // — see the doc comment on getModelFamily in lib/ai-client.ts. No-ops (empty string)
    // for every other family. See lib/personas.ts's MISTRAL_* doc comment for why
    // these three personas/synthesis get the extension and examiner/tagger calls don't yet.
    //
    // Provider migration (2026-08): every advisor persona call (all six —
    // synthesis is unaffected, still 'anthropic') used `provider: 'deepseek'`
    // here and in the createStream call below; now `provider: 'openai'`
    // (OpenAI fast model, unconditional direct target — see resolveProvider's doc
    // comment in lib/ai-client.ts). This is the highest-volume real-world
    // consequence of that migration in the whole codebase — under today's
    // default (TIERED_ROUTING_ENABLED=false) configuration, this is what
    // actually generates every advisor's response, not just a utility call.
    // The Mistral-extension logic just below is unaffected either way: it
    // was already scoped to `modelFamily === 'mistral'` specifically (to
    // counteract weaknesses observed in Mistral's output — see
    // lib/personas.ts), so it already no-ops for both 'deepseek' (before)
    // and 'openai' (now) exactly the same way — this migration doesn't
    // change which personas get that extension, only which underlying model
    // family they run on.
    const modelFamily = await getModelFamily(personaKey === 'synthesis' ? 'anthropic' : 'openai')
    const mistralExtension = modelFamily !== 'mistral'
      ? ''
      : personaKey === 'synthesis'
        ? MISTRAL_EVIDENCE_DISCIPLINE + MISTRAL_SYNTHESIS_PUSH
        : personaKey === 'decision_brief'
          ? MISTRAL_EVIDENCE_DISCIPLINE
          : MISTRAL_EVIDENCE_DISCIPLINE + MISTRAL_PERSONA_PUSH

    if (mistralExtension) {
      console.log(`[Persona] Mistral-family prompt extension applied for ${personaKey} | session ${sessionId}`)
    }

    const staticPushbackAddendum = pushbackText ? PUSHBACK_PROTOCOL_ADDENDUM : ''
    const systemPrompt = `${basePrompt}${pushbackProtocol}${staticPushbackAddendum}${personaAlertBlock}${mistralExtension}`

    if (councilContext) {
      console.log(`[Persona] Council context injected for ${personaKey} (${isInitialPersona ? 'initial' : 'synthesis'}) | session ${sessionId}`)
    }
    if (isInitialPersona && biasContext.personaAlert) {
      console.log(`[Persona] Bias alert injected for ${personaKey} | session ${sessionId}`)
    }

    // ── Stream ────────────────────────────────────────────────────────────────
    // Bug fix: synthesis needs materially more room than a single advisor
    // persona — verdict + conditions + several paragraphs + optional SB-3
    // additions + <action_plan> + <confidence_to_act>, with the latter two
    // mandated last. At the old universal 1200-token cap, a normal-length
    // synthesis regularly ran out of budget mid-tag on those trailing
    // sections (see lib/ai-client.ts createStream doc comment) — raising it
    // here only for synthesis leaves every advisor call's budget untouched.
    //
    // Bug fix #2 (Aug 2026): 2200 was still not enough headroom on verbose
    // runs — [SynthesisAudit] logs showed <action_plan> going missing in
    // production. Raised further to 3200. This alone doesn't guarantee the
    // tag survives (word limits in the prompt are soft, not enforced), so
    // it's paired with the backfill below rather than relied on alone.
    // Bug fix #3 (Aug 2026): bumped from 1800 to 2200 as a safety margin for
    // the per-persona <structural> tag investigation. Worth being direct
    // about what this is and isn't: a persona's body is hard-capped at
    // 180–200 words by WORD_LIMIT_PREFIX/SUFFIX in lib/personas.ts, plus a
    // handful of short header tags — call it 350–400 tokens in the worst
    // case, nowhere near even the old 1800 ceiling. So this bump is unlikely
    // to be *the* fix for missing structural echoes; the audit log below
    // (paired with getStopReason) exists to actually confirm that rather
    // than assume it, and to rule truncation in or out with real numbers
    // instead of guessing.
    const { readable, getContent, getStopReason } = await createStream(
      systemPrompt,
      chatMessages,
      personaKey === 'synthesis' ? 'anthropic' : 'openai',
      personaKey === 'synthesis' ? 3200 : 2200,
    )

    const passthrough = new ReadableStream<Uint8Array>({
      async start(controller) {
        const reader  = readable.getReader()
        const encoder = new TextEncoder()
        try {
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            controller.enqueue(value)
          }

          let assistantContent = getContent()?.trim() ?? ''
          const supabase       = createServiceClient()

          // Audit: lib/personas.ts's SYNTHESIS prompt marks <verdict>,
          // <tension>, <key_question>, and <action_plan> as mandatory — every
          // synthesis is supposed to include exactly one of each. There's no
          // code enforcement of that (synthesis is free-form model output),
          // so a mandatory tag can go missing silently — either the model
          // didn't follow the instruction, or the run was truncated before
          // reaching it (most likely for <action_plan>, since it's placed
          // last). The frontend guards already make a missing tag degrade
          // silently rather than leak raw markup, which is correct for
          // display but previously left this undiagnosable without someone
          // noticing by eye.
          //
          // Bug fix (Aug 2026): stop_reason is now logged alongside the
          // missing-tag list (see getStopReason on StreamResult) so a
          // genuine truncation ('max_tokens') is distinguishable from the
          // model simply omitting the tag on a run that ended normally
          // ('end_turn') — previously these were indistinguishable from the
          // logs alone. <action_plan> specifically is backfilled with a
          // small supplemental call below rather than just logged, since
          // it's the tag most exposed to truncation (placed last) and the
          // one the product depends on most (every synthesis is supposed to
          // ship one, per lib/personas.ts).
          if (personaKey === 'synthesis' && assistantContent) {
            const stopReason = getStopReason?.() ?? null
            const missingMandatory = ['verdict', 'tension', 'key_question', 'action_plan']
              .filter(tag => !new RegExp(`<${tag}>[\\s\\S]*?<\\/${tag}>`).test(assistantContent))
            if (missingMandatory.length > 0) {
              console.warn(
                `[SynthesisAudit] session=${sessionId ?? 'unknown'} missing mandatory tag(s): ${missingMandatory.join(', ')} | stop_reason=${stopReason ?? 'unknown'}`
              )
            }

            // Bug fix (2026-08-08): was `if (missingMandatory.includes('action_plan'))`
            // — only ever backfilled that one tag. <tension> is a HEADER-style
            // tag like <action_plan> is treated for delivery purposes here
            // (appended and streamed the same way) even though
            // lib/personas.ts's SYNTHESIS prompt asks the model to place it
            // inline within Paragraph 2/3 — an appended <tension> recovers
            // the content even though it loses that inline positioning,
            // which is a reasonable trade against dropping it silently.
            // <key_question> is already a HEADER-style tag per that same
            // prompt (frontend pulls it out of the flowing prose to its own
            // line), so it backfills the same way <action_plan> always did.
            // <verdict> is included for completeness even though, being the
            // mandated first sentence, its absence would mean something more
            // seriously wrong than a dropped trailing tag — same handling
            // regardless, since the loop below is generic.
            const BACKFILL_SPECS: Record<string, { maxTokens: number; instructions: string }> = {
              verdict: {
                maxTokens: 150,
                instructions: `The synthesis above is missing its mandatory <verdict> tag. Write ONLY that tag now — nothing else, no preamble.\n\nRules:\n- Exactly one sentence: the council's actual verdict on this decision.\n- Close the tag immediately after the first period.\n- Format exactly: <verdict>One sentence here.</verdict>`,
              },
              tension: {
                maxTokens: 150,
                instructions: `The synthesis above is missing its mandatory <tension> tag. Write ONLY that tag now — nothing else, no preamble.\n\nRules:\n- Exactly one sentence describing where the advisors' reasoning genuinely diverges.\n- Format exactly: <tension>One sentence here.</tension>`,
              },
              key_question: {
                maxTokens: 250,
                instructions: `The synthesis above is missing its mandatory <key_question> tag. Write ONLY that tag now — nothing else, no preamble.\n\nRules:\n- The single highest-value thing to learn next.\n- Always close with the causal "since/because" clause for why it outranks every other unknown in the decision — not optional.\n- Format exactly: <key_question>...since/because clause.</key_question>`,
              },
              action_plan: {
                maxTokens: 400,
                instructions: `The synthesis above is missing its mandatory <action_plan> tag (most likely cut off before reaching it). Write ONLY that tag now — nothing else, no preamble, no closing remarks.\n\nRules:\n- 3 to 4 items, ordered by impact, each: a short imperative lead phrase (2–5 words) in double asterisks, an em dash, then one concrete "how/why now" clause.\n- Separate items with a pipe character.\n- Each item must be concrete and specific to this decision — never generic advice like "do more research."\n- Format exactly: <action_plan>**Lead one** — clause one.|**Lead two** — clause two.|**Lead three** — clause three.</action_plan>`,
              },
            }

            if (missingMandatory.length > 0) {
              // Captured once, before any backfill — every missing tag's
              // supplemental call gets the same original-synthesis context,
              // same as the single-tag version this replaces did.
              const verdictMatch = assistantContent.match(/<verdict>([\s\S]*?)<\/verdict>/)
              const capturedVerdict = verdictMatch?.[1]?.trim() ?? '(not captured)'
              const strippedSynthesis = assistantContent.replace(/<[^>]+>/g, '').slice(0, 2000)

              for (const tag of missingMandatory) {
                const spec = BACKFILL_SPECS[tag]
                if (!spec) continue
                try {
                  const backfillPrompt = `A decision synthesis was just written for this decision:\n\nDECISION: ${decisionText}\n\nSYNTHESIS VERDICT: ${capturedVerdict}\n\nFULL SYNTHESIS TEXT (for context — the ${tag} must be consistent with this, not repeat it):\n${strippedSynthesis}\n\n${spec.instructions}`

                  const backfill = await createCompletion(backfillPrompt, spec.maxTokens, {
                    provider:    'anthropic',
                    temperature: 0.4,
                  })
                  const backfillMatch = backfill.match(new RegExp(`<${tag}>[\\s\\S]*?<\\/${tag}>`))
                  if (backfillMatch) {
                    const tagText = `\n${backfillMatch[0]}`
                    // Append to what's persisted (so a reload still shows it)...
                    assistantContent += tagText
                    // ...and to the live stream already in flight, so the
                    // client's own final-extraction-pass regex (SynthesisCard.tsx)
                    // picks it up from the same accumulated text with no
                    // frontend changes needed.
                    controller.enqueue(encoder.encode(tagText))
                    console.warn(`[SynthesisAudit] session=${sessionId ?? 'unknown'} ${tag} backfilled successfully`)
                  } else {
                    console.warn(`[SynthesisAudit] session=${sessionId ?? 'unknown'} ${tag} backfill failed to parse`)
                  }
                } catch (backfillErr) {
                  console.warn(`[SynthesisAudit] session=${sessionId ?? 'unknown'} ${tag} backfill call failed:`, backfillErr)
                }
              }
            }
          }

          // Audit (Aug 2026, issue #1 investigation): <structural> is NOT
          // mandatory the way <action_plan> is — lib/personas.ts explicitly
          // tells each persona to omit it entirely, and never fabricate one,
          // when the structural record doesn't genuinely bear on that
          // persona's specific angle. So a missing tag here is expected and
          // healthy most of the time; this block exists purely to separate
          // "the model judged it not relevant" (stop_reason 'end_turn') from
          // "it got cut off before writing it" (stop_reason 'max_tokens'),
          // which up to now were indistinguishable from the outside. No
          // backfill on purpose — unlike <action_plan>, fabricating a
          // citation here would directly contradict the "do not fabricate"
          // instruction the persona was given, so a truncated miss is left
          // as a miss, just a diagnosed one.
          if (
            personaKey !== 'synthesis' &&
            structuralContext &&
            PERSONAS_WITH_STRUCTURAL_CONTEXT.has(personaKey) &&
            messages.length === 0 &&
            assistantContent
          ) {
            const stopReason = getStopReason?.() ?? null
            const hasStructuralTag = /<structural>[\s\S]*?<\/structural>/.test(assistantContent)
            console.warn(
              `[StructuralEchoAudit] session=${sessionId ?? 'unknown'} persona=${personaKey} cited=${hasStructuralTag} | stop_reason=${stopReason ?? 'unknown'}`
            )
          }

          // Save pushback / share-context user message.
          // For isExaminerContextCall, this is the examiner wrapper; the brief PDF
          // strips it via cleanPushbackText() and the record page does the same.
          // We save it so the full exchange (user context + advisor update) is
          // captured in the record and included in the Decision Brief.
          const userMessageContent =
            typeof lastUserMessageContent === 'string'
              ? lastUserMessageContent.trim()
              : ''

          if (sessionId && !rawMessages && userMessageContent.length > 0) {
            const { error } = await insertMessageWithRetry(supabase, {
              session_id: sessionId,
              persona: personaKey,
              role: 'user',
              content: encrypt(userMessageContent),
            })

            if (error) {
              console.error(
                '[Persona] Supabase insert error (user message, after retries):',
                error,
              )
            }
          }

          // Save assistant response.
          // For isExaminerContextCall this is the advisor's update after receiving
          // peer-challenge context — deliberately saved so it appears in the record
          // page and is included in the Decision Brief PDF.
          if (sessionId && assistantContent) {
            const { error } = await insertMessageWithRetry(supabase, {
              session_id: sessionId,
              persona:    personaKey,
              role:       'assistant',
              content:    encrypt(assistantContent),
            })
            if (error) console.error('[Persona] Supabase insert error (assistant message, after retries):', error)
          }

          controller.close()
        } catch (err) {
          controller.error(err)
        }
      },
    })

    return new Response(passthrough, {
      headers: {
        'Content-Type':      'text/plain; charset=utf-8',
        'Cache-Control':     'no-cache',
        'X-Accel-Buffering': 'no',
        // S2-02: expose the exact relevance map used in the synthesis directive
        // so the client can render the Council Weighting Strip without recomputation.
        ...(relevanceMapForHeader
          ? { 'X-Persona-Relevance': JSON.stringify(relevanceMapForHeader) }
          : {}),
        // Sprint 1 follow-on — same delivery pattern as X-Persona-Relevance above.
        // HOTFIX (post-Sprint-1): this header previously sent raw
        // JSON.stringify() output, which can contain real Unicode
        // characters (e.g. the curly apostrophe in "there's" — U+2019).
        // HTTP header values must be ByteString (Latin-1 only, 0-255);
        // any header value outside that range throws SYNCHRONOUSLY while
        // Next.js builds the response — which took the entire response
        // down with it, including the unrelated X-Persona-Relevance
        // weights header sitting right next to it in the same object.
        // That crash is what caused both symptoms reported in production:
        // missing council weights (whole response failed to build) and
        // repeating synthesis (client retried a real, costly LLM call on
        // every failure, deterministically, since the crash always fires
        // the same way). encodeURIComponent guarantees ASCII-only output
        // regardless of what characters end up in this text later —
        // exactly the same safety already applied to X-Worth-Confirming
        // below, just missed here originally.
        ...(relevanceReasonsForHeader && Object.keys(relevanceReasonsForHeader).length
          ? { 'X-Persona-Relevance-Reasons': encodeURIComponent(JSON.stringify(relevanceReasonsForHeader)) }
          : {}),
        // encodeURIComponent: free text (em-dashes, apostrophes) isn't safe to
        // send raw in an HTTP header value — same reasoning as encoding any
        // other non-ASCII header content.
        ...(worthConfirmingForHeader
          ? { 'X-Worth-Confirming': encodeURIComponent(worthConfirmingForHeader) }
          : {}),
      },
    })
  } catch (err) {
    console.error('[Persona] Route error:', err)
    return new Response('Internal server error', { status: 500 })
  }
}
