// lib/first-visit-intro.ts
// ── First-visit brand introduction (pure logic) ─────────────────────────────────────────────────────────────────────
//
// A ~7 second full-screen brand film that plays ONCE for a brand-new visitor, then dissolves to the real product screen.
// This file holds everything that is not React: who counts as new, the pre-paint script, the "seen" flag, the copy and the
// timeline, so all of it can be tested without a browser.
//
// WHO SEES IT
//   Every genuinely new visitor, whatever link they arrived by (?scenario=, ?decision=, ?q=1, a shared link, a campaign).
//   Arriving with intent does not make someone a returning visitor. Returning means there is real evidence of a past visit.
//   NOT shown to: someone who has seen it (skipped or finished), someone signed in, anyone who already has a device id,
//   saved decisions, a cookie-banner choice or a theme choice on this browser, anyone who asked for reduced motion,
//   crawlers and automated browsers (so search previews and audits see the product, not a film), and browsers that cannot
//   remember anything (we could not honour "play once", so we do not play it).
//
// THE "SEEN" FLAG AND CONSENT (decision for whoever advises on compliance)
//   sessionStorage is always written, so a reload or a second tab in the same visit never replays it.
//   localStorage (the flag that survives the browser session) is written only when the visitor has allowed functional storage,
//   exactly like the device id: INTRO_SEEN_NEEDS_CONSENT = true.
//   Consequence: a visitor who never touches the cookie banner sees the intro again in each NEW browser session.
//   If the flag is treated like the theme preference (quorum_theme is already written with no consent gate), flip the constant
//   to false. That is the only line that changes.

import { hasFunctionalConsent } from '@/lib/storage'

export const INTRO_SEEN_KEY = 'quorum_intro_seen'
export const INTRO_SEEN_NEEDS_CONSENT = true
export const INTRO_DURATION_S = 7

// Existing keys that prove a past visit. Mirrors lib/storage.ts and the theme / consent components.
export const RETURNING_KEYS = {
  email:   'quorum_user_email',
  device:  'quorum_device_id',
  sessions: 'quorum_session_ids',
  consent: 'quorum_cookie_consent',
  theme:   'quorum_theme',
} as const

// ── Who is new ──────────────────────────────────────────────────────────────────────────────────────────────────────

export interface IntroEnv {
  path:          string
  /** Browser can write and read sessionStorage (we need it to honour play-once). */
  canRemember:   boolean
  seen:          boolean
  signedIn:      boolean
  hasDeviceId:   boolean
  savedDecisions: number
  hasConsentChoice: boolean
  hasThemeChoice:   boolean
  reducedMotion: boolean
  automated:     boolean
}

export type IntroReason =
  | 'play' | 'not_home' | 'cannot_remember' | 'seen' | 'signed_in' | 'returning' | 'reduced_motion' | 'automated'

export function decideIntro(env: IntroEnv): { play: boolean; reason: IntroReason } {
  if (env.path !== '/')        return { play: false, reason: 'not_home' }
  if (!env.canRemember)        return { play: false, reason: 'cannot_remember' }
  if (env.automated)           return { play: false, reason: 'automated' }
  if (env.reducedMotion)       return { play: false, reason: 'reduced_motion' }
  if (env.seen)                return { play: false, reason: 'seen' }
  if (env.signedIn)            return { play: false, reason: 'signed_in' }
  if (env.hasDeviceId || env.savedDecisions > 0 || env.hasConsentChoice || env.hasThemeChoice) return { play: false, reason: 'returning' }
  return { play: true, reason: 'play' }
}

const BOT_UA = /bot|crawl|spider|slurp|lighthouse|headless|preview|facebookexternalhit|whatsapp|telegram/i

