'use client'

// components/ChatIntake.tsx
// ── Natural Intake (v1) — the chat screen ─────────────────────────────────────
//
// Design rules locked in docs/COPY_AND_STRUCTURE_LOCK_v1.md:
//   - No setup screen: cursor active in the input the instant this mounts.
//   - One decision on screen at a time — a single input, a single send action.
//   - No internal jargon ever reaches this component's copy.
//   - Progress is a quiet, non-numeric dot trail — never "3 of 6".
//   - Replies arrive as a brief typewriter reveal, not a spinner-then-block —
//     true token streaming is a fast-follow (see docs/CHANGELOG_v1.md); this
//     is the visual approximation for v1.
//
// A brand-new file — HomeClient.tsx and SessionView.tsx are not touched.

import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import type { CSSProperties } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
const PushEnablePrompt = dynamic(() => import('@/components/PushEnablePrompt'), { ssr: false })   // Phase 2: was only mounted in HomeClient
import DecisionStarters from '@/components/DecisionStarters'
import IntakeVideoLink from '@/components/IntakeVideoLink'         // landing: quiet "Watch the intro" link (round 4)
import IntakeQuickStarts from '@/components/IntakeQuickStarts'     // landing: one-tap "what kind of decision" start
import { QUICK_START_POSITION } from '@/lib/intake-examples'
import FAQModal from '@/components/FAQModal'
import BehaviorAlerts from '@/components/BehaviorAlerts'           // item 6 plan, Phase 1
import AuthPanel from '@/components/AuthPanel'                     // item 6 plan, Phase 3
import MeetTheCouncil from '@/components/MeetTheCouncil'           // item 6 plan, Phase 4
import MemoryEngineStatus from '@/components/MemoryEngineStatus'   // item 6 plan, Phase 2
import MirrorOpenLoopCard from '@/components/MirrorOpenLoopCard'   // item 6 plan, Phase 2
import PatternSurfaceCard from '@/components/PatternSurfaceCard'   // item 6 plan, Phase 2
import CalibrationRevealCard from '@/components/CalibrationRevealCard' // item 6 plan, Phase 2
import RecurringConditionCard from '@/components/RecurringConditionCard' // item 6 plan, Phase 2
import HeroCardCollapsible from '@/components/HeroCardCollapsible' // item 6 plan, round 2
import JudgmentRecordStrip from '@/components/JudgmentRecordStrip'
import type { JudgmentRecordSession } from '@/components/JudgmentRecordStrip'
import type { DimPattern } from '@/components/RecurringConditionCard'
import { heroCardSummary } from '@/lib/hero-cards'
import type { HeroCardId } from '@/lib/hero-cards'
import type { MirrorStatus, ChatDecisionState, ChatQuickReplies, ChatCardGroup as CardGroupSpec, ChatCardResponseMeta } from '@/lib/types'
import ChatCardStep from '@/components/ChatCardStep'   // v9: one chat step = one card group, or two related groups that open in place
import { cardAnsweredProps, cardShownProps, intakeReadiness, metaFor, serializeSelection, viewportBucket } from '@/lib/chat-intake-cards'
import { INTAKE_FLOW_VERSION } from '@/lib/chat-intake-depth'
import { upstreamPrefill } from '@/lib/chat-intake-gates'
import { parkText, dependencyParkText } from '@/lib/park-client'   // Examiner-in-chat: the "park this until I've decided that" gate outcome
import type { CardSelection } from '@/lib/chat-intake-cards'
import DecisionBriefPanel from '@/components/DecisionBriefPanel'   // v7: live "what I've got so far"
import {
  ENOUGH_LABEL,
  UNKNOWN_CHIP_LABEL, UNKNOWN_REPLY_TEXT, PLAYBACK_YES, scoreRichness,
} from '@/lib/chat-intake-brief'
import { isUnifiedSessionEnabled, isWatchlistEnabled, isDeskEnabled, isFrontDoorV15Enabled, isDisagreeFrontDoorEnabled, isFounderFrontDoorEnabled } from '@/lib/feature-flags'
import { DeskTop, DeskBody } from '@/components/DecisionDesk'     // v15 Phase 2: the recurring home for people with decisions
import FrontDoorExplainer from '@/components/FrontDoorExplainer'  // v15 Phase 3: first-visit "what happens" + example + compounding
import FrontDoorStarter from '@/components/FrontDoorStarter'      // Dec 2026: the disagree front door's one on-ramp
import { DISAGREE_COPY } from '@/lib/front-door-copy'
import FounderStarters from '@/components/FounderStarters'          // v18: six founder decisions, one tap each
import type { FounderStarter } from '@/lib/founder-starters'
import { buildDesk } from '@/lib/desk'
import WatchlistSection from '@/components/WatchlistSection'   // Phase 1: parked items need a visible home
import ConnectCard from '@/components/ConnectCard'                 // Phase 3: optional connect-before-next-decision gate
import AddToHomeScreenPrompt from '@/components/AddToHomeScreenPrompt'   // Phase 3
import { getGateMode, resolveArm, isGated } from '@/lib/auth-gate'        // Phase 3
import { getStoredSessionIds, hasFunctionalConsent } from '@/lib/storage' // Phase 3 (+ optional-storage consent gate)
import { getAuthHeaders } from '@/lib/auth-headers'   // Phase 0: send the token so chat_intakes/sessions get user_id
import { track, trackError, errorKindFromStatus } from '@/lib/track'   // Phase 0: first-party events; v14: client_error
import { takeDecisionPrefill } from '@/lib/prefill'    // Phase 1: "Bring it now" hand-off
import {
  readUrlDecisionPrefill, hasDecisionParam, urlWithoutParams, resolveFirstMessagePrefill, claimUrlPrefill, prefillSendProps,
} from '@/lib/url-prefill'   // Nov 2026: prepopulated ?decision= links
import { captureFirstTouch } from '@/lib/attribution'   // Nov 2026: so decision_prefill_loaded carries utm_medium too (see the effect below)
import { buildLeanChoices, PRIORITIES } from '@/lib/chat-intake-lean'
import type { LeanChoice } from '@/lib/chat-intake-lean'
const VoiceInput = dynamic(() => import('@/components/VoiceInput'), { ssr: false })

interface ChatBubble {
  role:    'user' | 'quorum'
  content: string
}

interface ChatIntakeProps {
  chatIntakeId:          string | null
  deviceId:              string
  grantExtraExchanges:   boolean
  onChatIntakeId:        (id: string) => void
  onReadyToReflect:      (chatIntakeId: string) => void
  /** Examiner-in-chat: after "park this until I've decided that", start a fresh chat on the upstream decision. */
  onStartUpstream?:      (prefill: string) => void

  // Item 6 plan, Phase 0 — fetched once by NaturalIntakeClient and shared
  // between the top bar's Mirror label and the hero's status-card stack,
  // instead of this component fetching /api/mirror/status a second time.
  authToken:             string | null
  userEmail:             string | null
  onUserEmailChange:     (email: string) => void
  mirrorStatus:          MirrorStatus | null
  patternDimensions:     DimPattern[]
  pendingOutcomesCount:  number
  decidedCount:          number
  heroCards:             HeroCardId[]
  historySessions:       JudgmentRecordSession[]
  /** v15: the first /api/history request has settled (or there was nothing to ask for). Holds the Desk's place meanwhile. */
  historyLoaded?:        boolean
  /** Final delete of one record (the strip's Undo window has passed). Optional: without it the strip shows no trash icon. */
  onDeleteSession?:      (sessionId: string) => void
}

function TypewriterLine({ text }: { text: string }) {
  const [shown, setShown] = useState('')
  useEffect(() => {
    setShown('')
    let i = 0
    const id = setInterval(() => {
      i += 2
      setShown(text.slice(0, i))
      if (i >= text.length) clearInterval(id)
    }, 14)
    return () => clearInterval(id)
  }, [text])
  return <>{shown}</>
}

// Essential-cookies-only visitors: the A/B-arm report is de-duplicated in memory (nothing is written to the device).
let gateArmReportedInMemory: string | null = null

