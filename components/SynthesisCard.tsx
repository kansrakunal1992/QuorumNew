'use client'

import { useEffect, useState, useRef, useCallback } from 'react'
import { createPortal } from 'react-dom'   // S3-07: Observatory mode overlay
import { useTTSContext } from '@/context/TTSContext'
import CouncilWeightingStrip from './CouncilWeightingStrip'   // S2-02
import WhatChangedDrawer from './WhatChangedDrawer'            // P1
import ResearchVideoCard from './ResearchVideoCard'           // Video 2 — research explainer
import type { PersonaRelevanceMap } from '@/lib/persona-relevance'  // S2-02
import type { SynthesisVersionSnapshot } from '@/lib/synthesis-diff'  // P1
import { buildAdvisorBlock } from '@/lib/synthesis-input'
import { getOrCreateDeviceId } from '@/lib/storage'                  // S2-01
import { parseBriefInline, briefLineHeader, briefLineIsBullet, briefBulletContent, briefLineIsRedundantTitle } from '@/lib/brief-markdown'

interface Props {
  sessionId:         string
  decisionText:      string
  contextText?:      string
  personaResponses:  Record<string, string>
  totalPersonas:     number
  version:           number
  registerMode?:     'analytical' | 'clarification'
  /** Unified session, point 5: the "Disagree / ask a follow-up" affordance
   *  needs to render INSIDE this card, before CouncilWeightingStrip — it
   *  was previously rendered by the caller right after this component
   *  closed, which put it after "How the Council was weighted" instead of
   *  before. Passed in as a rendered element (not a component reference)
   *  since SessionView already owns the onSubmit wiring
   *  (handleShareContext) and there's no reason for this card to know
   *  about that. undefined → nothing renders, same as today. */
  challengeSlot?:    React.ReactNode
  /** Unified session, point 6: gates Generate Decision Brief the same way
   *  SessionView's Save to Record button is gated — undefined/false means
   *  "not required" (flag off), so nothing changes unless SessionView
   *  explicitly passes true/false based on its own decisionLocked state. */
  decisionRequired?: boolean
  decisionLocked?:   boolean
  /** Bug fix (Aug 2026): both /api/persona fetches below (synthesis +
   *  decision_brief) omitted this entirely, so middleware.ts never saw a
   *  Bearer token and every synthesis call — the most expensive, most
   *  user-visible AI call in the app — silently fell back to FREE_TIER
   *  (Mistral) regardless of the user actually being on Elite. Passed down
   *  from SessionView's authTokenSV. */
  authToken?:        string | null
  examinerReady?:    boolean
  redirectBlocked?:  boolean
  redirectQuestion?: string
  onOverrideRedirect?: () => void
  /** PR4 — readiness gate: distinct from redirectBlocked, see SessionView.tsx
   *  doc comment on notReadyBlocked for why this is a separate, stricter
   *  state (blocks the Council from running at all, not just synthesis). */
  notReadyBlocked?:      boolean
  unresolvedCriticalQs?: string[]
  onOverrideReadiness?:  () => void
  /** PR5 — count of unanswered 'important'-tier questions carried forward
   *  into synthesis as open conditions rather than blocking anything. Shown
   *  as a small, honest "proceeding with N open questions" line rather than
   *  silently dropped — the demonstration IS the differentiation; see the
   *  product discussion this shipped alongside. */
  unresolvedImportantCount?: number
  onSynthesisStart?: () => void
  onSynthesisComplete?: () => void
  examinerContext?: string
  /** S2-02: persona relevance weights computed in SessionView — drives CouncilWeightingStrip */
  personaWeights?:   PersonaRelevanceMap | null
  /** S2-05: true when prior session's validation correction was carried into this council */
  hasValidationCorrection?: boolean
  /** S3-01: false while the pre-synthesis tension interstitial is showing — synthesis
   *  fetch waits until this flips true, same pattern as the other readiness gates. */
  interstitialGateOpen?: boolean
  /** O3: Mirror subscription state — gates the auto-surfaced Decision-Maker Observation line */
  mirrorActive?: boolean
  /** Founding Elite cohort offer (see lib/founding.ts) — branches the Mirror
   *  nudge row's copy when !mirrorActive. Not a product tier; this component
   *  never needs to change again once Founding closes (foundingAvailable
   *  just goes false and the nudge quietly becomes a plain Elite nudge). */
  foundingAvailable?: boolean
  /** Bug fix: raw synthesis text already persisted in `messages` for this session
   *  (persona='synthesis'), loaded server-side in app/session/[id]/page.tsx the same
   *  way PersonaPanel's initialContent works. When present, the synthesis is rendered
   *  from this cached text instead of re-streaming a brand-new AI synthesis — previously
   *  navigating back to SessionView (e.g. from the record page) re-ran the full council
   *  synthesis every time, even though all six advisor panels correctly reused their
   *  cached output. Only consulted for the FIRST synthesis (version 0); explicit
   *  re-syntheses (validation correction, examiner update) still regenerate normally. */
  initialContent?: string
  /** P1: current lean-classification snapshot (SessionView's personaLeans),
   *  updated live as pushback replies come in. Used to (a) compute leanShifts
   *  sent to the synthesis API for the Gap #2 weight boost, and (b) capture
   *  into each version snapshot for the What Changed drawer's advisor-moves
   *  diff. Not the same thing as the persisted per-version snapshots below —
   *  this is always "right now". */
  personaLeans?: Record<string, string>
  /** P1: persisted synthesis-version history for this session (verdict/
   *  weights/leans per version) — reload resilience for the What Changed
   *  drawer, same pattern as SessionView's examinerSavedResponses. Only
   *  meaningful for version 0 (SessionView already scopes this to
   *  sessionKey === 0 before passing it down). */
  initialSynthesisVersions?: SynthesisVersionSnapshot[]
}

type State = 'waiting' | 'streaming' | 'done' | 'error'

