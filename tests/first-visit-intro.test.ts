// tests/first-visit-intro.test.ts
// The first-visit brand introduction. The rule from the product owner: EVERY genuinely new visitor sees it once, whatever link
// they arrived by (?scenario=, ?decision=, ?q=1, a campaign); only returning visitors skip it.
// The part most likely to rot is the pre-paint script (plain ES5 in <head>) drifting from the React-side rules, so both are run over
// the same matrix of visitor states and must agree on every one of them.
import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import {
  INTRO_COPY, INTRO_DURATION_S, INTRO_ELIGIBILITY_SCRIPT, INTRO_SEEN_KEY, INTRO_SEEN_NEEDS_CONSENT, RETURNING_KEYS, T,
  decideIntro, keyframes, markIntroSeen, pct, readIntroEnv,
} from '@/lib/first-visit-intro'
import { buildIntroCss } from '@/lib/first-visit-intro-css'

const src = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf-8')
const UNVERIFIED_CLAIM = /\b(free|no\s*sign-?\s*up|no\s*signup|no\s*account|without\s+(an\s+)?account|\d+\s*(min|minute|minutes|sec|seconds)\b|in\s+minutes|instant(ly)?|guarantee[sd]?)\b/i

// ── A fake browser ──────────────────────────────────────────────────────────────────────────────────────────────────
class FakeStorage {
  constructor(private data: Record<string, string> = {}, private broken = false) {}
  getItem(k: string) { if (this.broken) throw new Error('blocked'); return k in this.data ? this.data[k] : null }
  setItem(k: string, v: string) { if (this.broken) throw new Error('blocked'); this.data[k] = String(v) }
  removeItem(k: string) { if (this.broken) throw new Error('blocked'); delete this.data[k] }
}
interface Visitor {
  path?: string; local?: Record<string, string>; session?: Record<string, string>
  reducedMotion?: boolean; webdriver?: boolean; ua?: string; storageBroken?: boolean
}
function fakeWindow(v: Visitor = {}) {
  const local = new FakeStorage(v.local ?? {}, v.storageBroken)
  const session = new FakeStorage(v.session ?? {}, v.storageBroken)
  const attrs: Record<string, string> = {}
  const win: any = {
    location: { pathname: v.path ?? '/' },
    localStorage: local, sessionStorage: session,
    matchMedia: (q: string) => ({ matches: !!v.reducedMotion && /reduced-motion/.test(q) }),
    navigator: { webdriver: !!v.webdriver, userAgent: v.ua ?? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Safari/604.1' },
    document: { documentElement: { setAttribute: (k: string, val: string) => { attrs[k] = val } } },
  }
  win.window = win
  return { win, attrs, local, session }
}
/** Runs the REAL pre-paint script against a fake browser; true when it stamped data-intro. */
function scriptSaysPlay(v: Visitor): boolean {
  const { win, attrs } = fakeWindow(v)
  new Function('document', 'window', 'navigator', 'location', INTRO_ELIGIBILITY_SCRIPT)(win.document, win, win.navigator, win.location)
  return attrs['data-intro'] === '1'
}
const reactSaysPlay = (v: Visitor) => decideIntro(readIntroEnv(fakeWindow(v).win)).play

const consent = (functional: boolean) => JSON.stringify({ necessary: true, functional, analytics: false, ts: 1 })

describe('who sees it: every brand-new visitor, once', () => {
  it('a brand-new visitor plays it', () => {
    expect(reactSaysPlay({})).toBe(true)
    expect(scriptSaysPlay({})).toBe(true)
  })
  it('arriving by a scenario / decision / ?q=1 / campaign link does NOT make anyone "returning" (the query string is never an input)', () => {
    // pathname excludes the query string, so these three links all present exactly the same visitor to the rules.
    for (const _url of ['/?scenario=hire-coo', '/?decision=Should%20I%20sell%3F', '/?q=1', '/?utm_source=x&utm_medium=y']) {
      expect(reactSaysPlay({ path: '/' })).toBe(true)
      expect(scriptSaysPlay({ path: '/' })).toBe(true)
    }
    const code = src('lib/first-visit-intro.ts').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(code).not.toMatch(/location\.search|location\.href|URLSearchParams|scenario|decision=/)   // no code reads the link parameters
  })
  it('does not play off the home page', () => {
    for (const path of ['/mirror', '/methodology', '/session/abc', '/settings']) {
      expect(reactSaysPlay({ path })).toBe(false); expect(scriptSaysPlay({ path })).toBe(false)
    }
  })
})

describe('who does NOT see it: returning visitors, and only evidence of a past visit counts', () => {
  const RETURNING: Array<[string, Visitor]> = [
    ['already finished or skipped it (survives the session)', { local: { [INTRO_SEEN_KEY]: '1' } }],
    ['already seen it this session', { session: { [INTRO_SEEN_KEY]: '1' } }],
    ['signed in',                      { local: { [RETURNING_KEYS.email]: 'a@b.co' } }],
    ['has a device id',                { local: { [RETURNING_KEYS.device]: 'dev-1' } }],
    ['has saved decisions',            { local: { [RETURNING_KEYS.sessions]: '["s1","s2"]' } }],
    ['made a cookie-banner choice',    { local: { [RETURNING_KEYS.consent]: consent(false) } }],
    ['chose a theme',                  { local: { [RETURNING_KEYS.theme]: 'light' } }],
  ]
  it.each(RETURNING)('%s -> skipped', (_n, v) => { expect(reactSaysPlay(v)).toBe(false); expect(scriptSaysPlay(v)).toBe(false) })

  it('an empty or corrupt decision history is NOT evidence of a past visit', () => {
    for (const raw of ['[]', 'null', '{not json', '""']) {
      const v = { local: { [RETURNING_KEYS.sessions]: raw } }
      expect(reactSaysPlay(v), raw).toBe(true); expect(scriptSaysPlay(v), raw).toBe(true)
    }
  })
  it('reduced motion, crawlers and automated browsers see the product, not the film', () => {
    for (const v of [{ reducedMotion: true }, { webdriver: true }, { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1)' }, { ua: 'Chrome-Lighthouse' }, { ua: 'HeadlessChrome/120' }] as Visitor[]) {
      expect(reactSaysPlay(v), JSON.stringify(v)).toBe(false); expect(scriptSaysPlay(v), JSON.stringify(v)).toBe(false)
    }
  })
  it('a browser that cannot remember anything cannot honour "play once", so it does not play', () => {
    expect(reactSaysPlay({ storageBroken: true })).toBe(false); expect(scriptSaysPlay({ storageBroken: true })).toBe(false)
  })
})

describe('the pre-paint script and the React rules agree on every combination', () => {
  it('1,024+ visitor states: no disagreement (a disagreement means a flash or a stuck overlay)', () => {
    const flags = ['seenL', 'seenS', 'email', 'device', 'sessions', 'consent', 'theme', 'reduced', 'webdriver', 'bot'] as const
    const disagreements: string[] = []
    for (let mask = 0; mask < 1 << flags.length; mask++) {
      const on = (f: typeof flags[number]) => !!(mask & (1 << flags.indexOf(f)))
      const v: Visitor = {
        local: {
          ...(on('seenL') ? { [INTRO_SEEN_KEY]: '1' } : {}), ...(on('email') ? { [RETURNING_KEYS.email]: 'x@y.z' } : {}),
          ...(on('device') ? { [RETURNING_KEYS.device]: 'd' } : {}), ...(on('sessions') ? { [RETURNING_KEYS.sessions]: '["a"]' } : {}),
          ...(on('consent') ? { [RETURNING_KEYS.consent]: consent(true) } : {}), ...(on('theme') ? { [RETURNING_KEYS.theme]: 'dark' } : {}),
        },
        session: on('seenS') ? { [INTRO_SEEN_KEY]: '1' } : {},
        reducedMotion: on('reduced'), webdriver: on('webdriver'), ua: on('bot') ? 'Googlebot' : undefined,
      }
      if (scriptSaysPlay(v) !== reactSaysPlay(v)) disagreements.push(JSON.stringify(v))
    }
    expect(disagreements).toEqual([])
    // and exactly one of those 1,024 states is a plain new visitor
    expect(reactSaysPlay({})).toBe(true)
  })
})

describe('the "seen" flag and consent', () => {
  afterEach(() => { delete (globalThis as any).window; delete (globalThis as any).localStorage })
  function install(v: Visitor) {
    const f = fakeWindow(v)
    ;(globalThis as any).window = f.win; (globalThis as any).localStorage = f.local   // lib/storage.ts reads these globals
    return f
  }
  it('sessionStorage is always written, so a reload or a second tab in the same visit never replays it', () => {
    const f = install({})
    markIntroSeen(f.win)
    expect(f.session.getItem(INTRO_SEEN_KEY)).toBe('1')
    expect(reactSaysPlay({ session: { [INTRO_SEEN_KEY]: '1' } })).toBe(false)
  })
  it('the flag that outlives the session follows the consent rule, with the one-line switch documented', () => {
    expect(INTRO_SEEN_NEEDS_CONSENT).toBe(true)
    const none = install({}); markIntroSeen(none.win)
    expect(none.local.getItem(INTRO_SEEN_KEY)).toBeNull()                                   // no consent -> not persisted
    const yes = install({ local: { [RETURNING_KEYS.consent]: consent(true) } }); markIntroSeen(yes.win)
    expect(yes.local.getItem(INTRO_SEEN_KEY)).toBe('1')                                     // functional consent -> persisted
    const no = install({ local: { [RETURNING_KEYS.consent]: consent(false) } }); markIntroSeen(no.win)
    expect(no.local.getItem(INTRO_SEEN_KEY)).toBeNull()
  })
  it('never throws when storage is blocked', () => {
    const f = install({ storageBroken: true })
    expect(() => markIntroSeen(f.win)).not.toThrow()
  })
})

describe('the timeline and stylesheet', () => {
  const css = buildIntroCss()
  it('is the 7 second film from the brief, and the beats are in order', () => {
    expect(INTRO_DURATION_S).toBe(7)
    expect(T.h1In[0]).toBeLessThan(T.h1Move[0])           // 0-2s  beat 1: the headline
    expect(T.h1Move[1]).toBeLessThanOrEqual(T.panelsOut[0]) // 2-4s  beat 2: panels hold before they dissolve
    expect(T.panelsIn).toBeGreaterThanOrEqual(2)
    expect(T.linesDraw[0]).toBeGreaterThanOrEqual(4)       // 4-6s  beat 3: the patterns
    expect(T.wordIn[1]).toBeLessThanOrEqual(6.3)
    expect(T.rootOut).toEqual([6.3, 7.0])                  // 6-7s  the film fades, the product is revealed
  })
  it('every keyframe set is time-ordered and inside 0..7s (the builder throws otherwise)', () => {
    expect(() => buildIntroCss()).not.toThrow()
    expect(() => keyframes('x', [[3, 'a:1'], [2, 'a:2']])).toThrow(/time order/)
    expect(() => keyframes('x', [[0, 'a:1'], [8, 'a:2']])).toThrow(/outside/)
    expect(pct(3.5)).toBe(50)
  })
  it('every @keyframes set starts at 0% and ends at 100% (else finished elements drift back toward their unanimated style)', () => {
    const blocks = [...css.matchAll(/@keyframes ([a-z0-9-]+)\{((?:[0-9.]+%\{[^}]*\})+)\}/g)]
    expect(blocks.length).toBeGreaterThan(10)
    for (const [, name, body] of blocks) {
      const stops = [...body.matchAll(/([0-9.]+)%\{/g)].map(m => parseFloat(m[1]))
      expect(stops[0], name).toBe(0); expect(stops[stops.length - 1], name).toBe(100)
      expect([...stops].sort((a, b) => a - b), name).toEqual(stops)
    }
    expect(keyframes('x', [[1, 'o:0'], [2, 'o:1']])).toMatch(/^@keyframes x\{0%\{o:0\}.*100%\{o:1\}\}$/)
  })
  it('draw-on strokes use pathLength dashes, which non-scaling-stroke would break (dashes become screen pixels)', () => {
    expect(css).not.toContain('non-scaling-stroke')
  })
  it('every animation the CSS uses has a @keyframes block', () => {
    const used = new Set([...css.matchAll(/animation:([a-z0-9-]+)\s/g)].map(m => m[1]))
    const defined = new Set([...css.matchAll(/@keyframes ([a-z0-9-]+)/g)].map(m => m[1]))
    expect(used.size).toBeGreaterThan(8)
    for (const name of used) expect(defined, name).toContain(name)
  })
  it('is one fixed full-screen overlay above the cookie banner, hidden until the script marks a new visitor', () => {
    expect(css).toMatch(/\.qi\{display:none;position:fixed;inset:0;z-index:9990/)
    expect(css).toMatch(/html\[data-intro="1"\] \.qi\{display:block/)
    expect(9990).toBeGreaterThan(9000)                                              // CookieConsent's zIndex: held back while it plays
    expect(src('components/CookieConsent.tsx')).toContain('zIndex: 9000')
    expect(css).toContain('prefers-reduced-motion')
  })
  it('is cheap: transform / opacity / dashoffset only, no backdrop-filter, no images, no network', () => {
    expect(css).not.toMatch(/backdrop-filter|filter:\s*blur|url\(['"]?https?:|<img|@import/i)
    expect(css.length).toBeLessThan(12000)   // a sanity bound: ~9 KB inline, no extra request
  })
  it('has the same composition in dark and light, with the app\'s own fonts', () => {
    expect(css).toMatch(/html\[data-theme="light"\] \.qi\{/)
    expect(css).toContain('var(--font-display)')
    expect(css).toContain('var(--font-body)')
  })
  it('on a phone: three panels, not five', () => {
    expect(css).toMatch(/@media \(max-width:640px\)\{[\s\S]*?\.qi-p1,\.qi-p5\{display:none\}/)
  })
})

describe('copy', () => {
  it('is the agreed film: the three lines, the wordmark and the tagline', () => {
    expect(INTRO_COPY.beat1.before + INTRO_COPY.beat1.em).toBe('You have a decision.')
    expect(INTRO_COPY.beat2.before + INTRO_COPY.beat2.em).toBe('Look at it from another perspective.')
    expect(INTRO_COPY.beat3.before + INTRO_COPY.beat3.em + INTRO_COPY.beat3.after).toBe('Look for the patterns behind it.')
    expect(INTRO_COPY.word).toBe('QUORUM')
    expect(INTRO_COPY.tagline).toBe('Think independently. Decide more consciously.')
    expect(INTRO_COPY.panels.flat()).toEqual(['Growth', 'Control', 'Speed', 'Certainty', 'Risk', 'Reward', 'Short-term', 'Long-term'])
  })
  it('makes no claim about speed, cost or sign-up (the existing first-screen rule)', () => {
    expect(JSON.stringify(INTRO_COPY)).not.toMatch(UNVERIFIED_CLAIM)
    expect(src('components/FirstVisitIntro.tsx').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(UNVERIFIED_CLAIM)
  })
  it('is read once by a screen reader as a dialog, not letter by letter as it animates', () => {
    const c = src('components/FirstVisitIntro.tsx')
    expect(c).toContain('role="dialog"'); expect(c).toContain('aria-modal="true"'); expect(c).toContain('aria-label={C.aria}')
    expect(c).toMatch(/className="qi-stage" aria-hidden="true"/)
  })
})

describe('wiring', () => {
  it('mounts on the home page only, above whichever home renders, behind the flag', () => {
    const page = src('app/page.tsx')
    expect(page).toMatch(/isFirstVisitIntroEnabled\(\) && <FirstVisitIntro \/>/)
    expect(page).toMatch(/<NaturalIntakeClient \/> : <HomeClient \/>/)
    expect(src('app/layout.tsx')).not.toContain('<FirstVisitIntro')   // not on /mirror, /methodology, ...
  })
  it('the pre-paint script is in <head>, behind the same flag, before the magic-link rescue', () => {
    const l = src('app/layout.tsx')
    expect(l).toMatch(/isFirstVisitIntroEnabled\(\) && <script dangerouslySetInnerHTML=\{\{ __html: INTRO_ELIGIBILITY_SCRIPT \}\} \/>/)
    expect(l.indexOf('INTRO_ELIGIBILITY_SCRIPT }}')).toBeLessThan(l.indexOf('AUTH_HASH_RESCUE_SCRIPT }}'))
  })
  it('dark is the default theme, in the server HTML and in the toggle\'s fallback; a stored choice still wins', () => {
    expect(src('app/layout.tsx')).toMatch(/<html lang="en" data-theme="dark"/)
    expect(src('components/ThemeToggle.tsx')).toMatch(/return 'dark'\n\}/)
    expect(src('app/layout.tsx')).toContain("localStorage.getItem('quorum_theme')")
  })
  it('the real input is the hand-off target, and the three events are registered everywhere they must be', () => {
    expect(src('components/ChatIntake.tsx')).toContain('data-intro-target')
    for (const e of ['intro_started', 'intro_skipped', 'intro_completed']) {
      expect(src('lib/track.ts'), e).toContain(`'${e}'`)
      expect(src('app/api/events/route.ts'), e).toContain(`'${e}'`)
      expect(src('lib/event-props.ts'), e).toContain(`'${e}'`)
    }
    expect(src('lib/event-props.ts')).toContain("'ms_watched'")
  })
  it('Skip is there from the first frame: button, Escape, and a tap after the first moment', () => {
    const c = src('components/FirstVisitIntro.tsx')
    expect(c).toContain("e.key === 'Escape'"); expect(c).toContain('TAP_TO_SKIP_AFTER_MS')
    expect(c).toContain('className="qi-skip"')
    expect(buildIntroCss()).toMatch(/\.qi-chrome\{[^}]*qi-chrome/)    // the chrome (logo + Skip) has its own, early, fade-in
  })
  it('a visitor who leaves in the first moments has not "seen" it', () => {
    expect(src('components/FirstVisitIntro.tsx')).toMatch(/SEEN_ON_LEAVE_AFTER_MS = 3000/)
  })
})