/** Reads the browser. Never throws: any storage error means "cannot remember", which means "do not play". */
export function readIntroEnv(win: Window = window): IntroEnv {
  let ls: Storage | null = null
  let ss: Storage | null = null
  let canRemember = true
  try {
    ls = win.localStorage
    ss = win.sessionStorage
    ss.setItem('__q_probe', '1'); ss.removeItem('__q_probe')
  } catch { canRemember = false }
  const get = (s: Storage | null, k: string): string | null => { try { return s ? s.getItem(k) : null } catch { return null } }
  let savedDecisions = 0
  try {
    const raw = get(ls, RETURNING_KEYS.sessions)
    const arr = raw ? JSON.parse(raw) : []
    savedDecisions = Array.isArray(arr) ? arr.length : 0
  } catch { savedDecisions = 0 }
  let reducedMotion = false
  try { reducedMotion = !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { /* ignore */ }
  const nav = win.navigator
  return {
    path: win.location.pathname,
    canRemember,
    seen: !!(get(ls, INTRO_SEEN_KEY) || get(ss, INTRO_SEEN_KEY)),
    signedIn: !!get(ls, RETURNING_KEYS.email),
    hasDeviceId: !!get(ls, RETURNING_KEYS.device),
    savedDecisions,
    hasConsentChoice: !!get(ls, RETURNING_KEYS.consent),
    hasThemeChoice:   !!get(ls, RETURNING_KEYS.theme),
    reducedMotion,
    automated: !!nav?.webdriver || BOT_UA.test(nav?.userAgent ?? ''),
  }
}

/** Called when the intro ends, is skipped, or the page is left after it started. */
export function markIntroSeen(win: Window = window): void {
  try { win.sessionStorage.setItem(INTRO_SEEN_KEY, '1') } catch { /* ignore */ }
  try {
    if (!INTRO_SEEN_NEEDS_CONSENT || hasFunctionalConsent()) win.localStorage.setItem(INTRO_SEEN_KEY, '1')
  } catch { /* ignore */ }
}

// ── The pre-paint script ────────────────────────────────────────────────────────────────────────────────────────────
// Runs in <head> before first paint and stamps <html data-intro="1"> when the visitor is new. The overlay is in the server HTML
// but hidden by default; this attribute shows it, so a new visitor never sees the product flash before the film. It is the
// ES5 twin of readIntroEnv + decideIntro; tests/first-visit-intro.test.ts runs both over the same matrix and they must agree.
export const INTRO_ELIGIBILITY_SCRIPT = `(function(){try{
var d=document.documentElement,w=window,n=navigator;
if(location.pathname!=='/')return;
var ls=w.localStorage,ss=w.sessionStorage;
ss.setItem('__q_probe','1');ss.removeItem('__q_probe');
function g(s,k){try{return s.getItem(k)}catch(e){return null}}
if(n.webdriver||/${BOT_UA.source}/i.test(n.userAgent||''))return;
try{if(w.matchMedia&&w.matchMedia('(prefers-reduced-motion: reduce)').matches)return}catch(e){}
if(g(ls,'${INTRO_SEEN_KEY}')||g(ss,'${INTRO_SEEN_KEY}'))return;
if(g(ls,'${RETURNING_KEYS.email}')||g(ls,'${RETURNING_KEYS.device}')||g(ls,'${RETURNING_KEYS.consent}')||g(ls,'${RETURNING_KEYS.theme}'))return;
var s=g(ls,'${RETURNING_KEYS.sessions}');
if(s){try{var a=JSON.parse(s);if(a&&a.length>0)return}catch(e){}}
d.setAttribute('data-intro','1');
}catch(e){}})();`

// ── Copy ────────────────────────────────────────────────────────────────────────────────────────────────────────────
// No claims about speed, cost or sign-up (see the UNVERIFIED_CLAIM rule in tests/first-screen-conversion*.test.ts).
export const INTRO_COPY = {
  beat1:   { before: 'You have a ', em: 'decision.' },
  beat2:   { before: 'Look at it from ', em: 'another perspective.' },
  panels:  [['Growth', 'Control'], ['Speed', 'Certainty'], ['Risk', 'Reward'], ['Short-term', 'Long-term']] as Array<[string, string]>,
  beat3:   { before: 'Look for the ', em: 'patterns', after: ' behind it.' },
  word:    'QUORUM',
  tagline: 'Think independently. Decide more consciously.',
  skip:    'Skip',
  /** Read once by screen readers instead of the animated text. */
  aria:    'Welcome to Quorum. You have a decision. Look at it from another perspective. Look for the patterns behind it. Think independently. Decide more consciously.',
}

// ── The timeline (seconds from the moment the overlay appears) ──────────────────────────────────────────────────────
export const T = {
  chromeIn: [0.2, 0.9],
  h1In: [0.3, 1.3], h1Move: [2.0, 2.9], h1Out: [4.1, 4.8],
  arcDraw: [0.4, 2.0], arcFade: [4.0, 4.9],
  panelsIn: 2.2, panelStagger: 0.15, panelsIn_dur: 0.8, panelsOut: [4.0, 4.8],
  beat2In: [2.5, 3.1], beat2Out: [4.0, 4.5],
  beat3In: [4.2, 4.9],
  linesDraw: [4.1, 5.3], linesConverge: [5.3, 6.0],
  wordIn: [5.2, 6.0], tagIn: [5.6, 6.2],
  rootOut: [6.3, 7.0],
} as const

/** Sends the percentage-keyed keyframe a time in seconds sits at. Rounded to avoid float noise in the CSS. */
export const pct = (t: number): number => Math.round((t / INTRO_DURATION_S) * 100000) / 1000

/** Builds one @keyframes block from [time, declarations] stops; throws on an unordered or out-of-range timeline. */
export function keyframes(name: string, stops: Array<[number, string]>): string {
  let last = -1
  for (const [t] of stops) {
    if (t < 0 || t > INTRO_DURATION_S) throw new Error(`keyframes ${name}: ${t}s is outside 0..${INTRO_DURATION_S}`)
    if (t < last) throw new Error(`keyframes ${name}: stops must be in time order (${t} after ${last})`)
    last = t
  }
  // Pin explicit 0% and 100% stops. Without them the browser interpolates the gap between the last stop and 100% toward the
  // element's UNANIMATED style, which brought finished elements (the panels, the first headline) back in the last second.
  const pinned: Array<[number, string]> = [...stops]
  if (pinned[0][0] > 0) pinned.unshift([0, pinned[0][1]])
  if (pinned[pinned.length - 1][0] < INTRO_DURATION_S) pinned.push([INTRO_DURATION_S, pinned[pinned.length - 1][1]])
  return `@keyframes ${name}{${pinned.map(([t, decl]) => `${pct(t)}%{${decl}}`).join('')}}`
}
