// tests/v19-disagree-front-door.test.ts
// Dec 2026. The first-visit screen is rebuilt around one feeling: "this will disagree with me". Decisions pinned here:
//   - ONE primary action: the box and its button. No signup, no new sign-in element.
//   - ONE on-ramp above the fold: a single rotating example + a guided link (not zero, not six rows, not six pills).
//   - KEPT above the fold by decision: the social-proof pill, the "Watch the intro" link, "See an example result" and
//     "How it builds as you use it" (both collapsed by default).
//   - CUT from the first screen: the six founder rows, the six category pills (one tap away behind the guided link),
//     "More examples" and its panel, the labelled voice row (the mic moves inside the box).
//   - The copy locks are NOT lifted: "free" and "no sign-up" are not printed (the sign-in step before the Council is on by default).
//   - NEXT_PUBLIC_DISAGREE_FRONT_DOOR=off restores the v18 screen exactly.
// The render tests run the REAL ChatIntake component (server render, router stubbed), so they test what a visitor is sent.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'fs'
import { join } from 'path'
import { DISAGREE_COPY, ROTATING_STARTERS, nextStarterIndex } from '@/lib/front-door-copy'
import { FEEDER_STARTER, FOUNDER_STARTERS } from '@/lib/founder-starters'
import { isDisagreeFrontDoorEnabled } from '@/lib/feature-flags'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const stripComments = (code: string) => code.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
// The same lock the first-screen tests keep (kept verbatim; NOT lifted).
const UNVERIFIED_CLAIM = /\b(free|no\s*sign-?\s*up|no\s*signup|no\s*account|without\s+(an\s+)?account|\d+\s*(min|minute|minutes|sec|seconds)\b|in\s+minutes|instant(ly)?|guarantee[sd]?)\b/i

const FLAG = 'NEXT_PUBLIC_DISAGREE_FRONT_DOOR'
const saved = process.env[FLAG]
afterEach(() => { if (saved === undefined) delete process.env[FLAG]; else process.env[FLAG] = saved })

// ── the real screen, server-rendered ────────────────────────────────────────────────────────────────────────────────
let renderFirstVisit: () => string
beforeAll(async () => {
  ;(globalThis as any).React = React
  const { AppRouterContext } = await import('next/dist/shared/lib/app-router-context.shared-runtime')
  const { default: ChatIntake } = await import('@/components/ChatIntake')
  const router: any = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} }
  const props: any = {
    chatIntakeId: null, deviceId: 'd', grantExtraExchanges: false, onChatIntakeId() {}, onReadyToReflect() {}, authToken: null, userEmail: null,
    onUserEmailChange() {}, mirrorStatus: null, patternDimensions: [], pendingOutcomesCount: 0, decidedCount: 0, heroCards: [],
    historySessions: [], historyLoaded: true,
  }
  renderFirstVisit = () => renderToStaticMarkup(React.createElement(AppRouterContext.Provider, { value: router }, React.createElement(ChatIntake, props)))
})
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ')

describe('the switch', () => {
  it('is on by default and off only for "off" or "false"', () => {
    delete process.env[FLAG]
    expect(isDisagreeFrontDoorEnabled()).toBe(true)
    for (const v of ['on', '1', 'true', '', 'yes']) { process.env[FLAG] = v; expect(isDisagreeFrontDoorEnabled(), v).toBe(true) }
    for (const v of ['off', 'false']) { process.env[FLAG] = v; expect(isDisagreeFrontDoorEnabled(), v).toBe(false) }
  })
})