export default function SynthesisCard({
  sessionId, decisionText, contextText,
  personaResponses, totalPersonas, version,
  registerMode, authToken,
  challengeSlot,
  decisionRequired,
  decisionLocked,
  examinerReady,
  redirectBlocked,
  redirectQuestion,
  onOverrideRedirect,
  notReadyBlocked,
  unresolvedCriticalQs = [],
  onOverrideReadiness,
  unresolvedImportantCount = 0,
  onSynthesisStart,
  onSynthesisComplete,
  examinerContext,
  personaWeights,          // S2-02
  hasValidationCorrection, // S2-05
  interstitialGateOpen = true, // S3-01 — defaults true so it's never a silent regression if unset
  mirrorActive, // O3
  foundingAvailable = false,
  initialContent, // bug fix: cached synthesis text — skips regeneration when present
  personaLeans = {},              // P1
  initialSynthesisVersions = [],  // P1
}: Props) {
  // Bug fix: strip tags out of cached initialContent the same way the streaming
  // loop's final pass does, so a returning visit renders identically to a freshly
  // completed synthesis instead of showing raw <verdict>/<tension> markup.
  const stripSynthesisTags = (raw: string): string =>
    raw
      .replace(/<verdict>[\s\S]*?<\/verdict>\n*/g, '')
      .replace(/<verdict>[\s\S]*/g, '')
      .replace(/<verdict_lean>[\s\S]*?<\/verdict(?:_lean)?>\n*/g, '')
      .replace(/<conditions>[\s\S]*?<\/conditions>\n*/g, '')
      .replace(/<counterfactual>[\s\S]*?<\/counterfactual>\n*/g, '')
      .replace(/<key_question>[\s\S]*?<\/key_question>\n*/g, '')
      .replace(/<(?:verdict_lean|conditions|counterfactual|key_question)>[\s\S]*$/, '') // guard: open tag without close (truncated run)
      .replace(/<action_plan>[\s\S]*?<\/action_plan>\n*/g, '')
      .replace(/<action_plan>[\s\S]*$/, '')          // guard: open tag without close (truncated run)
      .replace(/<confidence_to_act>[\s\S]*?<\/confidence_to_act>\n*/g, '')
      .replace(/<confidence_to_act>[\s\S]*$/, '')     // guard: open tag without close (truncated run)
      .replace(/<\/?tension>/g, '')
      .trimStart()

  const [synthesis,    setSynthesis]   = useState(() => initialContent ? stripSynthesisTags(initialContent) : '')
  const [state,        setState]       = useState<State>(initialContent ? 'done' : 'waiting')
  const [briefText,    setBriefText]   = useState('')
  const [briefState,   setBriefState]  = useState<'idle'|'streaming'|'done'|'error'>('idle')
  const [showBrief,    setShowBrief]   = useState(false)
  // Bug fix ("does the brief auto-update after a pushback?" — it didn't, at
  // all): the brief was generated once from whatever personaResponses looked
  // like at the moment of the click, then never touched again — no matter
  // how many further pushbacks or "Share to All Advisors" updates changed the
  // underlying analysis afterward. Rather than silently regenerating (another
  // AI call the user didn't ask for, mid-review), this tracks the `version`
  // the brief was generated at and surfaces a visible "may be outdated" note
  // with a one-click regenerate once `version` has since moved on — matching
  // how the PDF route now behaves (see app/api/record/[id]/brief/route.ts's
  // briefIsStale check), just made visible here instead of automatic.
  const [briefGeneratedAtVersion, setBriefGeneratedAtVersion] = useState<number | null>(null)
  const briefIsStale = briefState === 'done' && briefGeneratedAtVersion !== null && briefGeneratedAtVersion !== version

  // S2-01: post-synthesis confidence re-rate
  const [confidenceRated,     setConfidenceRated]     = useState(false)
  const [ratedValue,          setRatedValue]          = useState<number | null>(null)

  // S2-02: persona relevance weights — read from X-Persona-Relevance response header,
  // the exact map used in the synthesis directive (not a client-side recomputation).
  const [fetchedWeights, setFetchedWeights] = useState<PersonaRelevanceMap | null>(null)

  // Sprint 1 follow-on — same delivery pattern as fetchedWeights above.
  // reasons: one short plain-English clause per persona explaining its weight
  //   (Feature #4 polish — replaces the old one-size-fits-all footer line).
  const [fetchedReasons, setFetchedReasons] = useState<Record<string, string> | null>(null)

  // worthConfirming: merged Features #1 + #6, "worth confirming" line.
  // Two sources, in priority order:
  //   1. keyQuestion — extracted from the synthesis's own <key_question> tag
  //      (Paragraph 3, "the single most important thing to examine," which
  //      the synthesis prompt already requires to be specific to THIS
  //      decision). This is the primary source — it's written with full
  //      knowledge of all six advisors' reasoning, not computed in isolation.
  //   2. worthConfirmingFallback — the original rule-engine/ontology-based
  //      X-Worth-Confirming header (lib/worth-confirming.ts), computed
  //      BEFORE the council even runs. Kept only as a fallback for the rare
  //      case the model omits <key_question> — its rule-template text reads
  //      noticeably more generic than the synthesis's own paragraph, which
  //      is exactly the "how is this helpful" gap this fallback used to be
  //      the only source for.
  const [keyQuestion, setKeyQuestion] = useState<string | null>(() => {
    if (!initialContent) return null
    const m = initialContent.match(/<key_question>([\s\S]*?)<\/key_question>/)
    return m?.[1]?.trim() ?? null
  })
  const [worthConfirmingFallback, setWorthConfirmingFallback] = useState<string | null>(null)
  const worthConfirming = keyQuestion ?? worthConfirmingFallback

  // Decision Action Plan: 3–4 items, each "**lead phrase** — clause", pipe-separated
  // (same wire format as <conditions>). Parsed once per item into {lead, rest} so the
  // frontend controls the bold styling rather than trusting raw markdown in prose.
  // Falls back to { lead: '', rest: raw } if the model ever omits the ** markers —
  // still renders as a plain line rather than disappearing.
  const parseActionPlan = (raw: string): { lead: string; rest: string }[] =>
    raw.split('|').map(s => s.trim()).filter(Boolean).map(item => {
      const m = item.match(/^\*\*(.+?)\*\*\s*[—-]\s*(.*)$/)
      return m ? { lead: m[1].trim(), rest: m[2].trim() } : { lead: '', rest: item }
    })
  const [actionPlan, setActionPlan] = useState<{ lead: string; rest: string }[]>(() => {
    if (!initialContent) return []
    const m = initialContent.match(/<action_plan>([\s\S]*?)<\/action_plan>/)
    return m?.[1] ? parseActionPlan(m[1]) : []
  })

  // Confidence to Act: single optional execution-risk flag, same {lead, rest}
  // shape and parser as action_plan items — just never more than one, and only
  // present when the model found a real risk distinct from conditions/
  // key_question/action_plan (see prompt rules in lib/personas.ts).
  const [confidenceToAct, setConfidenceToAct] = useState<{ lead: string; rest: string } | null>(() => {
    if (!initialContent) return null
    const m = initialContent.match(/<confidence_to_act>([\s\S]*?)<\/confidence_to_act>/)
    return m?.[1] ? (parseActionPlan(m[1])[0] ?? null) : null
  })

  // S3-07: Observatory mode — opt-in focus overlay, triggered only by an explicit
  // "Focus mode" button (never automatic on TTS start). Dims everything but the
  // synthesis text and locks scroll, no word-level tracking.
  const [focusModeActive, setFocusModeActive] = useState(false)

  // O3: Decision-Maker Observation — auto-fetched once synthesis completes, for
  // Mirror subscribers only. Cached server-side after first generation.
  const [decisionObservation, setDecisionObservation] = useState<string | null>(null)
  const [observationFetched,  setObservationFetched]  = useState(false)

  // S1-03: verdict + tension
  const [verdictText,  setVerdictText]  = useState(() => {
    if (!initialContent) return ''
    const m = initialContent.match(/<verdict>([\s\S]*?)<\/verdict>/)
    return m?.[1]?.trim() ?? ''
  })
  const [tensionText,  setTensionText]  = useState(() => {
    if (!initialContent) return ''
    const m = initialContent.match(/<tension>([\s\S]*?)<\/tension>/)
    return m?.[1]?.trim() ?? ''
  })
  // P2: conditions (optional, only when the verdict is genuinely contingent).
  // NOTE: verdict_lean itself (proceed|wait|mixed) is deliberately NOT held as
  // component state here — it's parsed fresh into the local `finalVerdictLean`
  // const inside each run() below, which is what actually drives the What
  // Changed diff (lib/synthesis-diff.ts) and the persisted version snapshot.
  // A `[verdictLean, setVerdictLean]` state used to exist alongside this but
  // was write-only — nothing in this file ever read it — so it was removed
  // rather than left as dead state for a future change to build on by mistake.
  const [conditions, setConditions] = useState<string[]>(() => {
    if (!initialContent) return []
    const m = initialContent.match(/<conditions>([\s\S]*?)<\/conditions>/)
    return m?.[1] ? m[1].split('|').map(s => s.trim()).filter(Boolean) : []
  })
  // Counterfactual Analysis: optional, at most one, always a single sentence
  // pair — unlike conditions/action_plan there's no pipe-separated list shape
  // here, so this is a plain string rather than an array.
  const [counterfactual, setCounterfactual] = useState<string>(() => {
    if (!initialContent) return ''
    const m = initialContent.match(/<counterfactual>([\s\S]*?)<\/counterfactual>/)
    return m?.[1]?.trim() ?? ''
  })
  // Progressive disclosure (round 12, revised): only the verdict-sensitivity
  // pair — Conditional on / If different — sits behind a toggle (default
  // closed). What to do next (and its nested Before you act) is ALWAYS visible:
  // it answers "what should I do", which is the thing someone reads this card
  // for. breakdownParts feeds the toggle's sub-line so it only ever names
  // sections that exist for this synthesis; hasBreakdown gates the whole row.
  // hasSensitivity requires verdictText because the pair used to render inside
  // the verdict box, which itself only renders when there's a verdict — same
  // condition, same behaviour. Kept open across re-syntheses (pushback) on
  // purpose: someone who opened it wants it open.
  const [breakdownOpen, setBreakdownOpen] = useState(false)
  const hasSensitivity = !!verdictText && (conditions.length > 0 || !!counterfactual)
  const breakdownParts: string[] = [
    ...(hasSensitivity && conditions.length > 0 ? ['conditions'] : []),
    ...(hasSensitivity && !!counterfactual ? ['what would change this'] : []),
  ]
  const hasBreakdown = breakdownParts.length > 0

  const parseModeRef   = useRef<'prose' | 'verdict' | 'tension'>('prose')
  const verdictAccRef  = useRef('')
  const tensionAccRef  = useRef('')
  // Raw accumulated stream text — used by renderProse to locate tension tags
  // without relying on trimmed state strings (avoids whitespace indexOf mismatches).
  // Bug fix: seed with initialContent so renderProse's tension-highlight logic works
  // identically for a cached synthesis as it does for a freshly streamed one.
  const rawAccRef = useRef(initialContent ?? '')

  // Truncates to the first complete sentence — guards against the model putting
  // multiple sentences inside <verdict>. Applied only at render time.
  const firstSentence = (text: string): string => {
    const m = text.match(/^[^.!?]*[.!?]/)
    return m ? m[0].trim() : text.trim()
  }

  // Renders synthesis prose with the tension sentence highlighted inline.
  // During streaming: plain text. After done: splits rawAccRef on <tension> tags
  // directly — avoids the indexOf whitespace-mismatch problem entirely.
  const renderProse = (prose: string, isDone: boolean): React.ReactNode => {
    if (!isDone) return <>{prose}</>
    const raw = rawAccRef.current
    // Strip the verdict block first, then look for tension tags
    const rawNoVerdict = raw
      .replace(/<verdict>[\s\S]*?<\/verdict>\n*/g, '')
      .replace(/<verdict>[\s\S]*/g, '')
      .replace(/<verdict_lean>[\s\S]*?<\/verdict(?:_lean)?>\n*/g, '')
      .replace(/<conditions>[\s\S]*?<\/conditions>\n*/g, '')
      .replace(/<counterfactual>[\s\S]*?<\/counterfactual>\n*/g, '')
      .replace(/<key_question>[\s\S]*?<\/key_question>\n*/g, '')
      .replace(/<(?:verdict_lean|conditions|counterfactual|key_question)>[\s\S]*$/, '') // guard: open tag without close (truncated run)
      .replace(/<action_plan>[\s\S]*?<\/action_plan>\n*/g, '')
      .replace(/<action_plan>[\s\S]*$/, '')          // guard: open tag without close (truncated run)
      .replace(/<confidence_to_act>[\s\S]*?<\/confidence_to_act>\n*/g, '')
      .replace(/<confidence_to_act>[\s\S]*$/, '')     // guard: open tag without close (truncated run)
    const tStart = rawNoVerdict.indexOf('<tension>')
    const tEnd   = rawNoVerdict.indexOf('</tension>')
    if (tStart === -1 || tEnd === -1 || tEnd <= tStart) return <>{prose}</>
    const before  = rawNoVerdict.slice(0, tStart)
    const content = rawNoVerdict.slice(tStart + '<tension>'.length, tEnd)
    const after   = rawNoVerdict.slice(tEnd + '</tension>'.length).trimStart()
    return (
      <>
        {before}
        <span style={{
          background:    'var(--tension-highlight-bg)',
          borderBottom:  '1px solid var(--tension-highlight-border)',
          paddingBottom: 1,
          borderRadius:  2,
        }}>{content}</span>
        {after}
      </>
    )
  }

  // ── TTS ───────────────────────────────────────────────────────────────────
  const { speak, stop, pause, resume, isSpeaking, isPaused, isLoading, activeSpeakerId, rate, setRate, countdown } = useTTSContext()
  const isThisSpeaking = activeSpeakerId === 'synthesis'

  // S2-01: post-synthesis confidence re-rate — fire-and-forget PATCH
  const handleRateConfidence = useCallback(async (value: number) => {
    setConfidenceRated(true)
    setRatedValue(value)
    try {
      await fetch(`/api/session/${sessionId}/confidence`, {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          post_decision_confidence: value,
          device_id: getOrCreateDeviceId(),
        }),
      })
    } catch { /* non-blocking — UI already updated */ }
  }, [sessionId])

  // Bug fix: a cached synthesis is already "complete" from SessionView's point of
  // view (badge, record receipt, contradiction/bias-note fetches, etc. all gate on
  // onSynthesisComplete having fired) — fire it once on mount instead of waiting on
  // a network call that will never arrive because we're not making one.
  const initialContentFiredRef = useRef(false)
  useEffect(() => {
    if (initialContent && !initialContentFiredRef.current) {
      initialContentFiredRef.current = true
      onSynthesisComplete?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const completedCount = Object.keys(personaResponses).length

  // O3: once synthesis completes, auto-fetch the Decision-Maker Observation for
  // Mirror subscribers. Fire-and-forget; failure just means the line doesn't show.
  //
  // Bug fix (2026-08-06): this call had no headers at all — no Authorization,
  // meaning /api/session/[id]/observation/route.ts's createCompletion call
  // (see lib/ai-client.ts) always fell back to Free-tier Mistral routing,
  // even for the Elite/Mirror subscribers this feature is gated to (see the
  // mirrorActive check above). Same class of bug as the persona/synthesis
  // fetches above — see authToken prop doc comment.
  useEffect(() => {
    if (state !== 'done' || !synthesis || !mirrorActive || observationFetched) return
    setObservationFetched(true)
    fetch(`/api/session/${sessionId}/observation`, {
      method:  'POST',
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
    })
      .then(r => r.json())
      .then(data => setDecisionObservation(data.observation ?? null))
      .catch(() => setDecisionObservation(null))
  }, [state, synthesis, mirrorActive, observationFetched, sessionId, authToken])

  // S3-07: lock page scroll while Observatory mode is open, and allow Escape to exit
  useEffect(() => {
    if (!focusModeActive) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFocusModeActive(false) }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [focusModeActive])
  const allDone        = completedCount >= totalPersonas
  const abortRef       = useRef<AbortController | null>(null)
  const briefAbortRef  = useRef<AbortController | null>(null)
  const responsesRef   = useRef(personaResponses)
  const decisionRef    = useRef(decisionText)
  const contextRef     = useRef(contextText)
  const sessionIdRef   = useRef(sessionId)
  const registerRef    = useRef(registerMode)
  const examinerContextRef = useRef(examinerContext)
  // P1: What Changed drawer state — one snapshot per completed synthesis version.
  const [versionHistory, setVersionHistory] = useState<SynthesisVersionSnapshot[]>(initialSynthesisVersions)
  const versionHistoryRef = useRef(versionHistory)
  // prop `version` (this mount's regeneration counter) → persisted snapshot number
  const snapshotNumberRef = useRef<Map<number, number>>(new Map())
  const personaLeansRef = useRef(personaLeans)

  useEffect(() => { responsesRef.current       = personaResponses }, [personaResponses])
  useEffect(() => { examinerContextRef.current = examinerContext  }, [examinerContext])
  useEffect(() => { personaLeansRef.current     = personaLeans     }, [personaLeans])
  useEffect(() => { versionHistoryRef.current   = versionHistory   }, [versionHistory])

  useEffect(() => { decisionRef.current  = decisionText  }, [decisionText])
  useEffect(() => { contextRef.current   = contextText   }, [contextText])
  useEffect(() => { sessionIdRef.current = sessionId     }, [sessionId])
  useEffect(() => { registerRef.current  = registerMode  }, [registerMode])

  // Fire synthesis — gated on examinerReady AND not redirectBlocked (Sprint 11b)
  // S3-01: also gated on interstitialGateOpen — holds for the brief tension-interstitial
  // beat once all advisors finish, before the actual synthesis fetch begins.
  useEffect(() => {
    if (!allDone || !examinerReady || redirectBlocked || !interstitialGateOpen) return   // Sprint 11b: redirectBlocked blocks synthesis permanently
    // Bug fix: version 0 is the initial synthesis. If we already loaded a persisted
    // synthesis for this session (e.g. user navigated back to SessionView from the
    // record page), skip re-running it — the six persona panels already do this via
    // their own initialContent prop; synthesis was the one place still re-firing a
    // brand-new AI call (and inserting a duplicate row into `messages`) every time.
    // Explicit re-syntheses (validation correction, examiner follow-up) bump version
    // past 0 and are intentionally NOT skipped — those must regenerate for real.
    if (version === 0 && initialContent) return
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setSynthesis('')
    setState('streaming')
    onSynthesisStart?.()
    setBriefText('')
    setBriefState('idle')
    setShowBrief(false)
    // Reset verdict/tension accumulators on each new synthesis run
    setVerdictText('')
    setTensionText('')
    // BUGFIX: keyQuestion ("Worth confirming") was never reset here, only
    // conditionally overwritten at the end IF this run's <key_question> tag
    // was found (see final extraction pass below). On a re-synthesis where
    // the model's output happened to omit that tag, the UI kept showing the
    // PREVIOUS version's "Worth confirming" text while the synthesis prose
    // above it correctly moved on — looking like only synthesis updated.
    // Resetting to null here means a missing tag now correctly falls back to
    // worthConfirmingFallback (the deterministic rule-engine text) instead of
    // stale content. conditions doesn't need this — it's already always
    // overwritten unconditionally at the end, even to [].
    setKeyQuestion(null)
    setActionPlan([])
    setConfidenceToAct(null)
    parseModeRef.current  = 'prose'
    verdictAccRef.current = ''
    tensionAccRef.current = ''
    rawAccRef.current     = ''

    const run = async () => {
      const latest = responsesRef.current
      // ROOT CAUSE FIX ("Disagree / follow-up doesn't update the synthesis"): this used to be
      // `v.slice(0, 800)` per advisor. An advisor's stored content is [original analysis] +
      // [pushbacks] + [updates]; the original alone is longer than 800 characters, so every
      // challenge and every reassessment was cut off before the model ever saw it — synthesis
      // re-ran on identical input. buildAdvisorBlock keeps each advisor's position / real cost /
      // lean, a slice of the original, and — with priority — all later exchanges plus the
      // advisor's CURRENT lean (lib/synthesis-input.ts).
      const personaBlock = buildAdvisorBlock(latest, personaLeansRef.current as Record<string, string>)
      const ctx = contextRef.current ? `\nCONTEXT:\n${contextRef.current}\n` : ''
      // C0 (JTBD intent) + rule answers from Examiner — lifted out as framing block
      // so synthesis reasons from the user's stated intent, not assumed goals
      const examinerBlock = examinerContextRef.current
        ? `\n\nUSER STATED INTENT & EXAMINER CONTEXT (captured before the Council ran):\n${examinerContextRef.current}\n`
        : ''
      const msg = `DECISION: ${decisionRef.current}${ctx}${examinerBlock}\n\nADVISOR RESPONSES:\n\n${personaBlock}\n\nNow produce the council synthesis.`

      // P1 (Gap #2 fix): diff current leans against the PREVIOUS synthesis
      // version's lean snapshot (not the very first response ever) — this is
      // what makes "shifted position" mean "just now", not "at some point".
      // Empty on the very first synthesis (nothing to diff against yet).
      const previousVersionSnapshot = versionHistoryRef.current[versionHistoryRef.current.length - 1]
      const leanShifts: Record<string, { from: string; to: string }> = {}
      if (previousVersionSnapshot) {
        for (const [key, currentLean] of Object.entries(personaLeansRef.current)) {
          const previousLean = previousVersionSnapshot.leans[key]
          if (previousLean && currentLean && previousLean !== currentLean) {
            leanShifts[key] = { from: previousLean, to: currentLean }
          }
        }
      }

      let resolvedWeights: PersonaRelevanceMap | null = null

      try {
        const res = await fetch('/api/persona', {
          method: 'POST', signal: ctrl.signal,
          headers: {
            'Content-Type': 'application/json',
            // Bug fix (Aug 2026): synthesis fetch was missing the Authorization
            // header entirely — see authToken prop doc comment above.
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({
            sessionId:      sessionIdRef.current,
            personaKey:     'synthesis',
            messages:       [{ role: 'user', content: msg }],
            decisionText:   decisionRef.current,
            contextText:    contextRef.current,
            rawMessages:    true,
            // Sprint D3: pass resubmitAlertId if user came via "Bring it back →" in Mirror.
            // localStorage is the bridge — AvoidanceAlertCard sets it before navigating.
            // Read + clear here so it only fires once per resubmission.
            resubmitAlertId: (() => {
              try {
                const id = localStorage.getItem('quorum_resubmit_alert')
                if (id) localStorage.removeItem('quorum_resubmit_alert')
                return id ?? undefined
              } catch { return undefined }
            })(),
            // P1 (Gap #2 fix): only send when non-empty — keeps the request
            // body identical to today's for the very first synthesis.
            leanShifts: Object.keys(leanShifts).length > 0 ? leanShifts : undefined,
          }),
        })
        if (!res.ok || !res.body) { setState('error'); return }
        // S2-02: capture the exact relevance map used in this synthesis run
        const relevanceHeader = res.headers.get('X-Persona-Relevance')
        if (relevanceHeader) {
          try {
            resolvedWeights = JSON.parse(relevanceHeader)
            setFetchedWeights(resolvedWeights)
          } catch { /* non-blocking */ }
        }
        // Sprint 1 follow-on — same non-blocking read pattern as above.
        // HOTFIX: server now sends this encodeURIComponent'd (see route.ts
        // for why) — decode before parsing, matching X-Worth-Confirming's
        // existing pattern below.
        const reasonsHeader = res.headers.get('X-Persona-Relevance-Reasons')
        if (reasonsHeader) {
          try { setFetchedReasons(JSON.parse(decodeURIComponent(reasonsHeader))) } catch { /* non-blocking */ }
        }
        const worthConfirmingHeader = res.headers.get('X-Worth-Confirming')
        if (worthConfirmingHeader) {
          try { setWorthConfirmingFallback(decodeURIComponent(worthConfirmingHeader)) } catch { /* non-blocking */ }
        }
        const reader = res.body.getReader()
        const dec    = new TextDecoder()
        let acc = ''
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (ctrl.signal.aborted) return
          const chunk = dec.decode(value, { stream: true })
          acc += chunk
          rawAccRef.current = acc   // keep ref in sync for renderProse
          // S1-03: tag parser — processes NEW chunk only, accumulates via refs.
          // Verdict → extracted OUT of prose, shown in gold box above.
          // Tension → content STAYS in prose (tags stripped); highlighted inline after done.
          {
            let remaining = chunk
            let mode    = parseModeRef.current
            let verdict = verdictAccRef.current
            let tension = tensionAccRef.current

            while (remaining.length > 0) {
              if (mode === 'prose') {
                const vIdx = remaining.indexOf('<verdict>')
                const tIdx = remaining.indexOf('<tension>')
                if (vIdx !== -1 && (tIdx === -1 || vIdx < tIdx)) {
                  remaining = remaining.slice(vIdx + '<verdict>'.length)
                  mode      = 'verdict'
                } else if (tIdx !== -1) {
                  remaining = remaining.slice(tIdx + '<tension>'.length)
                  mode      = 'tension'
                } else {
                  remaining = ''
                }
              } else if (mode === 'verdict') {
                const end = remaining.indexOf('</verdict>')
                if (end !== -1) {
                  verdict  += remaining.slice(0, end)
                  remaining = remaining.slice(end + '</verdict>'.length)
                  mode      = 'prose'
                } else {
                  verdict  += remaining
                  remaining = ''
                }
              } else {
                const end = remaining.indexOf('</tension>')
                if (end !== -1) {
                  tension  += remaining.slice(0, end)
                  remaining = remaining.slice(end + '</tension>'.length)
                  mode      = 'prose'
                } else {
                  tension  += remaining
                  remaining = ''
                }
              }
            }

            parseModeRef.current  = mode
            verdictAccRef.current = verdict
            tensionAccRef.current = tension
            if (verdict) setVerdictText(verdict)
            if (tension) setTensionText(tension.trim())
          }
          // Display prose:
          // • Complete verdict block → stripped (shown in gold box above prose)
          // • Partial open verdict at stream edge → stripped (closes on next chunk)
          // • Tension tags → stripped; tension TEXT stays inline for highlight after done
          setSynthesis(
            acc
              .replace(/<verdict>[\s\S]*?<\/verdict>\n*/g, '')
              .replace(/<verdict>[\s\S]*/g, '')
              .replace(/<verdict_lean>[\s\S]*?<\/verdict(?:_lean)?>\n*/g, '')
              .replace(/<conditions>[\s\S]*?<\/conditions>\n*/g, '')
              .replace(/<counterfactual>[\s\S]*?<\/counterfactual>\n*/g, '')
              .replace(/<key_question>[\s\S]*?<\/key_question>\n*/g, '')
              .replace(/<(?:verdict_lean|conditions|counterfactual|key_question)>[\s\S]*$/, '') // guard: open tag without close (truncated run)
              .replace(/<action_plan>[\s\S]*?<\/action_plan>\n*/g, '')
              .replace(/<action_plan>[\s\S]*$/, '')          // guard: open tag without close (truncated run)
              .replace(/<confidence_to_act>[\s\S]*?<\/confidence_to_act>\n*/g, '')
              .replace(/<confidence_to_act>[\s\S]*$/, '')     // guard: open tag without close (truncated run)
              .replace(/<\/?tension>/g, '')
          )
        }
        // Final extraction pass — guarantees verdict and tension are captured even
        // if a chunk boundary left the per-chunk parser in an open state (e.g. stream
        // ended with parseModeRef === 'verdict' and no closing tag arrived).
        const finalAcc = acc
        const fv  = finalAcc.match(/<verdict>([\s\S]*?)<\/verdict>/)
        const ft  = finalAcc.match(/<tension>([\s\S]*?)<\/tension>/)
        // P2: same "final extraction pass" guarantee for the two new tags.
        const fvl = finalAcc.match(/<verdict_lean>([\s\S]*?)<\/verdict(?:_lean)?>/)
        const fc  = finalAcc.match(/<conditions>([\s\S]*?)<\/conditions>/)
        // Same final-pass guarantee — optional tag, at most one, no pipe-split
        // needed (unlike conditions/action_plan, it's never a list).
        const fcf = finalAcc.match(/<counterfactual>([\s\S]*?)<\/counterfactual>/)
        // Sprint 1 follow-on: same guarantee for key_question — the primary
        // source for the worth-confirming line (see state declaration above).
        const fkq = finalAcc.match(/<key_question>([\s\S]*?)<\/key_question>/)
        // Same final-pass guarantee for the action plan — parsed once the full
        // stream is in, never incrementally (it can only render once complete).
        const fap = finalAcc.match(/<action_plan>([\s\S]*?)<\/action_plan>/)
        // Same final-pass guarantee — optional tag, so absence is expected and fine.
        const fca = finalAcc.match(/<confidence_to_act>([\s\S]*?)<\/confidence_to_act>/)
        if (fv?.[1]?.trim()) setVerdictText(fv[1].trim())
        if (ft?.[1]?.trim()) setTensionText(ft[1].trim())
        const finalVerdictLean = fvl?.[1]?.trim().toLowerCase() ?? ''
        const finalConditions  = fc?.[1] ? fc[1].split('|').map(s => s.trim()).filter(Boolean) : []
        setConditions(finalConditions)
        setCounterfactual(fcf?.[1]?.trim() ?? '')
        if (fkq?.[1]?.trim()) setKeyQuestion(fkq[1].trim())
        if (fap?.[1]?.trim()) setActionPlan(parseActionPlan(fap[1]))
        setConfidenceToAct(fca?.[1]?.trim() ? (parseActionPlan(fca[1])[0] ?? null) : null)
        // One final setSynthesis so the prose is fully clean regardless of
        // whether the last setSynthesis inside the loop was on a partial chunk.
        setSynthesis(
          finalAcc
            .replace(/<verdict>[\s\S]*?<\/verdict>\n*/g, '')
            .replace(/<verdict>[\s\S]*/g, '')
            .replace(/<verdict_lean>[\s\S]*?<\/verdict(?:_lean)?>\n*/g, '')
            .replace(/<conditions>[\s\S]*?<\/conditions>\n*/g, '')
            .replace(/<counterfactual>[\s\S]*?<\/counterfactual>\n*/g, '')
            .replace(/<key_question>[\s\S]*?<\/key_question>\n*/g, '')
            .replace(/<(?:verdict_lean|conditions|counterfactual|key_question)>[\s\S]*$/, '') // guard: open tag without close (truncated run)
            .replace(/<action_plan>[\s\S]*?<\/action_plan>\n*/g, '')
            .replace(/<action_plan>[\s\S]*$/, '')          // guard: open tag without close (truncated run)
            .replace(/<confidence_to_act>[\s\S]*?<\/confidence_to_act>\n*/g, '')
            .replace(/<confidence_to_act>[\s\S]*$/, '')     // guard: open tag without close (truncated run)
            .replace(/<\/?tension>/g, '')
            .trimStart()
        )
        // Defensive reset: the per-chunk parser may have ended stuck on
        // 'verdict' if a chunk boundary split the </verdict> close tag (see
        // cursor-glyph fix above). Nothing downstream depends on parseModeRef
        // once streaming is done, but resetting it here means the ref never
        // carries a stale 'verdict' value forward — belt-and-suspenders
        // alongside the state === 'streaming' gate on the cursor render.
        parseModeRef.current = 'prose'
        setState('done')
        onSynthesisComplete?.()

        // P1: capture this version's snapshot for the What Changed drawer.
        // Uses the verdict just parsed above (falls back to whatever was
        // accumulated via the per-chunk parser, same as the state setters
        // right above) and the weights resolved from THIS response's header
        // (resolvedWeights, a local var — reading fetchedWeights state here
        // would be stale within this same closure).
        const snapshotVerdict = fv?.[1]?.trim() || verdictAccRef.current || ''
        // ROOT CAUSE FIX ("version stuck at V2"): `version` is SessionView's in-memory counter and
        // restarts at 0 on every mount (reload, or back-navigation from the record page), but the
        // synthesis_versions table already holds v0..vN from earlier visits. The next run after a
        // remount therefore reused number 1 and the upsert (and the filter below) OVERWROTE the
        // existing v1 — history never grew past two entries. Number new snapshots against what
        // is actually persisted; the same prop-version always maps to the same number so a retry
        // of one run still upserts rather than minting a phantom version.
        const snapshotVersion = (() => {
          const known = snapshotNumberRef.current.get(version)
          if (known !== undefined) return known
          const maxExisting = versionHistoryRef.current.reduce((m, v) => Math.max(m, v.version), -1)
          const n = version > maxExisting ? version : maxExisting + 1
          snapshotNumberRef.current.set(version, n)
          return n
        })()
        const snapshot: SynthesisVersionSnapshot = {
          version: snapshotVersion,
          verdictText: snapshotVerdict,
          // P1 fix: verdictLean (proceed|wait|mixed) drives the "did the verdict
          // actually change" comparison in the diff — verdictText alone was
          // flagging every re-synthesis as "changed" even when the model just
          // reworded the same underlying recommendation, since it's free-form
          // prose and near-never identical word-for-word between runs.
          verdictLean: finalVerdictLean,
          weights:     resolvedWeights ?? {},
          leans:       personaLeansRef.current,
        }
        setVersionHistory(prev => [...prev.filter(v => v.version !== snapshotVersion), snapshot].sort((a, b) => a.version - b.version))
        fetch(`/api/session/${sessionIdRef.current}/synthesis-version`, {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify(snapshot),
        }).catch(() => { /* non-blocking — drawer still works for this live session */ })
      } catch (e: unknown) {
        if (e instanceof Error && e.name === 'AbortError') return
        setState('error')
      }
    }
    run()
    return () => { ctrl.abort() }
  }, [allDone, examinerReady, redirectBlocked, interstitialGateOpen, version, initialContent]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleGenerateBrief = async () => {
    briefAbortRef.current?.abort()
    const ctrl = new AbortController()
    briefAbortRef.current = ctrl
    setBriefText('')
    setBriefState('streaming')
    setShowBrief(true)
    setBriefGeneratedAtVersion(version)

    const latest = responsesRef.current
    const personaBlock = Object.entries(latest)
      .map(([k, v]) => `[${k.toUpperCase().replace(/_/g, ' ')}]\n${v.slice(0, 800)}`)
      .join('\n\n---\n\n')
    const ctx = contextRef.current ? `\nCONTEXT:\n${contextRef.current}\n` : ''
    const msg = `DECISION: ${decisionRef.current}${ctx}\n\nADVISOR RESPONSES:\n\n${personaBlock}\n\nNow produce the Decision Brief.`

    try {
      const res = await fetch('/api/persona', {
        method: 'POST', signal: ctrl.signal,
        headers: {
          'Content-Type': 'application/json',
          // Bug fix (Aug 2026): decision_brief fetch also lacked the token.
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ sessionId: sessionIdRef.current, personaKey: 'decision_brief', messages: [{ role: 'user', content: msg }], decisionText: decisionRef.current, contextText: contextRef.current, rawMessages: true }),
      })
      if (!res.ok || !res.body) { setBriefState('error'); return }
      const reader = res.body.getReader()
      const dec    = new TextDecoder()
      let acc = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (ctrl.signal.aborted) return
        acc += dec.decode(value, { stream: true })
        setBriefText(acc)
      }
      setBriefState('done')
    } catch (e: unknown) {
      if (e instanceof Error && e.name === 'AbortError') return
      setBriefState('error')
    }
  }

  // ── PR4: NOT_READY blocked card — early return ────────────────────────────
  // Distinct copy from redirectBlocked below: personas never ran here (see
  // SessionView's canStream gate), so there's nothing "provisional" to point
  // to yet — this is genuinely earlier in the pipeline than a REDIRECT block.
  if (notReadyBlocked) {
    return (
      <div style={{
        gridColumn: '1 / -1',
        background: 'var(--bg-card)',
        border: '1px solid rgba(201,168,76,0.35)',
        borderRadius: 14,
        marginBottom: 4,
        overflow: 'hidden',
      }}>
        <div style={{
          padding: '14px 20px 12px',
          borderBottom: '1px solid var(--border-dim)',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          background: 'rgba(201,168,76,0.07)',
          borderRadius: '13px 13px 0 0',
        }}>
          <div style={{ width: 30, height: 30, borderRadius: 8, background: 'rgba(201,168,76,0.12)', border: '1px solid rgba(201,168,76,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--gold)', flexShrink: 0 }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
          </div>
          <div>
            <p style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 600, color: 'var(--gold)', lineHeight: 1.2, letterSpacing: '0.01em', margin: 0 }}>
              Not ready to call
            </p>
            <p style={{ fontSize: 11, color: 'var(--synthesis-text-sub)', marginTop: 1 }}>
              The Council hasn't started yet
            </p>
          </div>
        </div>
        <div style={{ padding: '22px 24px 26px' }}>
          <p style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-2)', lineHeight: 1.8, margin: '0 0 14px' }}>
            This reads as more than a data question — the Council would be guessing at something you actually know.
          </p>

          {unresolvedCriticalQs.length > 0 && (
            <>
              <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-4)', letterSpacing: '0.07em', textTransform: 'uppercase', margin: '0 0 10px' }}>
                {unresolvedCriticalQs.length === 1 ? 'Answer this first' : 'Answer these first'}
              </p>
              {unresolvedCriticalQs.map((qText, i) => (
                <div key={i} style={{
                  padding: '16px 20px',
                  borderRadius: 10,
                  border: '1px solid rgba(201,168,76,0.35)',
                  background: 'rgba(201,168,76,0.07)',
                  margin: '0 0 10px',
                }}>
                  <p style={{ fontSize: 14.5, fontWeight: 500, color: 'var(--text-1)', lineHeight: 1.75, margin: 0 }}>
                    {qText}
                  </p>
                </div>
              ))}
            </>
          )}

          <p style={{ fontSize: 12.5, color: 'var(--text-4)', lineHeight: 1.7, margin: '18px 0 0' }}>
            Use <strong style={{ color: 'var(--text-3)' }}>Reanalyze</strong> once you can answer this, and the Council will run in full.
          </p>

          {onOverrideReadiness && (
            <div style={{ borderTop: '1px solid var(--border-dim)', paddingTop: 16, marginTop: 16, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <button
                onClick={onOverrideReadiness}
                style={{
                  padding: '8px 18px', borderRadius: 8,
                  border: '1px solid var(--border-mid)',
                  background: 'var(--overlay-bg)',
                  color: 'var(--text-3)', fontSize: 12, fontWeight: 500,
                  cursor: 'pointer', fontFamily: 'inherit', letterSpacing: '0.01em',
                  transition: 'all 0.15s',
                }}
                onMouseEnter={e => {
                  (e.currentTarget as HTMLButtonElement).style.background = 'var(--overlay-bg-hover)'
                  ;(e.currentTarget as HTMLButtonElement).style.color = 'var(--text-2)'
                }}
                onMouseLeave={e => {
                  (e.currentTarget as HTMLButtonElement).style.background = 'var(--overlay-bg)'
                  ;(e.currentTarget as HTMLButtonElement).style.color = 'var(--text-3)'
                }}
              >
                I don't have that — ask the Council anyway
              </button>
              <p style={{ fontSize: 11, color: 'var(--text-4)', margin: 0 }}>
                The Council will proceed, but this gap won't be resolved for it.
              </p>
            </div>
          )}
        </div>
      </div>
    )
  }

  // ── Sprint 11b: REDIRECT blocked card — early return ─────────────────────
  if (redirectBlocked) {
    return (
      <div style={{
        gridColumn: '1 / -1',
        background: 'var(--bg-card)',
        border: '1px solid rgba(201,168,76,0.35)',
        borderRadius: 14,
        marginBottom: 4,
        overflow: 'hidden',
      }}>
        {/* Header */}
        <div style={{
          padding: '14px 20px 12px',
          borderBottom: '1px solid var(--border-dim)',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          background: 'rgba(201,168,76,0.07)',
          borderRadius: '13px 13px 0 0',
        }}>
          <div style={{ width: 30, height: 30, borderRadius: 8, background: 'rgba(201,168,76,0.12)', border: '1px solid rgba(201,168,76,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--gold)', flexShrink: 0 }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
              <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
          </div>
          <div>
            <p style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 600, color: 'var(--gold)', lineHeight: 1.2, letterSpacing: '0.01em', margin: 0 }}>
              Council Synthesis
            </p>
            <p style={{ fontSize: 11, color: 'var(--synthesis-text-sub)', marginTop: 1 }}>
              Blocked — upstream decision unresolved
            </p>
          </div>
        </div>
        {/* Body */}
        <div style={{ padding: '22px 24px 26px' }}>

          {/* The specific question to resolve — shown prominently when available */}
          {redirectQuestion ? (
            <>
              <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-4)', letterSpacing: '0.07em', textTransform: 'uppercase', margin: '0 0 10px' }}>
                Resolve this before returning
              </p>
              {/* Question callout box */}
              <div style={{
                padding: '16px 20px',
                borderRadius: 10,
                border: '1px solid rgba(201,168,76,0.35)',
                background: 'rgba(201,168,76,0.07)',
                margin: '0 0 18px',
              }}>
                <p style={{ fontSize: 14.5, fontWeight: 500, color: 'var(--text-1)', lineHeight: 1.75, margin: 0 }}>
                  {redirectQuestion}
                </p>
              </div>
              <p style={{ fontSize: 13, color: 'var(--text-3)', lineHeight: 1.75, margin: '0 0 16px' }}>
                Any synthesis produced now would shift once this is resolved. The Council's individual
                perspectives are visible below — treat them as provisional context, not a final read.
              </p>
            </>
          ) : (
            <>
              <p style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-2)', lineHeight: 1.8, margin: '0 0 14px' }}>
                Synthesis cannot run on this decision yet.
              </p>
              <p style={{ fontSize: 13.5, color: 'var(--text-3)', lineHeight: 1.8, margin: '0 0 16px' }}>
                There is a prior question that must be resolved first — any synthesis produced now
                would shift once that upstream decision becomes clear. The Council's individual
                perspectives are visible below and remain useful as context.
              </p>
            </>
          )}

          <p style={{ fontSize: 12.5, color: 'var(--text-4)', lineHeight: 1.7, margin: '0 0 18px' }}>
            When the upstream question is resolved, return to Quorum and use{' '}
            <strong style={{ color: 'var(--text-3)' }}>Reanalyze</strong> to run a fresh session.
            Synthesis will run at that point.
          </p>

          {/* Override option — escape hatch when R1 misfired */}
          {onOverrideRedirect && (
            <div style={{ borderTop: '1px solid var(--border-dim)', paddingTop: 16, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <button
                onClick={onOverrideRedirect}
                style={{
                  padding: '8px 18px', borderRadius: 8,
                  border: '1px solid var(--border-mid)',
                  background: 'var(--overlay-bg)',
                  color: 'var(--text-3)', fontSize: 12, fontWeight: 500,
                  cursor: 'pointer', fontFamily: 'inherit', letterSpacing: '0.01em',
                  transition: 'all 0.15s',
                }}
                onMouseEnter={e => {
                  (e.currentTarget as HTMLButtonElement).style.background = 'var(--overlay-bg-hover)'
                  ;(e.currentTarget as HTMLButtonElement).style.color = 'var(--text-2)'
                }}
                onMouseLeave={e => {
                  (e.currentTarget as HTMLButtonElement).style.background = 'var(--overlay-bg)'
                  ;(e.currentTarget as HTMLButtonElement).style.color = 'var(--text-3)'
                }}
              >
                This doesn't apply — continue to Council
              </button>
              <p style={{ fontSize: 11, color: 'var(--text-4)', margin: 0 }}>
                If the block doesn't fit your situation, proceed and synthesis will run.
              </p>
            </div>
          )}
        </div>
      </div>
    )
  }

  // ── Normal synthesis card ─────────────────────────────────────────────────
  const isRecalibrating = state === 'streaming' && version > 0

  return (
    <div style={{
      gridColumn: '1 / -1',
      background: 'var(--bg-card)',
      border: `1px solid ${state === 'done' ? 'var(--green-border)' : state === 'streaming' ? 'var(--gold-dim)' : 'var(--border-dim)'}`,
      borderRadius: 14, marginBottom: 4, overflow: 'hidden', transition: 'border-color 0.3s',
    }}>
      {/* Header */}
      <div className="synth-header" style={{ padding: '14px 20px 12px', borderBottom: '1px solid var(--synthesis-border-sub)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 10, background: state === 'done' ? 'var(--synthesis-done)' : state === 'streaming' ? 'var(--synthesis-streaming)' : 'var(--synthesis-waiting)', borderRadius: '13px 13px 0 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 30, height: 30, borderRadius: 8, background: 'rgba(201,168,76,0.12)', border: '1px solid rgba(201,168,76,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--gold)', flexShrink: 0 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3v18M3 9l9-6 9 6M5 12l-2 5h4L5 12zM19 12l-2 5h4l-2-5zM3 21h18"/>
            </svg>
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
              <p style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 600, color: 'var(--gold)', lineHeight: 1.2, letterSpacing: '0.01em', margin: 0 }}>Council Synthesis</p>
              {registerMode && (
                <span style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                  fontSize: 10,
                  color: registerMode === 'clarification' ? 'var(--green-text)' : 'var(--gold)',
                  fontWeight: 600, letterSpacing: '0.04em', opacity: 0.85,
                }}>
                  ·
                  {registerMode === 'clarification' ? (
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>
                    </svg>
                  ) : (
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="9"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>
                    </svg>
                  )}
                  {registerMode === 'clarification' ? 'Values & Clarity' : 'Challenge'}
                </span>
              )}
            </div>
            <p style={{ fontSize: 11, color: 'var(--synthesis-text-sub)', marginTop: 0 }}>
              {state === 'waiting' && !allDone ? `Waiting for advisors — ${completedCount} of ${totalPersonas} complete`
                : state === 'waiting' && allDone && !examinerReady ? 'Answer the questions to unlock synthesis'
                : state === 'waiting' && allDone && examinerReady && !interstitialGateOpen ? 'Weighing the Council\u2019s tension…'
                : state === 'streaming' && isRecalibrating ? 'Recalibrating after pushback…'
                : state === 'streaming' ? 'Writing the Council\'s conclusion…'
                : 'What the council collectively surfaced'}
            </p>
            {/* S2-05: passive signal — shown when prior correction was carried into this council */}
            {hasValidationCorrection && (
              <p style={{
                fontSize:   10.5,
                color:      'var(--gold)',
                marginTop:  3,
                display:    'flex',
                alignItems: 'center',
                gap:        5,
                lineHeight: 1.3,
              }}>
                <span style={{
                  width: 5, height: 5, borderRadius: '50%',
                  background: 'var(--gold)', display: 'inline-block', flexShrink: 0,
                }} />
                Your correction from your last session was shared with this Council.
              </p>
            )}
            {/* PR5: passive signal — proceeding despite an unresolved 'important'
                question, carried into synthesis as an open condition rather than
                silently dropped. Shown only once synthesis has actually finished,
                so it reads as a fact about the verdict just given, not a caveat
                before anything has happened. */}
            {state === 'done' && unresolvedImportantCount > 0 && (
              <p style={{
                fontSize:   10.5,
                color:      'var(--text-4)',
                marginTop:  3,
                display:    'flex',
                alignItems: 'center',
                gap:        5,
                lineHeight: 1.3,
              }}>
                <span style={{
                  width: 5, height: 5, borderRadius: '50%',
                  background: 'var(--text-4)', display: 'inline-block', flexShrink: 0,
                }} />
                Proceeded with {unresolvedImportantCount === 1 ? 'one open question' : `${unresolvedImportantCount} open questions`} the Council couldn't resolve — carried forward, not dropped.
              </p>
            )}
          </div>
        </div>

        <div className="synth-header-actions" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {/* ── Read aloud / Pause / Resume — Sprint 25 ── */}
          {state === 'done' && synthesis && (
            <>
              <button
                onClick={() => {
                  if (isThisSpeaking && isPaused) { resume(); return }
                  if (isThisSpeaking) { pause(); return }
                  speak(synthesis, 'synthesis')
                }}
                title={isThisSpeaking && isPaused ? 'Resume' : isThisSpeaking ? 'Pause' : 'Read aloud'}
                style={{
                  display:       'flex',
                  alignItems:    'center',
                  gap:           5,
                  padding:       '5px 11px',
                  borderRadius:  6,
                  border:        isThisSpeaking
                                   ? '1px solid var(--gold-dim)'
                                   : '1px solid var(--synthesis-btn-border)',
                  background:    isThisSpeaking
                                   ? 'rgba(201,168,76,0.12)'
                                   : 'transparent',
                  color:         isThisSpeaking
                                   ? 'var(--gold)'
                                   : 'var(--synthesis-btn-text)',
                  fontSize:      11.5,
                  fontWeight:    500,
                  cursor:        'pointer',
                  fontFamily:    'inherit',
                  transition:    'all 0.18s',
                  letterSpacing: '0.01em',
                }}
              >
                {isThisSpeaking && isLoading ? (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
                    style={{ animation: 'spin 0.9s linear infinite' }}>
                    <path d="M21 12a9 9 0 1 1-6.22-8.56"/>
                  </svg>
                ) : isThisSpeaking && isPaused ? (
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="5 3 19 12 5 21 5 3"/>
                  </svg>
                ) : isThisSpeaking ? (
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="5" y="4" width="4" height="16" rx="1"/><rect x="15" y="4" width="4" height="16" rx="1"/>
                  </svg>
                ) : (
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="5 3 19 12 5 21 5 3"/>
                  </svg>
                )}
                <span>
                  {isThisSpeaking && isLoading
                    ? (countdown !== null && countdown > 0 ? `~${countdown}s` : 'Starting…')
                    : isThisSpeaking && isPaused
                    ? 'Resume'
                    : isThisSpeaking
                    ? 'Pause'
                    : 'Read aloud'}
                </span>
              </button>

              {isThisSpeaking && (
                <button
                  onClick={() => stop()}
                  title="Stop"
                  style={{
                    display: 'flex', alignItems: 'center', gap: 4,
                    padding: '5px 9px', borderRadius: 6,
                    border: '1px solid var(--synthesis-btn-border)',
                    background: 'transparent',
                    color: 'var(--synthesis-btn-text)',
                    fontSize: 11.5, fontWeight: 500, cursor: 'pointer',
                    fontFamily: 'inherit', transition: 'all 0.18s',
                  }}
                >
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="4" y="4" width="16" height="16" rx="2"/>
                  </svg>
                  Stop
                </button>
              )}
            </>
          )}


          {/* ── Pace — Sprint 23b ── */}
          {state === 'done' && (
            <button
              onClick={() => {
                const rates = [1, 1.5, 2]
                const next = rates[(rates.indexOf(rate) + 1) % rates.length]
                setRate(next)
              }}
              title="Playback speed"
              style={{
                display:       'flex',
                alignItems:    'center',
                padding:       '5px 9px',
                borderRadius:  6,
                border:        rate !== 1
                                 ? '1px solid var(--gold-dim)'
                                 : '1px solid var(--synthesis-btn-border)',
                background:    rate !== 1
                                 ? 'rgba(201,168,76,0.10)'
                                 : 'transparent',
                color:         rate !== 1
                                 ? 'var(--gold)'
                                 : 'var(--synthesis-btn-text)',
                fontSize:      11,
                fontWeight:    600,
                cursor:        'pointer',
                fontFamily:    'inherit',
                transition:    'all 0.18s',
                letterSpacing: '0.02em',
                whiteSpace:    'nowrap',
              }}
            >
              {rate === 1 ? '1×' : rate === 1.5 ? '1.5×' : '2×'}
            </button>
          )}

          {/* ── S3-07: Focus mode (Observatory) — opt-in, never automatic ── */}
          {state === 'done' && synthesis && (
            <button
              onClick={() => {
                setFocusModeActive(true)
                if (!isThisSpeaking) speak(synthesis, 'synthesis')
              }}
              title="Focus mode — dims the page and enlarges the synthesis"
              style={{
                display:       'flex',
                alignItems:    'center',
                gap:           5,
                padding:       '5px 11px',
                borderRadius:  6,
                border:        '1px solid var(--synthesis-btn-border)',
                background:    'transparent',
                color:         'var(--synthesis-btn-text)',
                fontSize:      11.5,
                fontWeight:    500,
                cursor:        'pointer',
                fontFamily:    'inherit',
                transition:    'all 0.18s',
                letterSpacing: '0.01em',
              }}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>
              </svg>
              Focus mode
            </button>
          )}

          {/* Decision Brief — free, no gate (except the compulsory decision+
              review-date step under the unified session flag — see point 6) */}
          {state === 'done' && briefState === 'idle' && (
            <button
              onClick={handleGenerateBrief}
              disabled={decisionRequired && !decisionLocked}
              title={decisionRequired && !decisionLocked ? 'Lock in your decision and review date first — that step is required before generating the brief.' : undefined}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 7, border: '1px solid var(--gold-dim)', background: 'rgba(201,168,76,0.1)', color: 'var(--gold)', fontSize: 11.5, fontWeight: 600, cursor: (decisionRequired && !decisionLocked) ? 'not-allowed' : 'pointer', fontFamily: 'inherit', letterSpacing: '0.03em', transition: 'all 0.2s', opacity: (decisionRequired && !decisionLocked) ? 0.5 : 1 }}
              onMouseEnter={e => { if (!(decisionRequired && !decisionLocked)) (e.currentTarget as HTMLButtonElement).style.background = 'rgba(201,168,76,0.2)' }}
              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(201,168,76,0.1)' }}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
              </svg>
              Generate Decision Brief
            </button>
          )}
          {briefState === 'streaming' && (
            <span style={{ fontSize: 11, color: 'var(--gold)', display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--gold)', display: 'inline-block', animation: 'blink 1s step-end infinite' }} />
              Writing Brief…
            </span>
          )}
          {briefState === 'done' && (
            <>
              <button onClick={() => setShowBrief(b => !b)} style={{ fontSize: 11, padding: '5px 12px', borderRadius: 6, border: '1px solid var(--synthesis-btn-border)', background: 'transparent', color: 'var(--synthesis-btn-text)', cursor: 'pointer', fontFamily: 'inherit' }}>
                {showBrief ? 'Hide Brief' : 'Show Brief'}
              </button>
              {briefIsStale && (
                <button
                  onClick={handleGenerateBrief}
                  title="The council's analysis has changed since this brief was written"
                  style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, padding: '5px 12px', borderRadius: 6, border: '1px solid var(--gold-dim)', background: 'rgba(201,168,76,0.1)', color: 'var(--gold)', cursor: 'pointer', fontFamily: 'inherit' }}
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
                  </svg>
                  Brief may be outdated — Regenerate
                </button>
              )}
            </>
          )}

          {state === 'waiting' && (
            <div style={{ display: 'flex', gap: 4 }}>
              {Array.from({ length: totalPersonas }).map((_, i) => (
                <div key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: i < completedCount ? 'var(--gold)' : 'var(--border-mid)', transition: 'background 0.3s' }} />
              ))}
            </div>
          )}
          {state === 'streaming' && (
            <span style={{ fontSize: 11, color: 'var(--gold)', display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--gold)', display: 'inline-block', animation: 'blink 1s step-end infinite' }} />
              {isRecalibrating ? 'Recalibrating' : 'Synthesising'}
            </span>
          )}
          {state === 'done'  && !briefState.match(/streaming|done/) && <span style={{ fontSize: 11, color: 'var(--success-text)' }}>✓ Complete</span>}
          {state === 'error' && <span style={{ fontSize: 11, color: '#e05050' }}>✗ Error</span>}
        </div>
      </div>

      {/* Synthesis body */}
      {/* Item #33/#34 (audit §2.1): the waiting state used to repeat the header
          subtitle ("Waiting for advisors...") as a second, italic sentence
          below a full 18/20px padding block — pure restatement, no new
          information, and it made this card the same visual weight while
          empty as it has once synthesis actually has something to say.
          Dropped for state === 'waiting'; header subtitle above already
          carries this across every waiting sub-phase. */}
      <div style={{ padding: state === 'waiting' ? 0 : '18px 20px' }}>
        {(state === 'streaming' || state === 'done') && synthesis !== undefined && (
          <>
            {/* S1-03: Verdict block — one sentence, display font, prominent */}
            {verdictText && (
              <div style={{
                borderLeft:   '5px solid var(--verdict-accent)',
                background:   'var(--verdict-bg)',
                borderRadius: '0 10px 10px 0',
                padding:      '14px 20px',
                marginBottom: 22,
                boxShadow:    'var(--verdict-shadow)',
              }}>
                <p style={{
                  fontFamily:    'var(--font-mono)',
                  fontSize:      9,
                  fontWeight:    700,
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  color:         'var(--verdict-accent)',
                  margin:        '0 0 8px',
                }}>
                  Council verdict
                </p>
                <p style={{
                  fontFamily:    'var(--font-display)',
                  fontSize:      17,
                  fontWeight:    500,
                  color:         'var(--text-1)',
                  lineHeight:    1.65,
                  letterSpacing: '-0.01em',
                  margin:        0,
                }}>
                  {firstSentence(verdictText)}
                  {/* Bug fix (stuck cursor, sporadic): parseModeRef flips back to 'prose'
                      only when the literal string "</verdict>" is found intact within a
                      single chunk. If a chunk boundary splits those 10 characters across
                      two chunks, the flip never happens and parseModeRef stays stuck on
                      'verdict' — including after streaming has finished and state is
                      'done'. The content is unaffected (a separate whole-string final
                      extraction pass still recovers verdictText correctly), but the
                      cursor glyph rendered forever on an already-completed synthesis.
                      Gating on state === 'streaming' as well ensures the glyph can never
                      outlive the stream regardless of parseModeRef's stuck value. */}
                  {parseModeRef.current === 'verdict' && state === 'streaming' && (
                    <span style={{ opacity: 0.35, marginLeft: 2 }}>▊</span>
                  )}
                </p>
                {/* Progressive disclosure (round 12): "Conditional on" and "If
                    different" used to sit here, inside the verdict box. They
                    now live behind the "Show what this depends on" toggle
                    below the action plan (see breakdownOpen). Verdict + Worth
                    confirming stay here, unconditionally visible, and so does
                    the action plan — those, plus the trade-offs paragraph
                    beneath this box, are what change what someone does next. */}
                {/* Sprint 1 follow-on — merged Features #1 (Highest-Value Unknown)
                    + #6 (Decision Sensitivity Analysis, cheap proxy). Reads as a
                    continuation of the verdict rather than a separate panel — but
                    now genuinely highlighted (was plain muted text before, which
                    read as an afterthought rather than something worth acting on).
                    Blue/informational register, distinct from tension's gold and
                    deliberately lower-intensity (see --worth-confirming-highlight-*
                    in globals.css) so it never competes with tension for attention
                    in the same card. Renders only once synthesis has finished
                    streaming, and only when there's something specific to flag —
                    see keyQuestion/worthConfirmingFallback declaration above for
                    why this is now almost always the synthesis's own "single most
                    important thing to examine" rather than a generic rule template. */}
                {state === 'done' && worthConfirming && (
                  <div style={{
                    background:    'var(--worth-confirming-highlight-bg)',
                    borderLeft:    '2px solid var(--worth-confirming-highlight-border)',
                    borderRadius:  4,
                    padding:       '9px 11px',
                    margin:        '10px 0 0',
                  }}>
                    <p style={{
                      fontSize:   11.5,
                      color:      'var(--text-2)',
                      lineHeight: 1.55,
                      margin:     0,
                    }}>
                      <strong style={{ color: 'var(--text-1)' }}>Worth confirming</strong> — {worthConfirming}
                    </p>
                  </div>
                )}
              </div>
            )}
            {/* Main prose — tension highlighted inline once streaming completes */}
            {synthesis && (
              <p style={{
                fontSize:    14,
                lineHeight:  1.85,
                color:       'var(--text-1)',
                whiteSpace:  'pre-wrap',
                letterSpacing: '0.01em',
              }}
                className={state === 'streaming' ? 'cursor' : ''}
              >
                {renderProse(synthesis, state === 'done')}
              </p>
            )}

          </>
        )}

        {/* Decision Action Plan — ALWAYS visible (round 12 revision: it briefly
            sat behind the breakdown toggle; moved back out). Own accent
            (teal): verdict/conditions answer "what should I think," this
            answers "what should I do." Flowing lines with a bolded lead
            phrase, no bullets. Gated on state==='done' only — it can only
            render once the full <action_plan> tag has arrived. Also rendered
            inside focus mode (see the portal below). */}
        {state === 'done' && synthesis && actionPlan.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <div style={{
              borderLeft:   '3px solid var(--action-accent)',
              background:   'var(--action-bg)',
              borderRadius: '0 10px 10px 0',
              padding:      '14px 20px',
            }}>
              <p style={{
                fontFamily:    'var(--font-mono)',
                fontSize:      9,
                fontWeight:    700,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color:         'var(--action-accent)',
                margin:        '0 0 2px',
              }}>
                What to do next
              </p>
              <p style={{
                fontSize:   10,
                color:      'var(--text-4)',
                fontStyle:  'italic',
                margin:     '0 0 12px',
              }}>
                in order of impact
              </p>
              {actionPlan.map((item, i) => (
                <p key={i} style={{
                  fontSize:   13,
                  color:      'var(--text-2)',
                  lineHeight: 1.7,
                  margin:     i === actionPlan.length - 1 ? 0 : '0 0 10px',
                }}>
                  {item.lead && (
                    <strong style={{ color: 'var(--action-accent)', fontWeight: 600 }}>{item.lead}</strong>
                  )}
                  {item.lead && ' — '}
                  {item.rest}
                </p>
              ))}
              {/* Confidence to Act — nested closing note, not a peer
                  section. Quieter than the card itself so it reads as
                  "one more thing before you go" rather than a 5th
                  action item. Optional by design — absence is the
                  common case, not a bug. */}
              {confidenceToAct && (
                <div style={{
                  marginTop:    12,
                  paddingTop:   10,
                  borderTop:    '1px solid var(--action-note-border)',
                }}>
                  <p style={{
                    fontFamily:    'var(--font-mono)',
                    fontSize:      9,
                    fontWeight:    700,
                    letterSpacing: '0.10em',
                    textTransform: 'uppercase',
                    color:         'var(--text-4)',
                    margin:        '0 0 6px',
                  }}>
                    Before you act
                  </p>
                  <p style={{
                    fontSize:   12,
                    color:      'var(--text-2)',
                    lineHeight: 1.6,
                    margin:     0,
                  }}>
                    {confidenceToAct.lead && (
                      <strong style={{ color: 'var(--action-accent)', fontWeight: 600 }}>{confidenceToAct.lead}</strong>
                    )}
                    {confidenceToAct.lead && ' — '}
                    {confidenceToAct.rest}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Progressive disclosure (round 12) — verdict-sensitivity toggle.
            Collapsed by default: Conditional on + If different. Nothing about
            their generation or parsing changed (same tags, same parsing; the
            record page / PDF / share message still show them) — this only
            controls whether they compete for attention on first look.
            Rendered only once synthesis is done (neither can be complete
            mid-stream). The sub-line is built from what exists for THIS
            synthesis, so it never promises a section that isn't there.
            Focus mode (Observatory, below) still shows them — explicit
            opt-in "read everything" view. */}
        {state === 'done' && synthesis && hasBreakdown && (
          <div style={{ marginTop: 14, borderTop: '1px solid var(--border-dim)' }}>
            <button
              type="button"
              onClick={() => setBreakdownOpen(o => !o)}
              aria-expanded={breakdownOpen}
              aria-controls="synthesis-breakdown"
              style={{
                width:          '100%',
                display:        'flex',
                alignItems:     'center',
                justifyContent: 'space-between',
                gap:            10,
                padding:        '12px 2px',
                background:     'transparent',
                border:         'none',
                cursor:         'pointer',
                font:           'inherit',
                textAlign:      'left',
              }}
            >
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-2)' }}>
                  {breakdownOpen ? 'Hide what this depends on' : 'Show what this depends on'}
                </span>
                {!breakdownOpen && (
                  <span style={{ fontSize: 11.5, color: 'var(--text-4)', lineHeight: 1.4 }}>
                    {breakdownParts.join(', ')}
                  </span>
                )}
              </span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--text-4)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                style={{ flexShrink: 0, transform: breakdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}
                aria-hidden="true">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>

            {breakdownOpen && (
              <div id="synthesis-breakdown" style={{ paddingBottom: 4, animation: 'examinerFadeIn 0.35s ease-out both' }}>
                {/* Verdict-sensitivity pair — same labels, same type as they
                    had inside the verdict box, now carrying their own gold
                    rule since they no longer sit inside the gold box. */}
                {hasSensitivity && (
                  <div style={{
                    borderLeft:   '3px solid var(--verdict-accent)',
                    padding:      '2px 0 2px 16px',
                    marginBottom: 0,
                  }}>
                    {conditions.length > 0 && (
                      <>
                        <p style={{
                          fontFamily:    'var(--font-mono)',
                          fontSize:      9,
                          fontWeight:    700,
                          letterSpacing: '0.10em',
                          textTransform: 'uppercase',
                          color:         'var(--text-4)',
                          margin:        '0 0 6px',
                        }}>
                          Conditional on
                        </p>
                        <ul style={{
                          margin:        counterfactual ? '0 0 14px' : 0,
                          paddingLeft:   16,
                          display:       'flex',
                          flexDirection: 'column',
                          gap:           3,
                        }}>
                          {conditions.map((c, i) => (
                            <li key={i} style={{ fontSize: 12.5, color: 'var(--text-3)', lineHeight: 1.55 }}>
                              {c}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                    {counterfactual && (
                      <>
                        <p style={{
                          fontFamily:    'var(--font-mono)',
                          fontSize:      9,
                          fontWeight:    700,
                          letterSpacing: '0.10em',
                          textTransform: 'uppercase',
                          color:         'var(--text-4)',
                          margin:        '0 0 6px',
                        }}>
                          If different
                        </p>
                        <p style={{ fontSize: 12.5, color: 'var(--text-3)', lineHeight: 1.55, margin: 0 }}>
                          {counterfactual}
                        </p>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Phase 3: permanent, always-on-screen nudge — replaces the old
            one-shot onboarding tooltip that said the same thing. Signals
            the verdict is provisional and names the exact next action,
            without requiring the user to have seen (or remembered) a
            tour step. Moved (round 12) from inside the verdict/prose
            fragment to sit after the breakdown toggle, so it stays next to
            the challenge affordance that follows rather than being
            separated from it by an expanded breakdown. "above" -> "below":
            the advisor cards render after this card, not before it. */}
        {state === 'done' && synthesis && (
          <p style={{
            fontSize:   11.5,
            color:      'var(--text-4)',
            lineHeight: 1.6,
            fontStyle:  'italic',
            margin:     '14px 0 0',
          }}>
            Disagree with something? Challenge any advisor below and the verdict updates.
          </p>
        )}

        {/* Mirror nudge — shown once synthesis completes (Sprint 19) */}
        {state === 'done' && synthesis && (
          <>
            {/* Unified session, point 5: rendered here — before "How the Council
                was weighted" — per explicit placement request. */}
            {challengeSlot}

            {/* S2-02: Council Weighting Strip — shows advisor weighting for this decision.
                Same for all tiers (locked, teaser, unlocked) — explains the synthesis they
                already received. Only renders when at least one advisor is elevated above baseline. */}
            {(fetchedWeights ?? personaWeights) && (
              <CouncilWeightingStrip weights={(fetchedWeights ?? personaWeights)!} reasons={fetchedReasons} />
            )}

            {/* P1: What Changed drawer — renders nothing until there are at least
                2 synthesis versions, so a single-pass decision shows no extra UI. */}
            <WhatChangedDrawer versions={versionHistory} />

            {/* Video 2 (research explainer) — always rendered here, independent of
                whether CouncilWeightingStrip itself rendered above, so it reaches
                every completed session rather than only decisions with an elevated
                advisor. See ResearchVideoCard.tsx for the seen/session-count logic. */}
            <ResearchVideoCard />

            {/* S2-01: Post-synthesis confidence re-rate — 3-tap widget.
                Measures clarity delta vs pre_decision_confidence.
                Shows low-confidence action hint if user rates ≤5. */}
            {!confidenceRated ? (
              <div style={{
                marginTop:  16,
                paddingTop: 14,
                borderTop:  '1px solid var(--border-dim)',
              }}>
                <p style={{ fontSize: 12, color: 'var(--text-3)', margin: '0 0 10px', lineHeight: 1.4 }}>
                  Where does your clarity sit now?
                </p>
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                  {[
                    { label: '1–5 · Still unclear',      value: 3  },
                    { label: '6–8 · Somewhat clearer',   value: 7  },
                    { label: '9–10 · Clear now',          value: 9  },
                  ].map(opt => (
                    <button
                      key={opt.value}
                      onClick={() => handleRateConfidence(opt.value)}
                      style={{
                        padding:      '7px 14px',
                        borderRadius:  8,
                        border:        '1px solid var(--border-mid)',
                        background:    'transparent',
                        color:         'var(--text-3)',
                        fontSize:      12,
                        cursor:        'pointer',
                        fontFamily:    'inherit',
                        transition:    'all 0.15s',
                        lineHeight:    1.3,
                      }}
                      onMouseEnter={e => {
                        const b = e.currentTarget as HTMLButtonElement
                        b.style.borderColor = 'var(--gold-dim)'
                        b.style.color = 'var(--text-1)'
                      }}
                      onMouseLeave={e => {
                        const b = e.currentTarget as HTMLButtonElement
                        b.style.borderColor = 'var(--border-mid)'
                        b.style.color = 'var(--text-3)'
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div style={{
                marginTop:  16,
                paddingTop: 14,
                borderTop:  '1px solid var(--border-dim)',
                display:    'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}>
                <span style={{ fontSize: 12, color: 'var(--success-text)' }}>
                  Noted ✓
                </span>
                {ratedValue !== null && ratedValue <= 5 && (
                  <span style={{ fontSize: 12, color: 'var(--text-4)', marginLeft: 12 }}>
                    Still foggy — try reanalyzing once you have more clarity.
                  </span>
                )}
              </div>
            )}

            {/* Mirror nudge row — copy branches by mirrorActive/foundingAvailable so
                paying users, users who could still join Founding, and users past
                the Founding cap each see an accurate, differently-worded line. */}
            <div style={{
              marginTop:    12,
              paddingTop:   12,
              borderTop:    '1px solid var(--border-dim)',
              display:      'flex',
              alignItems:   'center',
              justifyContent: 'space-between',
            }}>
              <span style={{ fontSize: 12, color: 'var(--text-4)', lineHeight: 1.5 }}>
                {mirrorActive
                  ? 'This decision has been added to your Mirror profile.'
                  : foundingAvailable
                  ? 'This decision has been added to your judgment record. Founding Elite unlocks Mirror — ₹999/mo for the first founding members only (regular price ₹2,999/mo).'
                  : "This decision has been added to your judgment record. Mirror unlocks the patterns underneath it."}
              </span>
              <a
                href={mirrorActive ? '/mirror' : '/mirror#mirror-cta'}
                style={{
                  fontSize:       12,
                  color:          'var(--gold)',
                  textDecoration: 'none',
                  fontWeight:     600,
                  whiteSpace:     'nowrap',
                  marginLeft:     16,
                  flexShrink:     0,
                }}
              >
                {mirrorActive ? 'View Mirror →' : foundingAvailable ? 'Become a Founding Member →' : 'Unlock Mirror →'}
              </a>
            </div>

            {/* O3: Decision-Maker Observation — the most psychologically pointed output
                Quorum produces, previously buried behind Generate Brief → a separate page.
                Mirror subscribers only. Placed last — a quiet closing line, not a headline. */}
            {decisionObservation && (
              <p style={{
                marginTop:  14,
                fontSize:   12.5,
                fontStyle:  'italic',
                color:      'var(--text-3)',
                lineHeight: 1.6,
                textAlign:  'center',
              }}>
                — {decisionObservation}
              </p>
            )}
          </>
        )}
        {state === 'streaming' && !synthesis && (
          <p style={{ fontSize: 13, color: 'var(--text-4)', fontStyle: 'italic' }}>Reading all perspectives…</p>
        )}
        {state === 'error' && (
          <p style={{ fontSize: 13, color: '#e05050' }}>Synthesis failed. Advisor responses are still available below.</p>
        )}
      </div>

      {/* Decision Brief section */}
      {showBrief && (briefState === 'streaming' || briefState === 'done' || briefState === 'error') && (
        <div style={{ borderTop: '1px solid var(--gold-dim)', margin: '0 20px', paddingTop: 0 }}>
          <div style={{ padding: '14px 0 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--gold)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
              </svg>
              <p style={{ fontSize: 12, fontWeight: 700, color: 'var(--gold)', margin: 0, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                Decision Brief
              </p>
              <span style={{ fontSize: 10, color: 'var(--text-4)', padding: '2px 8px', borderRadius: 10, border: '1px solid var(--border-dim)', background: 'var(--bg-inset)' }}>
                Printable · Shareable
              </span>
            </div>
            {briefState === 'done' && (
              <span style={{ fontSize: 11, color: 'var(--green-text)' }}>✓</span>
            )}
          </div>

          <div style={{
            background: 'rgba(201,168,76,0.04)',
            border: '1px solid rgba(201,168,76,0.15)',
            borderRadius: 10,
            padding: '20px 22px',
            marginBottom: 20,
          }}>
            {briefText && (
              <div style={{ fontSize: 13, lineHeight: 1.9, color: 'var(--text-1)', fontFamily: 'Georgia, var(--font-serif), serif' }}
                className={briefState === 'streaming' ? 'cursor' : ''}>
                {/* Bug fix: this only ever recognized a bare ALL-CAPS line as a
                    section header, and never parsed **bold** spans at all. The
                    model's actual output for this same persona (lib/personas.ts
                    DECISION_BRIEF) commonly uses "## Header" and "**Header**"
                    markdown instead — which isn't ALL-CAPS, so it fell through
                    to the plain-line branch and rendered with the literal ##/**
                    characters visible. Parsing now shared with the record
                    page's brief renderer (lib/brief-markdown.ts) so both
                    recognize the same three header conventions and the same
                    inline bold spans, instead of drifting independently. */}
                {(() => {
                  const briefLines = briefText.split('\n')
                  const firstContentIdx = briefLines.findIndex(l => l.trim().length > 0)
                  return briefLines.map((line, i) => {
                  const trimmed = line.trim()
                  if (!trimmed) return <p key={i} style={{ margin: '0 0 2px' }}>{'\u00A0'}</p>
                  // Bug fix: the decision_brief persona sometimes opens with a
                  // redundant title line restating "Decision Brief" — already
                  // shown by this card's own header above — so skip it rather
                  // than rendering a duplicate heading. See
                  // briefLineIsRedundantTitle in lib/brief-markdown.ts.
                  if (i === firstContentIdx && briefLineIsRedundantTitle(trimmed)) return null
                  const header = briefLineHeader(trimmed)
                  if (header) {
                    return (
                      <p key={i} style={{
                        margin:        i === 0 ? '0 0 4px' : '16px 0 4px',
                        fontSize:      10.5,
                        fontWeight:    700,
                        color:         'var(--gold)',
                        fontFamily:    'var(--font-sans)',
                        letterSpacing: '0.12em',
                        textTransform: 'uppercase',
                      }}>
                        {header}
                      </p>
                    )
                  }
                  const isBullet = briefLineIsBullet(trimmed)
                  const content  = isBullet ? briefBulletContent(trimmed) : trimmed
                  return (
                    <p key={i} style={{
                      margin:        '0 0 2px',
                      fontSize:      13,
                      fontWeight:    400,
                      color:         'var(--text-1)',
                      fontFamily:    'Georgia, serif',
                      letterSpacing: '0.01em',
                      paddingLeft:   isBullet ? 14 : 0,
                      position:      'relative',
                    }}>
                      {isBullet && <span style={{ position: 'absolute', left: 0 }}>–</span>}
                      {parseBriefInline(content).map((s, si) => s.bold
                        ? <strong key={si} style={{ color: 'var(--text-1)', fontWeight: 700 }}>{s.text}</strong>
                        : <span key={si}>{s.text}</span>)}
                    </p>
                  )
                })
                })()}
              </div>
            )}
            {!briefText && briefState === 'streaming' && (
              <p style={{ fontSize: 13, color: 'var(--text-4)', fontStyle: 'italic' }}>Drafting brief…</p>
            )}
            {briefState === 'error' && (
              <p style={{ fontSize: 13, color: '#e05050' }}>Brief generation failed. Please try again.</p>
            )}
          </div>
        </div>
      )}

      <style>{`
        @media (max-width: 640px) {
          .synth-header {
            padding: 12px 14px 10px;
          }
          .synth-header-actions {
            width: 100%;
            justify-content: flex-start;
            gap: 6px;
          }
        }
        @media (max-width: 380px) {
          .synth-header-actions > button,
          .synth-header-actions > div > button {
            font-size: 10.5px;
            padding: 5px 8px;
          }
        }
      `}</style>

      {/* ── S3-07: Observatory mode overlay — opt-in focus view, no word-level tracking.
          Portalled to document.body so it sits above everything regardless of where
          SynthesisCard is mounted in the tree. */}
      {focusModeActive && synthesis && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position:   'fixed',
            inset:      0,
            zIndex:     9999,
            background: 'var(--bg-void)',
            display:    'flex',
            flexDirection: 'column',
            alignItems: 'center',
            overflowY:  'auto',
            padding:    '48px 24px',
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setFocusModeActive(false) }}
        >
          <button
            onClick={() => setFocusModeActive(false)}
            title="Exit focus mode (Esc)"
            style={{
              position:     'fixed',
              top:          20,
              right:        20,
              width:        38,
              height:       38,
              borderRadius: '50%',
              border:       '1px solid var(--border-mid)',
              background:   'var(--bg-card)',
              color:        'var(--text-3)',
              fontSize:     18,
              cursor:       'pointer',
              display:      'flex',
              alignItems:   'center',
              justifyContent: 'center',
            }}
          >
            ✕
          </button>

          <div style={{ maxWidth: 680, width: '100%', margin: 'auto 0' }}>
            <p style={{
              fontSize:      11,
              fontWeight:    700,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              color:         'var(--gold)',
              textAlign:     'center',
              margin:        '0 0 28px',
            }}>
              Council Synthesis
            </p>
            {verdictText && (
              <p style={{
                fontSize:   22,
                fontWeight: 600,
                fontFamily: 'var(--font-display)',
                color:      'var(--gold)',
                textAlign:  'center',
                lineHeight: 1.5,
                margin:     (conditions.length > 0 || counterfactual) ? '0 0 12px' : '0 0 28px',
              }}>
                {firstSentence(verdictText)}
              </p>
            )}
            {/* P2 fix: same intro-label fix as the compact verdict box — bare
                bullets read as unexplained fine print without this. */}
            {conditions.length > 0 && (
              <>
                <p style={{
                  fontFamily:    'var(--font-mono)',
                  fontSize:      10,
                  fontWeight:    700,
                  letterSpacing: '0.10em',
                  textTransform: 'uppercase',
                  color:         'var(--text-4)',
                  textAlign:     'center',
                  margin:        '0 0 8px',
                }}>
                  Conditional on
                </p>
                <ul style={{
                  margin:       counterfactual ? '0 0 12px' : '0 0 28px',
                  padding:      0,
                  listStyle:    'none',
                  display:      'flex',
                  flexDirection: 'column',
                  gap:          4,
                  textAlign:    'center',
                }}>
                  {conditions.map((c, i) => (
                    <li key={i} style={{
                      fontSize:   13,
                      color:      'var(--text-3)',
                      lineHeight: 1.5,
                    }}>
                      {c}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {/* Counterfactual Analysis — same centered, mono-label focus-mode
                language as Conditional On above, per the point-ownership
                hierarchy's write/display order in lib/personas.ts. */}
            {counterfactual && (
              <>
                <p style={{
                  fontFamily:    'var(--font-mono)',
                  fontSize:      10,
                  fontWeight:    700,
                  letterSpacing: '0.10em',
                  textTransform: 'uppercase',
                  color:         'var(--text-4)',
                  textAlign:     'center',
                  margin:        '0 0 8px',
                }}>
                  If different
                </p>
                <p style={{
                  fontSize:   13,
                  color:      'var(--text-3)',
                  lineHeight: 1.5,
                  textAlign:  'center',
                  margin:     '0 0 28px',
                }}>
                  {counterfactual}
                </p>
              </>
            )}
            <div style={{
              fontSize:   18,
              lineHeight: 1.85,
              color:      'var(--text-2)',
              fontFamily: 'var(--font-display)',
            }}>
              {renderProse(synthesis, true)}
            </div>

            {/* Bug fix: worthConfirming/actionPlan/confidenceToAct were
                previously excluded from focus mode entirely (see the comment
                on the compact-card action-plan block above: "Not shown in
                Observatory/focus mode, same precedent as worthConfirming
                there") — a deliberate original design choice, not a bug, but
                one that meant anyone using focus mode to read the synthesis
                never saw the most actionable parts of it. Added here with
                focus mode's own larger, centered typography rather than
                reusing the compact card's styles verbatim. */}
            {worthConfirming && (
              <div style={{
                marginTop:    28,
                paddingTop:   24,
                borderTop:    '1px solid var(--border-dim)',
                textAlign:    'center',
              }}>
                <p style={{
                  fontSize:   15,
                  color:      'var(--text-2)',
                  lineHeight: 1.7,
                  margin:     0,
                  fontFamily: 'var(--font-display)',
                }}>
                  <strong style={{ color: 'var(--text-1)' }}>Worth confirming</strong> — {worthConfirming}
                </p>
              </div>
            )}

            {actionPlan.length > 0 && (
              <div style={{ marginTop: worthConfirming ? 24 : 28, paddingTop: worthConfirming ? 0 : 24, borderTop: worthConfirming ? 'none' : '1px solid var(--border-dim)' }}>
                <p style={{
                  fontFamily:    'var(--font-mono)',
                  fontSize:      10,
                  fontWeight:    700,
                  letterSpacing: '0.14em',
                  textTransform: 'uppercase',
                  color:         'var(--action-accent)',
                  textAlign:     'center',
                  margin:        '0 0 4px',
                }}>
                  What to do next
                </p>
                <p style={{ fontSize: 11, color: 'var(--text-4)', fontStyle: 'italic', textAlign: 'center', margin: '0 0 16px' }}>
                  in order of impact
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {actionPlan.map((item, i) => (
                    <p key={i} style={{
                      fontSize:   15,
                      color:      'var(--text-2)',
                      lineHeight: 1.7,
                      margin:     0,
                      textAlign:  'center',
                    }}>
                      {item.lead && (
                        <strong style={{ color: 'var(--action-accent)', fontWeight: 600 }}>{item.lead}</strong>
                      )}
                      {item.lead && ' — '}
                      {item.rest}
                    </p>
                  ))}
                </div>
                {confidenceToAct && (
                  <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--action-note-border)', textAlign: 'center' }}>
                    <p style={{
                      fontFamily:    'var(--font-mono)',
                      fontSize:      10,
                      fontWeight:    700,
                      letterSpacing: '0.10em',
                      textTransform: 'uppercase',
                      color:         'var(--text-4)',
                      margin:        '0 0 8px',
                    }}>
                      Before you act
                    </p>
                    <p style={{ fontSize: 13.5, color: 'var(--text-2)', lineHeight: 1.6, margin: 0 }}>
                      {confidenceToAct.lead && (
                        <strong style={{ color: 'var(--action-accent)', fontWeight: 600 }}>{confidenceToAct.lead}</strong>
                      )}
                      {confidenceToAct.lead && ' — '}
                      {confidenceToAct.rest}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Playback controls stay reachable inside focus mode */}
          <div style={{
            position:   'fixed',
            bottom:     20,
            display:    'flex',
            gap:        10,
            alignItems: 'center',
            background: 'var(--bg-card)',
            border:     '1px solid var(--border-mid)',
            borderRadius: 999,
            padding:    '8px 16px',
          }}>
            <button
              onClick={() => {
                if (isThisSpeaking && isPaused) { resume(); return }
                if (isThisSpeaking) { pause(); return }
                speak(synthesis, 'synthesis')
              }}
              style={{
                background: 'none', border: 'none', color: 'var(--gold)',
                fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600,
              }}
            >
              {isThisSpeaking && isLoading ? 'Starting…' : isThisSpeaking && isPaused ? '▶ Resume' : isThisSpeaking ? '⏸ Pause' : '▶ Read aloud'}
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