export default function ChatIntake({
  chatIntakeId,
  deviceId,
  grantExtraExchanges,
  onChatIntakeId,
  onReadyToReflect,
  onStartUpstream,
  authToken,
  userEmail,
  onUserEmailChange,
  mirrorStatus,
  patternDimensions,
  pendingOutcomesCount,
  decidedCount,
  heroCards,
  historySessions,
  historyLoaded = true,
  onDeleteSession,
}: ChatIntakeProps) {
  const [bubbles, setBubbles]   = useState<ChatBubble[]>([])
  const [input, setInput]       = useState('')
  const [sending, setSending]   = useState(false)
  // v4 — the chat no longer hands off on a timer. When the server says the
  // conversation is complete, `closing` holds what the end-of-chat panel
  // needs (the id to hand off, and the state the lean chips are built from);
  // the input stays locked while it's set. The panel's Continue button is the
  // transition — nothing waits on a clock.
  const [closing, setClosing] = useState<{ chatIntakeId: string; state: ChatDecisionState } | null>(null)
  const transitioning = !!closing
  const [leanPick, setLeanPick]         = useState<LeanChoice | null>(null)
  const [priorityPick, setPriorityPick] = useState<string | null>(null)
  const [savingLean, setSavingLean]     = useState(false)
  const [leanError, setLeanError]       = useState<string | null>(null)
  const unified = isUnifiedSessionEnabled()
  const leanChoices = useMemo(() => (closing ? buildLeanChoices(closing.state.options) : []), [closing])
  const [exchangeCount, setExchangeCount] = useState(0)
  // v7 — adaptive brief. `quick` is the tap-answers under Quorum's latest message
  // (typing is always still available); `briefState` feeds the live brief panel;
  // `walkthrough` is the optional "Walk me through it" start for people who don't
  // know what to say. quickRef lets a failed send put the chips back.
  const [quick, setQuick]             = useState<ChatQuickReplies | null>(null)
  const [briefState, setBriefState]   = useState<ChatDecisionState | null>(null)
  const parkedForDependencyRef = useRef(false)   // dependency-gate park fires once per chat
  const prefillAppliedRef = useRef<string | null>(null)   // Nov 2026: the ?decision= text we loaded into the box, if any (for decision_started's prefill_edited)
  const [parkedDependency, setParkedDependency] = useState<string | null>(null)   // set once the person parks at the gate
  // Round 4 (Nov 2026): the "Walk me through it" link is gone, so nothing sets this any more. The one-tap pills ask for
  // guided mode per call instead (handleQuickStart -> send(..., { walkthrough: true })).
  const [walkthrough] = useState(false)
  const quickRef = useRef<ChatQuickReplies | null>(null)
  // v8 analytics: when the current card group appeared, and when this chat's first message was sent.
  const cardShownAt   = useRef<number>(0)
  // v16: the cohort this chat belongs to ('v9_progressive_cards' or the fast path). The SERVER decides it on the first exchange and
  // returns it; every intake event from then on carries it, so the two flows can be compared. Starts as the standard flow.
  const flowVersionRef = useRef<string>(INTAKE_FLOW_VERSION)
  const lastApiMs     = useRef<number>(0)   // v14: how long the last chat turn took to come back (the wait the person felt)
  const chatStartedAt = useRef<number>(0)
  const cardGroupsAnswered = useRef<number>(0)
  const retrySel = useRef<CardSelection | null>(null)   // last card answer, restored if the send fails
  const retrySel2 = useRef<CardSelection | null>(null)  // ...and the second group's, for a combined step
  const retrySel3 = useRef<CardSelection | null>(null)  // ...and the third group's (v11)
  const submissionsRef = useRef(0)                       // user submissions (messages + card steps), for effort reporting
  const tapsRef        = useRef(0)                       // individual card taps / special buttons
  const [faqOpen, setFaqOpen]   = useState(false)
  const [guidedOpen, setGuidedOpen] = useState(false)       // disagree front door: the guided category pills, behind one link
  const [examplesOpen, setExamplesOpen] = useState(false)   // landing: starter chips live behind "See examples"
  const inputRef  = useRef<HTMLTextAreaElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const router    = useRouter() // only used by MemoryEngineStatus's onScrollToHistory below

  // Top-bar identity affordance — doesn't gate anything here, just answers
  // "where do my past decisions live now?" for a returning, signed-in
  // visitor, the same way the classic home page's plan/status badge used to
  // (PlanBadge.tsx deliberately skips path "/" and leaves that job to
  // whichever screen renders there — HomeClient normally, ChatIntake when
  // Natural Intake is on, so this is that screen's own version of it).
  // userEmail/mirrorStatus arrive as props now (item 6 plan, Phase 0) —
  // NaturalIntakeClient fetches both once on mount and shares them with the
  // hero's status-card stack below, rather than this component making its
  // own separate /api/mirror/status call the way it used to.
  const hasEmail       = !!userEmail
  const mirrorUnlocked = mirrorStatus?.gateState === 'unlocked'
  // Phase 0 fix: an anonymous visitor's mirrorStatus is null (or gateState
  // 'auth' with sessionCount 0), so this used to read 0 even with decisions on
  // the device -- the Memory Engine card then said "0 sessions" while hero-card
  // eligibility (computed in NaturalIntakeClient from history) said otherwise.
  // Fall back to the locally-known history count.
  const sessionCount   = mirrorStatus && mirrorStatus.gateState !== 'auth'
    ? mirrorStatus.sessionCount
    : historySessions.length

  // True once the user has sent at least one message — switches the screen
  // from the branded "front door" hero (headline + example chips) into the
  // scrolling conversation thread. Same underlying bubbles array either way.
  const started = bubbles.some(b => b.role === 'user')

  // -- Phase 3: optional "connect before the next decision" gate -------------
  // OFF unless NEXT_PUBLIC_AUTH_GATE_MODE is set (lib/auth-gate.ts). Never
  // applies mid-chat, to signed-in people, or to people with no device id (no
  // cookie consent -- we do not assign experiment arms without it). The server
  // (POST /api/chat-intake) enforces the same rule, so this is a UX layer, not
  // the only check; serverGated covers a device that slipped past the client.
  const [serverGated, setServerGated]       = useState(false)
  const [localDecisionCount, setLocalCount] = useState(0)
  const gateMode = getGateMode()
  const gateArm  = gateMode === 'off' || !deviceId ? null : resolveArm(gateMode, deviceId)
  useEffect(() => {
    try { setLocalCount(Math.max(historySessions.length, getStoredSessionIds().length)) } catch {}
  }, [historySessions.length])
  const gated = !started && !authToken && !userEmail && (serverGated || isGated(localDecisionCount, gateArm))

  // v15 Phase 2: anyone with decisions gets the Desk as their home instead of the first-visit screen. `deskPending` holds its
  // place (no flash of the first-visit hero) while the first history request is in flight for a device that has decisions.
  const deskOn      = isDeskEnabled()
  const deskActive  = deskOn && !started && historySessions.length > 0
  const deskPending = deskOn && !started && !historyLoaded && historySessions.length === 0 && localDecisionCount > 0
  const deskModel   = useMemo(() => buildDesk(historySessions), [historySessions])
  const frontDoorV15 = isFrontDoorV15Enabled()
  const disagreeDoor = isDisagreeFrontDoorEnabled()   // Dec 2026: "Tell us what you've already decided. We'll argue the other side." (off = the v18 screen, unchanged)
const founderFrontDoor = isFounderFrontDoorEnabled()   // v18: lead with consequential business decisions (the box still takes anything)
  useEffect(() => {
    if (!gateArm) return
    try {
      if (hasFunctionalConsent()) {
        if (localStorage.getItem('quorum_gate_arm_reported') === gateArm) return
        localStorage.setItem('quorum_gate_arm_reported', gateArm)
      } else {
        // Essential cookies only: nothing is written. Report once per page load instead (kept in memory).
        if (gateArmReportedInMemory === gateArm) return
        gateArmReportedInMemory = gateArm
      }
    } catch { return }
    track('gate_arm_assigned', { arm: gateArm, mode: gateMode })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gateArm])

  function handleStarterPick(text: string) {
    setInput(text)
    inputRef.current?.focus()
  }
  // Only the landing-page example chips are measured; WatchlistSection also
  // calls handleStarterPick (graduating a watched item) and must not count.
  function handleExamplePick(text: string) {
    track('starter_picked')
    handleStarterPick(text)
  }
  function toggleExamples() {
    if (!examplesOpen) track('starter_opened')
    setExamplesOpen(o => !o)
  }
  // Landing: one-tap start (components/IntakeQuickStarts.tsx). The tap IS the first message ("It's about my career."), sent
  // in guided mode (the walkthrough: one small question at a time
  // with tap-answers). The person chose to send it; nothing is sent on their behalf. Tagged on starter_picked so these
  // starts can be told apart from typed ones (decision_started itself is unchanged).
  function handleQuickStart(id: string, text: string) {
    track('starter_picked', { placement: 'quick_start', example: id, position: QUICK_START_POSITION })
    void send(text, undefined, { walkthrough: true })
  }
  // v18: a founder starter. The sentence is the first message, exactly as a typed one would be, plus its playbook so the intake asks
  // the right questions (the server validates it and uses it for a new chat only). Not guided mode: these are full questions.
  function handleFounderStarter(st: FounderStarter) {
    track('starter_picked', { placement: 'founder_starter', example: st.id, position: 'below' })
    void send(st.text, undefined, { playbook: st.playbook })
  }

  // Dec 2026, the disagree front door: the ONE rotating example above the fold. Same as a founder starter (the sentence is the first
  // message, plus its playbook), tagged differently so these starts can be told apart from the old six rows.
  function handleFrontDoorStarter(st: FounderStarter) {
    track('starter_picked', { placement: 'front_door_line', example: st.id, position: 'above' })
    void send(st.text, undefined, { playbook: st.playbook })
  }
  // The guided link opens the one-tap category pills (guided mode, one small question at a time). Nothing is sent by opening it.
  function toggleGuided() {
    if (!guidedOpen) track('starter_opened', { placement: 'guided_link' })
    setGuidedOpen(o => !o)
  }

  // Voice: the transcript arrives as the whole dictation so far, not as new words, so it REPLACES the dictated part
  // instead of being appended (appending repeated every earlier word). The box's text at the moment the mic was
  // pressed is kept in front of it.
  const voiceBaseRef = useRef('')
  function handleVoiceStart() { voiceBaseRef.current = inputRef.current?.value ?? '' }
  function handleVoiceTranscript(t: string) {
    const base = voiceBaseRef.current.trim()
    setInput(base ? `${base} ${t}` : t)
  }

  // Waiting: the first reply of a chat can take several seconds. After a few, say what is happening so the wait does not
  // read as a stall. Plain and true: the message is being read and the next question worked out. Resets every turn.
  const [waitSecs, setWaitSecs] = useState(0)
  // R1-2: when a turn fails, keep what was sent so "Try again" can resend it without retyping. `drop` = how many bubbles
  // that attempt added (the person's message + the apology), so the retry does not stack duplicates.
  const [retryable, setRetryable] = useState<{ text: string; meta?: any; opts?: any; drop: number } | null>(null)
  const sendRef = useRef<((text: string, meta?: any, opts?: any) => Promise<void>) | null>(null)
  useEffect(() => {
    if (!sending) { setWaitSecs(0); return }
    const t = setInterval(() => setWaitSecs(n => n + 1), 1000)
    return () => clearInterval(t)
  }, [sending])

  // Landing: the box grows with what is in it (up to ~6 lines), so an example or a ?decision= link that fills it is
  // readable in full on a narrow phone instead of hiding behind a 3-line scroll. Not used in the thread (1 row).
  useEffect(() => {
    const el = inputRef.current
    if (!el || started) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight + 2, 168)}px`
  }, [input, started])

  // Phase 1: text handed over from a post-decision screen ("Bring it now").
  // Only for a brand-new chat; a resumed chat already has its own thread.
  //
  // Nov 2026: also the one place a ?decision= link (LinkedIn / Instagram / WhatsApp posts) fills the box. It only ever
  // PUTS TEXT IN THE BOX -- it never calls send(), so the visitor has to press the button themselves.
  // Precedence if several sources want the empty box: the sessionStorage hand-off, then ?decision=, then ?q=1 (focus
  // only). See lib/url-prefill.ts. Mount-only, and the param is removed from the address bar (all other params, UTMs
  // included, are left exactly as written), so a rerender, a refresh or a remount cannot apply it a second time.
  useEffect(() => {
    if (chatIntakeId) return
    const pending = takeDecisionPrefill()
    // Phase 3: /q (and the weekly email's CTA) lands here as /?q=1 -- focus the
    // input, then tidy the URL so a refresh does not re-trigger it.
    let focusRequested = false
    let urlPrefill: ReturnType<typeof readUrlDecisionPrefill> = null
    try {
      const { pathname, search, hash } = window.location
      const params = new URLSearchParams(search)
      focusRequested = params.get('q') === '1'
      urlPrefill = readUrlDecisionPrefill(search)
      const remove: string[] = []
      if (focusRequested) remove.push('q')
      if (hasDecisionParam(search)) remove.push('decision')
      if (remove.length) window.history.replaceState(null, '', urlWithoutParams(pathname, search, hash, remove))
    } catch {}
    const chosen = resolveFirstMessagePrefill({ sessionPrefill: pending, urlPrefill: urlPrefill?.text ?? null })
    if (chosen?.source === 'session') {
      setInput(chosen.text)
    } else if (chosen?.source === 'url' && urlPrefill && !inputRef.current?.value.trim() && claimUrlPrefill(chosen.text)) {
      setInput(chosen.text)
      prefillAppliedRef.current = chosen.text
      // This effect runs before NaturalIntakeClient's own captureFirstTouch() (child effects run first), so take the
      // first touch here (idempotent) -- otherwise the event would lack utm_medium. Reads the URL, which still has the UTMs.
      captureFirstTouch()
      track('decision_prefill_loaded', {
        surface: 'natural_intake', prefill_chars: chosen.text.length, prefill_truncated: urlPrefill.truncated,
        flow_version: flowVersionRef.current,
      })
    }
    // A prefilled link does not grab focus: on a phone that would raise the keyboard over the text and the button.
    if (chosen?.source === 'session' || focusRequested) setTimeout(() => inputRef.current?.focus(), 60)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Load the conversation this screen should show ──────────────────────────
  // Two cases share one effect, both mount-only (chatIntakeId is read at the
  // time this component mounts, not watched afterward — see the eslint
  // suppression below):
  //   - Brand-new chat (chatIntakeId null): no DB row exists yet, so just
  //     grab the fixed opening line — no round trip needed.
  //   - Resuming (chatIntakeId already set): this happens when "Let me add
  //     more first" sends the person back from DecisionCheckpoint —
  //     NaturalIntakeClient unmounts this component while on the checkpoint
  //     screen and remounts a fresh instance when it flips back to 'chat',
  //     so local state (bubbles, exchangeCount) starts empty even though
  //     the chat_intake row and its full history are untouched server-side.
  //     Re-fetch that transcript here so the conversation reappears instead
  //     of the screen looking like it started over.
  useEffect(() => {
    if (!chatIntakeId) {
      fetch('/api/chat-intake')
        .then(r => r.json())
        .then(d => setBubbles([{ role: 'quorum', content: d.openingLine }]))
        .catch(() => setBubbles([{ role: 'quorum', content: "What's going on?" }]))
        .finally(() => inputRef.current?.focus())
      return
    }

    let cancelled = false
    fetch(`/api/chat-intake?chatIntakeId=${chatIntakeId}`)
      .then(r => r.json())
      .then(d => {
        if (cancelled) return
        const msgs = (d.messages ?? []) as { role: 'user' | 'quorum'; content: string }[]
        if (msgs.length) {
          setBubbles(msgs.map(m => ({ role: m.role, content: m.content })))
        }
        if (typeof d.intake?.exchange_count === 'number') {
          setExchangeCount(d.intake.exchange_count)
        }
        // v7: bring back the brief and whatever Quorum was waiting on.
        const st = (d.intake?.decision_state ?? null) as ChatDecisionState | null
        if (st) {
          setBriefState(st)
          const p = st.pending
          if (p && st.phase !== 'done') {
            if (p.kind === 'playback')                          setQuick({ kind: 'playback', chips: p.chips })
            else if (p.kind === 'ask' || p.kind === 'smart_friend') setQuick({ kind: 'ask', slotKey: p.slotKey ?? null, chips: p.chips, card: p.card ?? null })
          }
        }
      })
      .catch(() => { /* worst case: hero shows briefly, chat still works from here */ })
      .finally(() => { if (!cancelled) inputRef.current?.focus() })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [bubbles, sending, closing])

  // v8: a card group appeared (once per question per turn). Ids and shape only — never wording.
  const shownKey = quick?.card ? `${quick.card.questionId}#${exchangeCount}` : null
  useEffect(() => {
    if (!shownKey || !quick?.card) return
    cardShownAt.current = Date.now()
    track('intake_card_group_shown', { ...cardShownProps(quick.card, exchangeCount), chat_intake_id: chatIntakeId ?? null, flow_version: flowVersionRef.current })
    track('intake_step_shown', { chat_intake_id: chatIntakeId ?? null, intake_step: exchangeCount, group_count: 1 + (quick.companion ? 1 : 0) + (quick.companion2 ? 1 : 0), flow_version: flowVersionRef.current, viewport: viewportBucket() , api_ms: lastApiMs.current || null})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKey])

  const send = useCallback(async (
    text: string,
    meta?: { kind: 'chip' | 'cards' | 'unknown' | 'declined' | 'playback_yes' | 'playback_no'; slotKey?: string | null; card?: ChatCardResponseMeta; companion?: { text: string; card: ChatCardResponseMeta }; companion2?: { text: string; card: ChatCardResponseMeta } },
    opts?: { enough?: boolean; walkthrough?: boolean; playbook?: string },
  ) => {
    const trimmed = text.trim()
    const enough  = !!opts?.enough
    if ((!trimmed && !enough) || sending || transitioning) return
    setRetryable(null)

    if (!enough) {
      setBubbles(prev => [...prev, { role: 'user', content: trimmed }])
      setInput('')
    }
    quickRef.current = quick
    // v8: typed (not tapped) while cards were showing — still an answer; record that they bypassed the cards.
    if (!enough && !meta && quick?.card) {
      track('intake_card_answered', { ...cardAnsweredProps(quick.card, { questionId: quick.card.questionId, responseType: 'free_text_only', selectedIds: [], usedFreeText: true }, exchangeCount + 1, Date.now() - cardShownAt.current), chat_intake_id: chatIntakeId ?? null })
      cardGroupsAnswered.current += 1
    }
    if (!chatStartedAt.current) chatStartedAt.current = Date.now()
    if (!enough) submissionsRef.current += 1
    setQuick(null)
    setSending(true)

    const apiStartedAt = Date.now()           // v14
    let apiStatus: number | null = null       // v14: null until the server answered (so a throw before that is a network failure)
    try {
      const res = await fetch('/api/chat-intake', {
        method:  'POST',
        // Phase 0 fix: previously no Authorization header here, so chat_intakes
        // (and, via the checkpoint, sessions) were created with user_id = null
        // even for signed-in people.
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({
          chatIntakeId,
          message:        enough ? undefined : trimmed,
          deviceId,
          extraExchanges: grantExtraExchanges,
          quickReply:     meta,
          action:         enough ? 'enough' : undefined,
          // Only meaningful on the very first message of a brand-new chat.
          walkthrough:    !chatIntakeId && (opts?.walkthrough ?? walkthrough) ? true : undefined,
          // v18: only meaningful on the very first message of a brand-new chat; the server validates it.
          starterPlaybook: !chatIntakeId ? opts?.playbook : undefined,
        }),
      })
      apiStatus = res.status
      lastApiMs.current = Date.now() - apiStartedAt
      const data = await res.json()
      if (typeof data?.flowVersion === 'string') flowVersionRef.current = data.flowVersion
      // Phase 3: the server says this device needs a linked email before a
      // new decision. Roll the optimistic bubble back and show the gate; the
      // typed text is put back so nothing is lost.
      if (res.status === 403 && data?.error === 'auth_required') {
        if (!enough) { setBubbles(prev => prev.slice(0, -1)); setInput(trimmed) }
        setServerGated(true)
        if (typeof data.decisionCount === 'number') setLocalCount(c => Math.max(c, data.decisionCount))
        return
      }
      if (!res.ok) { trackError('chat_turn', errorKindFromStatus(res.status), res.status); throw new Error(data?.error || 'Chat failed') }

      if (!chatIntakeId) {
        onChatIntakeId(data.chatIntakeId)
        // Phase 4: if this visit began from one of our emails (?n= was captured by
        // NotificationLandingTracker), the decision is attributable to it.
        let fromNotification: string | null = null
        try {
          fromNotification = sessionStorage.getItem('quorum_from_notification')
          if (fromNotification && !sessionStorage.getItem('quorum_notif_converted')) {
            sessionStorage.setItem('quorum_notif_converted', '1')
            track('notification_to_decision', { source: fromNotification })
          }
        } catch {}
        // Nov 2026: prefilled / prefill_edited only when the first message began as a ?decision= link (empty object otherwise).
        track('decision_started', { entry: 'chat', from_notification: fromNotification, flow_version: flowVersionRef.current, ...prefillSendProps(prefillAppliedRef.current, trimmed) })
      }
      retrySel.current = null
      retrySel2.current = null
      retrySel3.current = null
      setExchangeCount(data.exchangeCount)
      setBubbles(prev => [...prev, { role: 'quorum', content: data.quorumReply }])
      setBriefState((data.state ?? null) as ChatDecisionState | null)
      // The person chose "park this until I've decided that" at the dependency gate: file it on the Watchlist.
      // Once only (ref), and never blocks the reply — a failed park just means it isn't on the list yet.
      if (data.action === 'park') {
        const stPark = (data.state ?? {}) as ChatDecisionState
        if (stPark.dependency?.text && !parkedForDependencyRef.current) {
          parkedForDependencyRef.current = true
          setParkedDependency(stPark.dependency.text)
          void parkText(dependencyParkText(stPark.decisionStatement, stPark.dependency.text))
            .then(r => track('park_saved', { surface: 'chat_intake_gate', linked: r === 'saved' }))
        }
      }
      const qr = data.quickReplies as ChatQuickReplies | undefined
      setQuick(!data.readyToReflect && qr && qr.kind !== 'none' ? qr : null)
      // v9: was a grounded reflection shown above the question? (ids only: shown + the rejection reason, never the text)
      if (data.reflection && (data.action === 'ask' || data.action === 'smart_friend')) {
        track('intake_reflection_shown', {
          chat_intake_id: data.chatIntakeId ?? chatIntakeId ?? null,
          shown:          !!data.reflection.shown,
          reason:         data.reflection.reason ?? null,
          intake_step:    data.exchangeCount ?? null,
          flow_version:   data.flowVersion ?? flowVersionRef.current,
        })
      }

      if (data.readyToReflect) {
        // v4: no timer. The closing line stays on screen with the lean /
        // priority panel directly beneath it (or just a Continue button when
        // the unified session flag is off, since the chips only exist for it).
        // Preselects any earlier tap, so someone who came back via "Let me
        // add more first" doesn't have to pick everything again.
        const st      = (data.state ?? {}) as ChatDecisionState
        // v8 marker: the decision is ready for the Council. Stable ids and counts only — no wording.
        const ready = intakeReadiness(st)
        track('intake_council_ready', {
          chat_intake_id:      data.chatIntakeId ?? chatIntakeId ?? null,
          readiness_state:     ready.state,
          unknown_count:       ready.unknownCount,
          decision_category:   st.decisionKind ?? 'other',
          intake_step:         data.exchangeCount ?? null,
          card_groups_answered: cardGroupsAnswered.current,
          skipped_count:       st.skippedSlots?.length ?? 0,
          has_tension:         !!st.contradictions?.length,
          ms_to_ready:         chatStartedAt.current ? Date.now() - chatStartedAt.current : null,
          // v9: effort, reported separately so fewer chat turns can never disguise unchanged work.
          user_submissions:    submissionsRef.current,
          card_taps:           tapsRef.current,
          flow_version:        data.flowVersion ?? flowVersionRef.current,
          viewport:            viewportBucket(),
          stakes:              st.stakes ?? null,
          deferred_count:      st.deferredSlots?.length ?? 0,
          gap_count:           st.gapSlots?.length ?? 0,
          reflections_shown:   st.reflectionCount ?? 0,
        })
        // v9: no separate end-of-chat panel. The summary screen is the ONE confirmation and now also holds the lean +
        // priority taps, so the chat hands over straight away (the readiness line is stated there, in the same words).
        onReadyToReflect(data.chatIntakeId ?? chatIntakeId!)
      }
    } catch (err) {
      if (apiStatus === null) trackError('chat_turn', 'network', null)   // v14: the request never got an answer
      console.error('[ChatIntake] send failed:', err)
      setQuick(quickRef.current)   // put the tap-answers back so nothing is lost
      setBubbles(prev => [...prev, { role: 'quorum', content: "Sorry — something slipped. Your message is kept; tap Try again." }])
      setRetryable({ text: trimmed, meta, opts, drop: enough ? 1 : 2 })
    } finally {
      setSending(false)
      inputRef.current?.focus()
    }
  }, [chatIntakeId, deviceId, grantExtraExchanges, sending, transitioning, onChatIntakeId, quick, walkthrough])
  sendRef.current = send as unknown as (text: string, meta?: any, opts?: any) => Promise<void>

  function retryLast() {
    const r = retryable
    if (!r || sending) return
    setRetryable(null)
    setBubbles(prev => prev.slice(0, Math.max(0, prev.length - r.drop)))
    void sendRef.current?.(r.text, r.meta, r.opts)
  }

  // v7 — tap-answers. A chip is a complete answer; "Not sure" is data, not a failure.
  function tapChip(label: string) {
    if (!quick) return
    if (quick.kind === 'playback') {
      send(label, { kind: label === PLAYBACK_YES ? 'playback_yes' : 'playback_no' })
    } else {
      send(label, { kind: 'chip', slotKey: quick.slotKey ?? null })
    }
  }
  function tapNotSure() {
    send(UNKNOWN_REPLY_TEXT, { kind: 'unknown', slotKey: quick?.slotKey ?? null })
  }
  // v8 — a card group answer: the labels (+ their own words) become the chat message; the structured
  // selection travels beside it so Quorum keeps both. Analytics gets ids and counts only.
  function submitCards(
    group: CardGroupSpec, sel: CardSelection,
    companion?: CardGroupSpec | null, companionSel?: CardSelection | null,
    companion2?: CardGroupSpec | null, companion2Sel?: CardSelection | null,
  ) {
    const card = metaFor(group, sel)
    retrySel.current = sel
    retrySel2.current = companionSel ?? null
    retrySel3.current = companion2Sel ?? null
    track('intake_card_answered', { ...cardAnsweredProps(group, card, exchangeCount + 1, Date.now() - cardShownAt.current), chat_intake_id: chatIntakeId ?? null, flow_version: flowVersionRef.current })
    cardGroupsAnswered.current += 1
    const kind = card.responseType === 'not_sure' ? 'unknown'
      : card.responseType === 'prefer_not' || card.responseType === 'skip' ? 'declined' : 'cards'
    let message = serializeSelection(group, sel)
    let comp: { text: string; card: ChatCardResponseMeta } | undefined
    let comp2: { text: string; card: ChatCardResponseMeta } | undefined
    // v9/v11: every group's answer travels as ONE reply: the primary text, then each further group's text on its own line.
    for (const [g, gs, assign] of [
      [companion,  companionSel,  (v: { text: string; card: ChatCardResponseMeta }) => { comp = v }],
      [companion2, companion2Sel, (v: { text: string; card: ChatCardResponseMeta }) => { comp2 = v }],
    ] as const) {
      if (!g || !gs) continue
      const ctext = serializeSelection(g, gs)
      const cmeta = metaFor(g, gs)
      assign({ text: ctext, card: cmeta })
      message = `${message}\n${ctext}`
      track('intake_card_answered', { ...cardAnsweredProps(g, cmeta, exchangeCount + 1, Date.now() - cardShownAt.current), chat_intake_id: chatIntakeId ?? null, flow_version: flowVersionRef.current })
      cardGroupsAnswered.current += 1
    }
    send(message, { kind, slotKey: group.slotKey, card, ...(comp ? { companion: comp } : {}), ...(comp2 ? { companion2: comp2 } : {}) })
  }

  function tapEnough() {
    send('', undefined, { enough: true })
  }
  function editBriefRow(label: string) {
    setInput(`About ${label.toLowerCase()}: `)
    inputRef.current?.focus()
  }

  const canContinue = unified ? (!!leanPick && !!priorityPick && !savingLean) : !savingLean

  async function handleContinue() {
    if (!closing || !canContinue) return
    if (!unified) { onReadyToReflect(closing.chatIntakeId); return }
    if (!leanPick || !priorityPick) return

    setSavingLean(true)
    setLeanError(null)
    try {
      const res = await fetch('/api/chat-intake/lean', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatIntakeId:         closing.chatIntakeId,
          initialInstinct:      leanPick.value,
          optimizationPriority: priorityPick,
          label:                leanPick.isUnsure ? null : leanPick.fullLabel,
        }),
      })
      if (!res.ok) throw new Error('lean save failed')
      onReadyToReflect(closing.chatIntakeId)   // parent swaps this screen out
    } catch (err) {
      console.error('[ChatIntake] lean save failed:', err)
      setLeanError("That didn't save — tap Continue to try again.")
      setSavingLean(false)
    }
  }

  function handleAddMore() {
    setClosing(null)
    setLeanError(null)
    inputRef.current?.focus()
  }

  const chipStyle = (selected: boolean): CSSProperties => ({
    padding: '9px 14px', borderRadius: 999, fontSize: 14.5, lineHeight: 1.3,
    border: selected ? '1px solid var(--gold)' : '1px solid var(--border-mid)',
    background: selected ? 'var(--gold-dim)' : 'transparent',
    color: selected ? 'var(--text-1)' : 'var(--text-2)',
    cursor: 'pointer', textAlign: 'left',
  })

  // Item 6 plan, round 2 — extracted so the exact same input row can render
  // in two different places depending on `started`: inline in the hero
  // (right after the starter chips, so it's visible without scrolling
  // past anything) before the first message, and pinned to the screen
  // bottom once the thread view takes over. Same handlers/refs either way;
  // only its position in the tree changes, and the two spots are mutually
  // exclusive (started flips exactly once per visit), so there's no risk
  // of it ever rendering twice at once.
  // A ?decision= link puts someone else's scenario in the box. Until the visitor changes it, say so: people do not send
  // a situation that is not theirs, and nothing else on the screen tells them the text is meant to be edited.
  const prefillUnedited = !!prefillAppliedRef.current && input === prefillAppliedRef.current

  const inputForm = (
    <form
      onSubmit={e => { e.preventDefault(); send(input) }}
      style={{
        display: 'flex', flexDirection: 'column', gap: 8,
        padding: started ? '10px 16px calc(52px + env(safe-area-inset-bottom, 0px))' : '0',
        borderTop: started ? '1px solid var(--border-dim)' : 'none',
      }}
    >
      <div style={{ position: 'relative' }}>
      <textarea
        ref={inputRef}
        data-intro-target
        value={input}
        onChange={e => setInput(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input) }
        }}
        placeholder={
          transitioning ? 'Tap your answers above…'
          : started ? (quick?.chips.length ? 'Or type your own answer…' : 'Type here…')
          : walkthrough ? 'In a sentence — what\'s the decision?'
          : disagreeDoor ? DISAGREE_COPY.placeholder
          : 'Tell me what you\'re trying to decide… a rough version is fine'
        }
        rows={started ? 1 : 3}
        disabled={transitioning}
        style={{
          width: '100%', resize: 'none', maxHeight: started ? 120 : 168,
          padding: '11px 14px',
          paddingRight: !started && disagreeDoor ? 56 : undefined,   // room for the mic inside the box (disagree front door)
          borderRadius: 14, border: '1px solid var(--border-mid)',
          background: 'var(--bg-inset)', color: 'var(--text-1)',
          fontSize: 16, fontFamily: 'var(--font-body)',
          opacity: transitioning ? 0.6 : 1,
        }}
      />
      {/* Disagree front door: the mic lives INSIDE the box (the labelled "Or speak your decision" row is gone), so the box, the mic
          and the button are one object and the screen has one primary action. Same component, same handlers. bottom is 12, not 6: the wrapper
          is a few px taller than the textarea, and at 6 the button's edge pokes past the border (seen in a real browser). */}
      {!started && disagreeDoor && (
        <div style={{ position: 'absolute', right: 6, bottom: 12 }}>
          <VoiceInput compact onStart={handleVoiceStart} onTranscript={handleVoiceTranscript} />
        </div>
      )}
      </div>
      {/* v11: a short, vague first message means more follow-up questions. A one-line nudge — shown only while typing,
          only before the first send, and only when the message is still sparse — invites the options and the deadline
          up front. It never blocks sending and "a rough version is fine" still holds. */}
      {!started && prefillUnedited && (
        <div role="note" style={{ fontSize: 12.5, color: 'var(--text-3)', lineHeight: 1.45, textAlign: 'left' }}>
          This is a starting point from the link. Change it to fit your situation.
        </div>
      )}
      {!started && !walkthrough && input.trim().length >= 8 && scoreRichness(input).tier === 'sparse' && !prefillUnedited && (
        <div role="note" style={{ fontSize: 12.5, color: 'var(--text-3)', lineHeight: 1.45, textAlign: 'left' }}>
          Tip: add what you{'\u2019'}re choosing between, and any deadline {'\u2014'} you{'\u2019'}ll get fewer questions.
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        {started && <VoiceInput compact onStart={handleVoiceStart} onTranscript={handleVoiceTranscript} />}
        <button
          type="submit"
          disabled={sending || transitioning || !input.trim()}
          style={{
            flex: 1, maxWidth: started ? 140 : 'none', whiteSpace: 'nowrap', padding: '11px 18px', borderRadius: 14, border: 'none',
            background: input.trim() && !transitioning ? 'var(--gold)' : 'var(--border-dim)',
            color: input.trim() && !transitioning ? 'var(--bg-void)' : 'var(--text-4)',
            fontWeight: 600, fontSize: 15, cursor: input.trim() && !transitioning ? 'pointer' : 'default',
          }}
        >
          {started ? 'Send' : disagreeDoor ? DISAGREE_COPY.button : 'Help me decide →'}
        </button>
      </div>
      {/* Landing voice: a labelled row ("Or speak your decision") under the button instead of an unlabelled icon in the box's
          corner. On a phone, saying it is often easier than typing it. In the thread the compact icon stays beside Send. */}
      {!disagreeDoor && <>{!started && <VoiceInput onStart={handleVoiceStart} onTranscript={handleVoiceTranscript} />}</>}
      {/* Item 6 plan, Phase 1 — the classic home page's live bias detector
          (app/HomeClient.tsx) had no equivalent here at all. Same
          component, same two props, wired to this screen's own input
          state instead of HomeClient's `decision` state. */}
      <BehaviorAlerts decision={input} authToken={authToken} />
    </form>
  )

  // Shared inputs for every collapsed hero card's one-line summary — see
  // lib/hero-cards.ts's heroCardSummary.
  const heroSummaryInput = {
    sessionCount,
    mirrorUnlocked,
    patternDimensionsCount: patternDimensions.length,
  }

  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        maxWidth: 640,
        margin: '0 auto',
        width: '100%',
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      {/* ── Front door — restrained brand bar, not a marketing header ────
          Left group (wordmark + FAQ + Mirror) is deliberately clear of the
          top-right corner: ThemeToggle (globals.css .theme-toggle) is fixed
          at top:18/right:20 across the whole app, so nothing here competes
          with it for that space. */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '16px 20px 0',
      }}>
        <span style={{
          fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 500,
          letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--gold)',
        }}>
          Quorum
        </span>
        <span style={{ width: 1, height: 14, background: 'var(--border-dim)' }} />
        {/* v15: a returning visitor gets the two destinations by name (Desk is this screen). First visit keeps FAQ + Sign in. */}
        {deskActive && (
          <>
            <span aria-current="page" style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, letterSpacing: '0.05em', color: 'var(--text-1)' }}>Desk</span>
            <span style={{ width: 1, height: 14, background: 'var(--border-dim)' }} />
            <Link href="/mirror" onClick={() => track('nav_clicked', { to: 'mirror', surface: 'home' })} style={{
              fontFamily: 'var(--font-mono)', fontSize: 11.5, letterSpacing: '0.05em', color: 'var(--text-3)', textDecoration: 'none',
            }}>
              Mirror
            </Link>
            <span style={{ width: 1, height: 14, background: 'var(--border-dim)' }} />
          </>
        )}
        <button
          onClick={() => setFaqOpen(true)}
          style={{
            fontFamily: 'var(--font-mono)', fontSize: 11.5, letterSpacing: '0.05em',
            color: 'var(--text-3)', background: 'none', border: 'none', padding: 0, cursor: 'pointer',
          }}
        >
          FAQ
        </button>
        {deskActive && !hasEmail && (
          <>
            <span style={{ width: 1, height: 14, background: 'var(--border-dim)' }} />
            <Link href="/mirror" style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, letterSpacing: '0.05em', color: 'var(--text-3)', textDecoration: 'none' }}>
              Keep my record
            </Link>
          </>
        )}
        {!deskActive && <span style={{ width: 1, height: 14, background: 'var(--border-dim)' }} />}
        {!deskActive && <Link href="/mirror" style={{
          fontFamily: 'var(--font-mono)', fontSize: 11.5, letterSpacing: '0.05em',
          color: 'var(--text-3)', textDecoration: 'none',
        }}>
          {mirrorStatus && mirrorStatus.gateState !== 'auth' && mirrorStatus.sessionCount > 0
            ? `${mirrorStatus.sessionCount} decision${mirrorStatus.sessionCount === 1 ? '' : 's'}`
            : hasEmail ? 'Mirror'
            // Phase 0: an anonymous visitor with decisions on this device
            // used to see a bare "Sign in" -- say what signing in keeps.
            : historySessions.length > 0 ? 'Keep my record' : 'Sign in'}
        </Link>}
      </div>

      {faqOpen && <FAQModal onClose={() => setFaqOpen(false)} />}

      {/* Quiet, non-numeric progress — a dot trail, never "3 of 6". Only
          appears once the conversation is actually under way. */}
      {started && (
        <div style={{ display: 'flex', gap: 5, justifyContent: 'center', padding: '14px 0 4px' }}>
          {Array.from({ length: Math.min(exchangeCount + 1, 9) }).map((_, i) => (
            <div
              key={i}
              style={{
                width: 5, height: 5, borderRadius: 999,
                background: i <= exchangeCount ? 'var(--gold)' : 'var(--border-dim)',
                transition: 'background 0.4s ease',
              }}
            />
          ))}
        </div>
      )}

      {/* v7 — the decision brief, filling in as we talk. Collapsed by default. */}
      {started && <DecisionBriefPanel state={briefState} onEditRow={editBriefRow} />}

      {started ? (
        <div
          ref={scrollRef}
          style={{ flex: 1, overflowY: 'auto', padding: '12px 20px 8px', display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          {bubbles.map((b, i) => (
            <div
              key={i}
              style={{
                alignSelf:  b.role === 'user' ? 'flex-end' : 'flex-start',
                maxWidth:   '82%',
                padding:    '11px 15px',
                borderRadius: 16,
                fontSize:   15.5,
                lineHeight: 1.5,
                whiteSpace: 'pre-wrap',   // v9: a reflection sits on its own paragraph above the question
                background: b.role === 'user' ? 'var(--gold-dim)' : 'var(--bg-card)',
                color:      'var(--text-1)',
                border:     b.role === 'quorum' ? '1px solid var(--border-dim)' : 'none',
              }}
            >
              {b.role === 'quorum' && i === bubbles.length - 1 && !sending
                ? <TypewriterLine text={b.content} />
                : b.content}
            </div>
          ))}
          {sending && (
            <div style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 4, padding: '11px 15px' }}>
              {[0, 1, 2].map(i => (
                <div key={i} style={{
                  width: 6, height: 6, borderRadius: 999, background: 'var(--text-4)',
                  animation: `chatDotPulse 1.1s ${i * 0.15}s infinite ease-in-out`,
                }} />
              ))}
              {/* R1-2: a status line from the first second, worded as what is happening now (never as a finished stage). */}
              <span role="status" aria-live="polite" style={{ marginLeft: 8, fontSize: 12.5, color: 'var(--text-3)', lineHeight: 1.4 }}>
                {waitSecs >= 25 ? 'Still working \u2014 this is taking longer than usual.'
                  : waitSecs >= 10 ? 'Still working \u2014 a good question takes a moment.'
                  : !chatIntakeId ? 'Working out your first question\u2026'
                  : 'Thinking about your answer\u2026'}
              </span>
            </div>
          )}
          {retryable && !sending && (
            <button
              type="button"
              onClick={retryLast}
              style={{
                alignSelf: 'flex-start', padding: '8px 16px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                border: '1px solid var(--gold-dim)', background: 'rgba(201,168,76,0.12)', color: 'var(--gold)',
                cursor: 'pointer', fontFamily: 'inherit',
              }}
            >
              Try again
            </button>
          )}

          {/* v7 — tap-answers under Quorum's latest message. Each chip is a complete
              answer; typing stays available; "Not sure" is recorded as an unknown (and
              turned into a to-do) rather than re-asked. */}
          {quick?.card && !sending && !closing && (
            <ChatCardStep
              key={`${quick.card.questionId}-${exchangeCount}`}
              primary={quick.card}
              companion={quick.companion ?? null}
              companion2={quick.companion2 ?? null}
              initialPrimary={retrySel.current}
              initialCompanion={retrySel2.current}
              initialCompanion2={retrySel3.current}
              onTap={() => { tapsRef.current += 1 }}
              onSubmit={(sel, sel2, sel3) => submitCards(quick.card as CardGroupSpec, sel, quick.companion ?? null, sel2, quick.companion2 ?? null, sel3)}
              onFreeTextOpen={g => track('intake_card_freetext_opened', { question_id: g.questionId, slot_key: g.slotKey, chat_intake_id: chatIntakeId ?? null })}
              onCompanionShown={g => track('intake_card_group_shown', { ...cardShownProps(g, exchangeCount), chat_intake_id: chatIntakeId ?? null, flow_version: flowVersionRef.current, companion: true })}
            />
          )}
          {quick && !quick.card && quick.chips.length > 0 && !sending && !closing && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignSelf: 'flex-start', maxWidth: '92%' }}>
              {quick.chips.map(c => (
                <button key={c} type="button" onClick={() => tapChip(c)} style={chipStyle(false)}>{c}</button>
              ))}
              {quick.kind === 'ask' && (
                <button type="button" onClick={tapNotSure} style={{ ...chipStyle(false), color: 'var(--text-3)', borderStyle: 'dashed' }}>
                  {UNKNOWN_CHIP_LABEL}
                </button>
              )}
            </div>
          )}
          {/* "Not sure" is also offered on questions that have no tap-answers of their own. */}
          {quick && !quick.card && quick.kind === 'ask' && quick.chips.length === 0 && !sending && !closing && (
            <button type="button" onClick={tapNotSure} style={{ ...chipStyle(false), alignSelf: 'flex-start', color: 'var(--text-3)', borderStyle: 'dashed' }}>
              {UNKNOWN_CHIP_LABEL}
            </button>
          )}
          {/* Always-available exit for people who've said what they have to say. */}
          {exchangeCount >= 1 && !sending && !closing && !parkedDependency && quick?.kind !== 'playback' && (
            <button
              type="button"
              onClick={tapEnough}
              style={{
                alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0,
                fontSize: 13, color: 'var(--text-4)', cursor: 'pointer', textDecoration: 'underline',
              }}
            >
              {ENOUGH_LABEL}
            </button>
          )}

          {/* Dependency gate, "park this" outcome: the decision is on the Watchlist; offer to settle the one it hinges on.
              "That's enough" is hidden above, because wrapping up here would create a session for the parked decision. */}
          {parkedDependency && !sending && (
            <div style={{
              alignSelf: 'stretch', background: 'var(--bg-card)', border: '1px solid var(--border-dim)',
              borderRadius: 14, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10,
            }}>
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-2)', lineHeight: 1.5 }}>
                Want to work through <strong style={{ color: 'var(--text-1)' }}>{'\u201C'}{parkedDependency}{'\u201D'}</strong> now? It{'\u2019'}s the one that unlocks the other.
              </p>
              {onStartUpstream && (
                <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ fontSize: 13, padding: '9px 16px', minHeight: 40 }}
                    onClick={() => {
                      track('park_pivot_started', { surface: 'chat_intake_gate' })
                      onStartUpstream(upstreamPrefill(parkedDependency))
                    }}
                  >
                    Work through that now {'\u2192'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setParkedDependency(null)}
                    style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: 12.5, color: 'var(--text-4)', textDecoration: 'underline', textUnderlineOffset: 2 }}
                  >
                    Not now
                  </button>
                </div>
              )}
            </div>
          )}

          {/* v4 — end-of-chat panel: the lean + priority taps that used to be
              a separate screen after the checkpoint. Tap-only (no typing),
              both required before Continue, saved before the person ever sees
              Quorum's prediction (bias protection). */}
          {closing && (
            <div style={{
              alignSelf: 'stretch', background: 'var(--bg-card)',
              border: '1px solid var(--border-dim)', borderRadius: 16,
              padding: 16, display: 'flex', flexDirection: 'column', gap: 16,
            }}>
              {unified && (
                <>
                  <div>
                    <p style={{ fontSize: 14.5, fontWeight: 500, color: 'var(--text-1)', margin: '0 0 10px' }}>
                      Where are you leaning?
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {leanChoices.map((c, i) => (
                        <button
                          key={`${i}-${c.fullLabel}`}
                          type="button"
                          title={c.fullLabel}
                          onClick={() => setLeanPick(c)}
                          style={chipStyle(leanPick?.fullLabel === c.fullLabel)}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p style={{ fontSize: 14.5, fontWeight: 500, color: 'var(--text-1)', margin: '0 0 10px' }}>
                      What matters most here?
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {PRIORITIES.map(p => (
                        <button
                          key={p.value}
                          type="button"
                          onClick={() => setPriorityPick(p.value)}
                          style={chipStyle(priorityPick === p.value)}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              {leanError && (
                <p style={{ fontSize: 13, color: 'var(--text-3)', margin: 0 }}>{leanError}</p>
              )}
              <button
                type="button"
                disabled={!canContinue}
                onClick={handleContinue}
                style={{
                  padding: '13px 20px', borderRadius: 14, border: 'none', width: '100%',
                  background: canContinue ? 'var(--gold)' : 'var(--border-dim)',
                  color: canContinue ? 'var(--bg-void)' : 'var(--text-4)',
                  fontWeight: 600, fontSize: 15.5, cursor: canContinue ? 'pointer' : 'default',
                }}
              >
                {savingLean ? 'One moment…' : 'Continue'}
              </button>
              <button
                type="button"
                onClick={handleAddMore}
                style={{
                  background: 'none', border: 'none', padding: 0, margin: '-4px auto 0',
                  fontSize: 13, color: 'var(--text-4)', cursor: 'pointer', textDecoration: 'underline',
                }}
              >
                Add one more thing first
              </button>
            </div>
          )}
        </div>
      ) : (
        /* ── Hero — "Quorum is ready to think with me," not a blank chatbot.
            Devil's-advocate note (product docs, Sept 2026): a bare "type
            here" screen reads as "isn't this just ChatGPT?" within seconds.
            This hero is the fix — a short positioning line + what happens
            next (Council for the decisions worth it), not decoration (no
            gold borders/animation, per the same docs: "the premium feeling
            should come from clarity + confidence + restraint"). The literal
            first chat message (OPENING_LINE, shown once the thread starts)
            carries the fuller warm-welcome version of this same positioning
            as an actual paragraph — this headline is deliberately just the
            short prompt, not that whole paragraph blown up to display type,
            which would look like a wall of giant text. Replaced by the
            thread the moment the user sends their first message. ── */
        <div className="qi-hero" style={{
          flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column',
          alignItems: 'center', textAlign: 'center',
        }}>
          {/* Wrapped in its own `margin: auto 0` block, rather than putting
              justifyContent:'center' on the scrolling parent above — that
              combination (flex column + overflow:auto + justify-content:
              center) clips the top of the content once it's taller than the
              viewport in some browsers. This still centers the primary
              hero content vertically when it's short (a brand-new,
              anonymous visitor with nothing eligible below) and lets it
              scroll naturally once the optional blocks below make the
              screen taller (a returning user with hero cards, AuthPanel,
              and/or the reference section all present). */}
          <div className="qi-hero-stack" style={{ margin: 'auto 0', display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
            {deskActive ? (
              /* v15 Phase 2: the Decision Desk is the returning visitor's home. Due check-ins first; the box follows. */
              <DeskTop model={deskModel} signedIn={!!authToken || hasEmail} />
            ) : deskPending ? (
              <div aria-busy="true" style={{ minHeight: 120, display: 'flex', alignItems: 'center' }}>
                <p style={{ fontSize: 13, color: 'var(--text-4)', margin: 0 }}>Opening your desk…</p>
              </div>
            ) : disagreeDoor ? (
              /* Dec 2026: the disagree front door. The first five seconds should say this will disagree with you, not that it is helpful.
                 Copy lives in lib/front-door-copy.ts and obeys the same locks as the screens before it: no price, sign-up or timing
                 claim, nothing that says Quorum knows the person, and no "six advisors" in the sub-line. */
              <div>
                <h1 style={{
                  fontFamily: 'var(--font-display)', fontWeight: 400,
                  fontSize: 'clamp(24px, 6vw, 32px)', lineHeight: 1.28,
                  color: 'var(--text-1)', margin: '0 0 10px', maxWidth: 440, textWrap: 'balance',   // no one-word last line
                }}>
                  {DISAGREE_COPY.headline}
                </h1>
                <p style={{ fontSize: 14, color: 'var(--text-3)', lineHeight: 1.5, margin: '0 auto', maxWidth: 410 }}>
                  {DISAGREE_COPY.sub}
                </p>
              </div>
            ) : founderFrontDoor ? (
              /* v18: the first-visit message is consequential business decisions, sold as a repeatable review, not as advisors. The
                 product is not narrowed: the box takes anything, every category remains, and the last sentence says so. */
              <div>
                <h1 style={{
                  fontFamily: 'var(--font-display)', fontWeight: 400,
                  fontSize: 'clamp(24px, 6vw, 32px)', lineHeight: 1.28,
                  color: 'var(--text-1)', margin: '0 0 10px', maxWidth: 440,
                }}>
                  Review a hard business decision before you commit.
                </h1>
                <p style={{ fontSize: 14, color: 'var(--text-3)', lineHeight: 1.5, margin: '0 auto', maxWidth: 420 }}>
                  Quorum structures the decision, exposes the assumptions you are relying on, has independent perspectives challenge it, and gives you a documented brief. Then it tracks what happened. Anything you are weighing works too.
                </p>
              </div>
            ) : frontDoorV15 ? (
              /* v15 Phase 3: say what this is before anyone types. The Council is named here; the box is still the first
                 thing to act on, and the fuller explanation sits below it (components/FrontDoorExplainer.tsx). */
              <div>
                <h1 style={{
                  fontFamily: 'var(--font-display)', fontWeight: 400,
                  fontSize: 'clamp(24px, 6vw, 32px)', lineHeight: 1.28,
                  color: 'var(--text-1)', margin: '0 0 10px', maxWidth: 440,
                }}>
                  Bring a hard decision. Have it challenged, and remembered.
                </h1>
                <p style={{ fontSize: 14, color: 'var(--text-3)', lineHeight: 1.5, margin: '0 auto', maxWidth: 410 }}>
                  Six independent advisors and an Examiner pressure-test it. Quorum then checks back on what happened and, over time, shows you the patterns in how you decide.
                </p>
              </div>
            ) : (
            <div>
              <h1 style={{
                fontFamily: 'var(--font-display)', fontWeight: 400,
                fontSize: 'clamp(24px, 6vw, 32px)', lineHeight: 1.28,
                color: 'var(--text-1)', margin: '0 0 10px', maxWidth: 440,
              }}>
                What's the decision you're circling?
              </h1>
              <p style={{ fontSize: 14, color: 'var(--text-3)', lineHeight: 1.5, margin: '0 auto', maxWidth: 400 }}>
                Type it below. Quorum asks the questions that move it forward, then weighs your options.
              </p>
            </div>
            )}

            {gated && (
              <div style={{ width: '100%', maxWidth: 440 }}>
                <ConnectCard
                  mode="d3_gate"
                  surface="chat_hero"
                  decisionCount={localDecisionCount}
                  arm={gateArm}
                />
              </div>
            )}

            {/* Landing simplification — input first, everything else one tap away:
                input -> "Not sure what to say? Walk me through it · See examples".
                The six category chips, the "or type anything" hint and the
                "big calls and smaller ones" line now live in the examples panel. */}
            {/* One-tap start, out in front: the first thing to act on after the headline lines, before the box. Never a
                sign-in element. Hidden with the box when the returning-visitor gate is showing. */}
            {!gated && QUICK_START_POSITION === 'above' && (
              <div style={{ width: '100%', maxWidth: 440 }}>
                <IntakeQuickStarts onPick={handleQuickStart} disabled={sending} />
              </div>
            )}
            {!gated && deskActive && (
              <p style={{ width: '100%', maxWidth: 440, textAlign: 'left', fontSize: 12.5, color: 'var(--text-3)', margin: '4px 0 -8px' }}>
                Bring a decision
              </p>
            )}
            {!gated && (
            <div style={{ width: '100%', maxWidth: 440 }}>
              {inputForm}
            </div>
            )}

            {/* Privacy line sits directly under the decision box (and its voice row, which lives inside the form), so the
                reassurance is read at the moment someone is about to type. It moved up from the foot of the hero. */}
            <p style={{ fontSize: 11.5, color: 'var(--text-4)', letterSpacing: '0.02em', margin: '8px 0 12px' }}>
              Private · nothing is shared without your permission
            </p>

            {/* Round 4 (Nov 2026): the four example sentences are gone. The one-tap pills sit here, under the button (and under
                the voice row, which lives inside the form), so the box stays the first thing on the screen. They are the one
                fallback for "I can't put it into words". NEXT_PUBLIC_QUICK_START_POSITION=above puts them back out in front. */}
            {/* The earlier first-visit blocks (v18 founder rows, category pills, video + More examples, examples panel, explainer) are
                unchanged and still render when NEXT_PUBLIC_DISAGREE_FRONT_DOOR=off. */}
            {!disagreeDoor && (
            <>
            {/* v18: six founder decisions first-visit only; a returning visitor's home is the Desk. */}
            {!gated && founderFrontDoor && !deskActive && !deskPending && (
              <div style={{ width: '100%', maxWidth: 440, marginTop: 4 }}>
                <FounderStarters onPick={handleFounderStarter} disabled={sending} />
              </div>
            )}
            {!gated && QUICK_START_POSITION === 'below' && (
              <div style={{ width: '100%', maxWidth: 440, marginTop: founderFrontDoor && !deskActive ? 10 : -2 }}>
                <IntakeQuickStarts onPick={handleQuickStart} disabled={sending}
                  heading={founderFrontDoor && !deskActive ? 'Something else? Pick the kind of decision:' : undefined} />
              </div>
            )}

            {/* One quiet line: the intro video (only when the file is there, and not for someone who already has a few
                decisions on this device) and the longer list of examples. "Walk me through it" is gone: the pills do that job. */}
            {!gated && (
              <div style={{ width: '100%', maxWidth: 440, marginTop: -6 }}>
                <div style={{
                  display: 'flex', alignItems: 'baseline', justifyContent: 'center', flexWrap: 'wrap',
                  gap: '4px 8px', fontSize: 12.5, color: 'var(--text-3)', lineHeight: 1.5,
                }}>
                  <IntakeVideoLink decisionCount={localDecisionCount} />
                  <button
                    type="button"
                    onClick={toggleExamples}
                    aria-expanded={examplesOpen}
                    style={{ background: 'none', border: 'none', padding: 0, fontSize: 12.5, color: 'var(--text-3)', cursor: 'pointer', textDecoration: 'underline' }}
                  >
                    {examplesOpen ? 'Fewer examples' : 'More examples'}
                  </button>
                </div>
              </div>
            )}

            {!gated && examplesOpen && (
              <div style={{ width: '100%', maxWidth: 440, marginTop: -6 }}>
                <p style={{ fontSize: 11.5, color: 'var(--text-4)', lineHeight: 1.5, margin: '0 auto 10px', maxWidth: 360 }}>
                  For the big calls, and the smaller ones you keep circling.
                </p>
                <DecisionStarters compact label="Start from an example" onPick={handleExamplePick} />
                <p style={{ fontSize: 11, color: 'var(--text-4)', lineHeight: 1.5, margin: '10px auto 0', maxWidth: 360 }}>
                  Or type anything — just tell me who's involved, what you're
                  choosing, or what's making it hard.
                </p>
              </div>
            )}

            {/* v15 Phase 3: first visit only -- what happens, an example result, how it builds. Below the box on purpose. */}
            {(frontDoorV15 || founderFrontDoor) && !deskActive && !deskPending && <FrontDoorExplainer />}
            </>
            )}
            {/* SOURCE ORDER: these blocks sit after the v18 blocks only because several tests pin the first occurrence of the older blocks.
                On screen the order is box -> privacy line -> the blocks below, because the v18 region renders nothing when this door is on. */}
            {/* Dec 2026, the disagree front door. Above the fold, in this order: the box (above) -> the privacy line (above) -> ONE rotating
                example + the guided link -> the "Watch the intro" link -> "See an example result" and "How it builds as you use it",
                both collapsed. The social-proof pill is the site-wide VisitorCounter (app/layout.tsx), unchanged. Cut from this screen:
                the six founder rows, the six category pills (one tap away behind the guided link), "More examples" and its panel. */}
            {!gated && disagreeDoor && !deskActive && !deskPending && (
              <div style={{ width: '100%', maxWidth: 440, marginTop: 4 }}>
                <FrontDoorStarter onPick={handleFrontDoorStarter} onToggleGuided={toggleGuided} guidedOpen={guidedOpen} disabled={sending} />
                {guidedOpen && (
                  <div style={{ marginTop: 10 }}>
                    <IntakeQuickStarts
                      onPick={handleQuickStart}
                      disabled={sending}
                      heading={DISAGREE_COPY.guidedHeading}
                    />
                  </div>
                )}
              </div>
            )}
            {!gated && disagreeDoor && !deskActive && !deskPending && (
              <div style={{ width: '100%', maxWidth: 440, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <div style={{ fontSize: 12.5, color: 'var(--text-3)', lineHeight: 1.5 }}>
                  <IntakeVideoLink decisionCount={localDecisionCount} separator={false} />
                </div>
                <FrontDoorExplainer part="disclosures" />
              </div>
            )}

          </div>

          {/* v15 Phase 2: the rest of the Desk (undecided, unexamined, waiting, one honest cross-decision line, record stage). */}
          {deskActive && (
            <div style={{ width: '100%', maxWidth: 440, marginTop: 24 }}>
              <DeskBody model={deskModel} mirrorUnlocked={mirrorUnlocked} signedIn={!!authToken || hasEmail} />
            </div>
          )}

          {/* Item 6 plan, Phase 2 / round 2 — Mirror/status hero cards.
              Still at most two, picked dynamically (lib/hero-cards.ts), but
              now collapsed to a one-line summary by default
              (components/HeroCardCollapsible.tsx) rather than rendering
              full detail immediately — two full cards still read as
              crowded even at two instead of five. Each still applies its
              own internal gate too (e.g. CalibrationRevealCard needs ≥3
              paired outcomes) — being in this list means "eligible," not
              "guaranteed to have something to show once expanded." */}
          {heroCards.length > 0 && (
            <div style={{ width: '100%', maxWidth: 440, display: 'flex', flexDirection: 'column', marginTop: 28, textAlign: 'left' }}>
              {heroCards.map((id, i) => {
                const { title, summary, statusDot } = heroCardSummary(id, heroSummaryInput)
                const card = (() => {
                  switch (id) {
                    case 'memory-engine':
                      return (
                        <MemoryEngineStatus
                          sessionCount={sessionCount}
                          pendingOutcomes={pendingOutcomesCount}
                          decidedCount={decidedCount}
                          hasIdentity={hasEmail}
                          mirrorUnlocked={mirrorUnlocked}
                          foundingAvailable={mirrorStatus?.foundingAvailable}
                          onScrollToHistory={() => router.push('/mirror')}
                        />
                      )
                    case 'mirror-open-loop':
                      return <MirrorOpenLoopCard authToken={authToken} sessionCount={sessionCount} mirrorUnlocked={mirrorUnlocked} />
                    case 'pattern-surface':
                      return <PatternSurfaceCard authToken={authToken} sessionCount={sessionCount} />
                    case 'calibration-reveal':
                      return <CalibrationRevealCard authToken={authToken} mirrorUnlocked={mirrorUnlocked} />
                    case 'recurring-condition':
                      return <RecurringConditionCard dimensions={patternDimensions} sessionCount={sessionCount} />
                    default:
                      return null
                  }
                })()
                return (
                  <div key={id} style={{ borderTop: i > 0 ? '1px solid var(--border-dim)' : 'none' }}>
                    <HeroCardCollapsible title={title} summary={summary} statusDot={statusDot}>
                      {card}
                    </HeroCardCollapsible>
                  </div>
                )
              })}
            </div>
          )}

          {/* Phase 1 — Watchlist, back in the chat front door for signed-in
              people (it only ever existed in the classic HomeClient). Pulled
              forward from the Phase 2 plan because "Park it for later" at the
              end of a decision writes here; without a visible list that would
              feel like a black hole. Graduating an item drops its text into
              the chat input; the normal chat -> Council path takes it from
              there. Flag-gated and bearer-only, exactly as in HomeClient. */}
          {/* Phase 2/3 — reminders and the home-screen icon, both only once there
              are two decisions to remind about. PushEnablePrompt hides itself
              unless notifications are actually available and not dismissed. */}
          {authToken && sessionCount >= 2 && (
            <div style={{ width: '100%', maxWidth: 440, marginTop: 16, textAlign: 'left' }}>
              <PushEnablePrompt authToken={authToken} />
            </div>
          )}
          {!started && sessionCount >= 2 && (
            <div style={{ width: '100%', maxWidth: 440, marginTop: 16 }}>
              <AddToHomeScreenPrompt decisionCount={sessionCount} signedIn={!!authToken} />
            </div>
          )}

          {isWatchlistEnabled() && authToken && (
            <div style={{ width: '100%', maxWidth: 440, marginTop: 16, textAlign: 'left' }}>
              <WatchlistSection authToken={authToken} onGraduate={handleStarterPick} />
            </div>
          )}

          {/* Item 6 plan, Phase 3 — inline capture. Now clearly below the
              input (see the note above it) rather than above, so it reads
              as "you can do this later," not a gate in front of typing. */}
          {/* v10: a brand-new visitor has nothing to save yet, so the sign-in card is held back and the header
              "Sign in" link stays the way in. It still shows for anyone who already has decisions on this
              device (that is when "keep my record" is worth a tap). The first-Council result page has its own Save. */}
          {!hasEmail && historySessions.length > 0 && (
            <div style={{ width: '100%', maxWidth: 440, marginTop: 16, textAlign: 'left' }}>
              <AuthPanel userEmail={userEmail} onAuthenticated={onUserEmailChange} />
            </div>
          )}

          {/* Judgment Record, ported from app/HomeClient.tsx's flag-off
              version — same tabs/data, deliberately NOT HeroCardCollapsible's
              look (see components/JudgmentRecordStrip.tsx's own header
              comment for why). Renders nothing when there's no history yet. */}
          <JudgmentRecordStrip sessions={historySessions} onDeleteSession={onDeleteSession} />

          {/* Item 6 plan, Phase 4 — reference content: read-whenever, not
              core to the current task, so it's the last thing on the
              screen. Referral link removed from here entirely (round 2) —
              it now lives on the record page instead, after the person has
              actually been through a decision. Generous bottom padding
              matches inputForm's own bottom padding in the `started` state:
              globals.css's .visitor-counter pill is fixed at bottom:20/
              left:20 site-wide, and this is now the last scrollable content
              in the hero, so it needs the same clearance the input used to
              provide on its own. */}
          <div style={{
            width: '100%', maxWidth: 440, marginTop: 28,
            paddingBottom: 'calc(52px + env(safe-area-inset-bottom, 0px))',
          }}>
            {!deskActive && !deskPending && disagreeDoor && (
              <div style={{ marginBottom: 12 }}><FrontDoorExplainer part="steps" /></div>
            )}
            {!deskActive && <MeetTheCouncil />}
          </div>
        </div>
      )}

      {/* Input — pinned to the screen bottom once the thread view takes
          over (see inputForm's own definition above for the hero-state
          version, which renders inline instead). Voice and send sit below
          the textarea on a second row so neither crowds the other on
          narrow screens. */}
      {started && inputForm}

      <style jsx>{`
        .qi-hero       { padding: 24px 28px 32px; }
        .qi-hero-stack { gap: 20px; }
        @media (max-width: 480px) {
          .qi-hero       { padding: 12px 20px 24px; }
          .qi-hero-stack { gap: 14px; }
        }
        @keyframes chatDotPulse {
          0%, 60%, 100% { opacity: 0.25; transform: translateY(0); }
          30% { opacity: 1; transform: translateY(-2px); }
        }
      `}</style>
    </div>
  )
}