describe('the first five seconds (flag on): what a first-time visitor is sent', () => {
  it('leads with the disagreement headline, a sub-line, the box and ONE button', () => {
    delete process.env[FLAG]
    const t = text(renderFirstVisit())
    expect(t).toContain('Tell us what you\u2019ve already decided. We\u2019ll argue the other side.')
    expect(t).toContain('Independent perspectives pressure-test it and show you where they genuinely disagree. Anything you\u2019re weighing works.')
    expect(renderFirstVisit()).toContain('placeholder="I\u2019m about to\u2026 (a rough version is fine)"')
    expect(t).toContain('Challenge it \u2192')
    expect(t).not.toContain('Help me decide')
    expect(renderFirstVisit().match(/type="submit"/g)).toHaveLength(1)   // one primary action
  })
  it('keeps, above the fold: the example + guided link, the two collapsed rows, and the existing privacy line', () => {
    delete process.env[FLAG]
    const html = renderFirstVisit(); const t = text(html)
    for (const s of [DISAGREE_COPY.starterLead, FOUNDER_STARTERS[0].label, DISAGREE_COPY.guided, 'See an example result', 'How it builds as you use it', DISAGREE_COPY.privacy]) {
      expect(t, s).toContain(s)
    }
    // both rows are collapsed: their content is not in the page until opened
    expect(html.match(/aria-expanded="false"/g)!.length).toBeGreaterThanOrEqual(3)   // the two rows + the guided link
    expect(t).not.toContain('An invented example, to show the shape of a result')
    expect(t).not.toContain('One decision cannot say how you decide')
  })
  it('the order on the page is: headline, box, button, privacy line, example, the two rows, then the steps card', () => {
    delete process.env[FLAG]
    const t = text(renderFirstVisit())
    const at = (s: string) => { const i = t.indexOf(s); expect(i, s).toBeGreaterThan(-1); return i }
    const order = [at('We\u2019ll argue the other side.'), at('Challenge it'), at('Private \u00b7 nothing is shared'), at('Try this one:'),
      at('Answer one question at a time'), at('See an example result'), at('How it builds as you use it'), at('How a review works')]
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })
  it('cuts what the redesign cuts: no six rows, no six pills, no More examples, no labelled voice row', () => {
    delete process.env[FLAG]
    const t = text(renderFirstVisit())
    for (const gone of ['Or start with a decision founders bring', FOUNDER_STARTERS[1].label, FOUNDER_STARTERS[5].label, 'More examples', 'Start from an example',
      'Something else? Pick the kind of decision', 'Something smaller', 'Or speak your decision', 'Review a hard business decision before you commit']) {
      expect(t, gone).not.toContain(gone)
    }
  })
  it('the six category pills are one tap away behind the guided link, and nothing is sent by opening it', () => {
    const c = src('components/ChatIntake.tsx')
    expect(c).toContain('{guidedOpen && (')
    expect(c).toMatch(/function toggleGuided\(\) \{\s*if \(!guidedOpen\) track\('starter_opened', \{ placement: 'guided_link' \}\)\s*setGuidedOpen\(o => !o\)\s*\}/)
    expect(c).toContain('onToggleGuided={toggleGuided} guidedOpen={guidedOpen}')
  })
  it('adds nothing sign-in-ish above the box', () => {
    delete process.env[FLAG]
    const html = renderFirstVisit()
    const before = html.slice(0, html.indexOf('<textarea'))
    expect(before).not.toMatch(/Sign up|Create (an )?account|Connect your|magic link/i)
  })
})

describe('kept by decision: the social pill and the intro link', () => {
  it('the social-proof pill is the site-wide VisitorCounter, still mounted in the layout and untouched', () => {
    expect(src('app/layout.tsx')).toContain('<VisitorCounter />')
    expect(src('components/VisitorCounter.tsx')).toContain('people already here')
    expect(stripComments(src('components/ChatIntake.tsx'))).not.toMatch(/people already here/i)   // the earlier rule: it lives outside ChatIntake
  })
  it('"Watch the intro" is in the hero, alone (no dangling separator), and is still self-hiding when the file is not deployed', () => {
    const c = src('components/ChatIntake.tsx')
    expect(c).toContain('<IntakeVideoLink decisionCount={localDecisionCount} separator={false} />')
    const v = src('components/IntakeVideoLink.tsx')
    expect(v).toContain('{separator && <span aria-hidden="true">\u00b7</span>}')
    expect(v).toContain("fetch(INTRO_VIDEO_SRC, { method: 'HEAD' })")
    expect(v).toContain('if (hidden || !available) return null')
  })
  it('the two collapsed rows come from the existing explainer, closed by default, with their existing labels and events', () => {
    const f = src('components/FrontDoorExplainer.tsx')
    expect(f).toContain('const [open, setOpen] = useState(false)')
    expect(f).toContain('<Disclosure label="See an example result" section="example">')
    expect(f).toContain('<Disclosure label="How it builds as you use it" section="compounding">')
    expect(f).toContain("track('front_door_section_opened', { section })")
    expect(src('components/ChatIntake.tsx')).toContain('<FrontDoorExplainer part="disclosures" />')
    expect(src('components/ChatIntake.tsx')).toContain('<FrontDoorExplainer part="steps" />')
  })
})

describe('the explainer renders in parts, and "all" is exactly what it was', () => {
  const f = src('components/FrontDoorExplainer.tsx')
  it('default is "all"; the steps card is hidden for "disclosures"; the rows are hidden for "steps"', () => {
    expect(f).toContain("part = 'all'")
    expect(f).toContain("{part !== 'disclosures' && <div style={{ ...card, padding: '16px 16px 6px' }}>")
    expect(f).toContain("{part !== 'steps' && <>")
  })
})

describe('the mic lives inside the box', () => {
  it('compact mic inside the textarea wrapper for this door; the labelled row only for the earlier screens', () => {
    const c = src('components/ChatIntake.tsx')
    expect(c).toMatch(/\{!started && disagreeDoor && \(\s*<div style=\{\{ position: 'absolute', right: 6, bottom: 12 \}\}>\s*<VoiceInput compact/)
    expect(c).toContain('{!disagreeDoor && <>{!started && <VoiceInput onStart={handleVoiceStart} onTranscript={handleVoiceTranscript} />}</>}')
    expect(c).toContain("paddingRight: !started && disagreeDoor ? 56 : undefined")   // text never runs under the icon
  })
})

describe('the one rotating example', () => {
  it('rotates the six founder decisions in their agreed order, then the quieter seventh, and wraps', () => {
    expect(ROTATING_STARTERS.map(s => s.id)).toEqual([...FOUNDER_STARTERS.map(s => s.id), FEEDER_STARTER.id])
    expect(ROTATING_STARTERS[0].label).toBe('Should we raise funding now or continue bootstrapping?')
    const seen: number[] = []; let i = 0
    for (let k = 0; k < ROTATING_STARTERS.length; k++) { seen.push(i); i = nextStarterIndex(i) }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6]); expect(i).toBe(0)
  })
  it('the helper is safe for bad input', () => {
    expect(nextStarterIndex(Number.NaN)).toBe(1); expect(nextStarterIndex(-1)).toBe(0); expect(nextStarterIndex(99)).toBe(((99 % 7) + 1) % 7)
    expect(nextStarterIndex(3, 0)).toBe(0)
  })
  it('a tap sends the sentence plus its playbook like a typed first message; the refresh sends nothing; both are plain buttons', () => {
    const c = src('components/ChatIntake.tsx')
    expect(c).toContain("track('starter_picked', { placement: 'front_door_line', example: st.id, position: 'above' })")
    expect(c).toMatch(/function handleFrontDoorStarter\(st: FounderStarter\) \{[\s\S]*?void send\(st\.text, undefined, \{ playbook: st\.playbook \}\)/)
    const s = src('components/FrontDoorStarter.tsx')
    expect(s).toContain("track('starter_cycled', { position: idx })")
    expect(s).toContain('onClick={() => onPick(s)}')
    expect(s.match(/<button/g)).toHaveLength(3)
    expect(s).toContain('minHeight: 48')
    expect(s).toContain('disabled={disabled}')
    expect(s).toContain('const [idx, setIdx] = useState(0)')      // same first example on server and client: no hydration mismatch
  })
  it('the refresh event is registered where events must be', () => {
    expect(src('lib/track.ts')).toContain("'starter_cycled'")
    expect(src('app/api/events/route.ts')).toContain("'starter_cycled'")
  })
})

describe('copy: the locks are NOT lifted', () => {
  it('nothing in the new copy or the new component claims price, sign-up or time, or says "free" or "no sign-up"', () => {
    expect(JSON.stringify(DISAGREE_COPY)).not.toMatch(UNVERIFIED_CLAIM)
    expect(stripComments(src('components/FrontDoorStarter.tsx'))).not.toMatch(UNVERIFIED_CLAIM)
    expect(stripComments(src('lib/front-door-copy.ts'))).not.toMatch(UNVERIFIED_CLAIM)
    expect(text(renderFirstVisit())).not.toMatch(UNVERIFIED_CLAIM)    // the whole screen a visitor is sent
  })
  it('the sub-line sells independent perspectives, not "six advisors" (the v18 decision), and never says Quorum knows the person', () => {
    expect(DISAGREE_COPY.sub).not.toMatch(/\bsix\b|advisors?\b/i)
    expect(JSON.stringify(DISAGREE_COPY)).not.toMatch(/\bknows? you\b|\bunderstands? you\b|\bpredicts? (you|your)\b/i)
  })
  it('the lock regex is still in force in the five earlier test files (nobody lifted it by accident)', () => {
    for (const f of ['first-screen-conversion', 'first-screen-conversion-2', 'first-screen-conversion-3', 'v15-journey', 'v18-founder-positioning']) {
      expect(src(`tests/${f}.test.ts`), f).toContain('UNVERIFIED_CLAIM = /\\b(free|no\\s*sign-?\\s*up')
    }
  })
  it('the reason is recorded where the next person will look: the sign-in step before the Council is on by default', () => {
    expect(src('lib/front-door-copy.ts')).toContain('components/ConveneGate.tsx')
    expect(src('lib/convene-gate.ts')).toContain("return !(v === 'off' || v === '0' || v === 'false' || v === 'disabled' || v === 'no')")
  })
})

describe('rollback: NEXT_PUBLIC_DISAGREE_FRONT_DOOR=off is the v18 screen', () => {
  it('renders the v18 headline, six rows, pills, "More examples", the labelled mic row and the explainer, and none of the new door', () => {
    process.env[FLAG] = 'off'
    const html = renderFirstVisit(); const t = text(html)
    for (const s of ['Review a hard business decision before you commit.', 'Or start with a decision founders bring', FOUNDER_STARTERS[3].label,
      'Something else? Pick the kind of decision', 'More examples', 'Help me decide', 'How a review works', 'See an example result']) expect(t, s).toContain(s)
    for (const s of ['argue the other side', 'Challenge it', 'Try this one:', 'Answer one question at a time']) expect(t, s).not.toContain(s)
    expect(html).toContain('placeholder="Tell me what you&#x27;re trying to decide\u2026 a rough version is fine"')
  })
})

describe('what did not change', () => {
  it('the returning visitor\'s home (the Desk) and the box wiring are untouched', () => {
    const c = src('components/ChatIntake.tsx')
    expect(c).toContain('<DeskTop model={deskModel} signedIn={!!authToken || hasEmail} />')
    expect(c).toContain('{!gated && (\n            <div style={{ width: \'100%\', maxWidth: 440 }}>\n              {inputForm}')
    expect(c).toContain('data-intro-target')     // the first-visit film still hands off to this input
  })
})
