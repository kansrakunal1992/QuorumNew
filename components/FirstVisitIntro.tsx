'use client'

// components/FirstVisitIntro.tsx
// ── First-visit brand introduction ──────────────────────────────────────────────────────────────────────────────────
// One fixed full-screen overlay above the real product screen, one continuous 7-second CSS timeline, no navigation and no
// separate route. It plays once for a genuinely new visitor (see lib/first-visit-intro.ts for exactly who), then dissolves to the
// product screen that is already rendered underneath. Skip is available from the first frame (button, Escape, or a tap after the
// first moment).
//
// HOW THERE IS NO FLASH OF THE PRODUCT
//   The overlay is part of the server HTML but hidden. A tiny inline script in <head> (INTRO_ELIGIBILITY_SCRIPT, app/layout.tsx)
//   stamps <html data-intro="1"> before first paint for a new visitor, which is the only thing that shows it. React then
//   re-checks with the same rules; if it disagrees (or the visitor reached "/" by in-app navigation) it follows the React result.
//
// WHAT IT DOES NOT DO: no sound, no video file, no images, no network request except three first-party events
//   (intro_started / intro_skipped / intro_completed: a viewport label and milliseconds only).

import { useCallback, useEffect, useRef, useState } from 'react'
import { track } from '@/lib/track'
import { INTRO_COPY as C, decideIntro, markIntroSeen, readIntroEnv } from '@/lib/first-visit-intro'
import { buildIntroCss } from '@/lib/first-visit-intro-css'

type Phase = 'pending' | 'playing' | 'done'

const TAP_TO_SKIP_AFTER_MS = 800     // a tap in the first moment is almost always accidental
const SEEN_ON_LEAVE_AFTER_MS = 3000  // leaving before this is not "having seen it"; they will get it again next time
const FAILSAFE_MS = 9000             // if animationend never fires, do not trap anyone behind the overlay

// Lines that converge into the wordmark: three crossing waves, drawn with pathLength=1 so one dash trick animates them all.
const WAVES = [
  'M0 100 C 160 20, 300 180, 500 100 S 840 20, 1000 100',
  'M0 100 C 160 180, 300 20, 500 100 S 840 180, 1000 100',
  'M0 100 C 200 60, 340 140, 500 100 S 800 60, 1000 100',
]

export default function FirstVisitIntro() {
  const [phase, setPhase]     = useState<Phase>('pending')
  const [leaving, setLeaving] = useState(false)
  const startedAt  = useRef(0)
  const ended      = useRef(false)
  const skippedVia = useRef<string | null>(null)
  const skipRef    = useRef<HTMLButtonElement>(null)
  const prevFocus  = useRef<Element | null>(null)

  // Decide: same rules as the pre-paint script.
  useEffect(() => {
    const d = decideIntro(readIntroEnv())
    if (!d.play) {
      document.documentElement.removeAttribute('data-intro')
      setPhase('done')
      return
    }
    document.documentElement.setAttribute('data-intro', '1')   // covers arriving at "/" by in-app navigation
    startedAt.current = performance.now()
    prevFocus.current = document.activeElement
    setPhase('playing')
    track('intro_started', { viewport: window.innerWidth < 768 ? 'mobile' : 'desktop' })
  }, [])

  const afterIntro = useCallback(() => {
    document.documentElement.removeAttribute('data-intro')
    setPhase('done')
    // Hand the visitor to the real product screen. A keyboard cursor on desktop; never the on-screen keyboard on touch.
    const input = (document.querySelector('[data-intro-target]') ?? document.querySelector('textarea')) as HTMLElement | null
    try {
      if (input && window.matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true })
      else (prevFocus.current as HTMLElement | null)?.blur?.()
    } catch { /* ignore */ }
    try {
      // One brief glow on the real input. Web Animations, so no stylesheet has to outlive the overlay.
      input?.animate?.(
        [
          { boxShadow: '0 0 0 0 transparent, 0 0 0 0 transparent' },
          { boxShadow: '0 0 0 2px var(--gold), 0 0 28px 6px var(--gold-glow)', offset: 0.35 },
          { boxShadow: '0 0 0 0 transparent, 0 0 0 0 transparent' },
        ],
        { duration: 1600, easing: 'ease-out' },
      )
    } catch { /* ignore */ }
  }, [])

  const endIntro = useCallback((how: 'complete' | 'skip') => {
    if (ended.current) return
    ended.current = true
    markIntroSeen()
    const ms = Math.round(performance.now() - startedAt.current)
    if (how === 'skip') track('intro_skipped', { ms_watched: ms, via: skippedVia.current ?? 'click' })
    else track('intro_completed', { ms_watched: ms })
    afterIntro()
  }, [afterIntro])

  const skip = useCallback((via: 'click' | 'key' | 'tap') => {
    if (ended.current || leaving) return
    skippedVia.current = via
    setLeaving(true)   // plays the 450ms fade; onAnimationEnd (or the failsafe) calls endIntro('skip')
  }, [leaving])

  // While playing: focus Skip, keep keyboard focus on the overlay, Escape skips, failsafe timer, remember on leave.
  useEffect(() => {
    if (phase !== 'playing') return
    skipRef.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); skip('key') }
      else if (e.key === 'Tab') { e.preventDefault(); skipRef.current?.focus({ preventScroll: true }) }
    }
    const onHide = () => { if (performance.now() - startedAt.current >= SEEN_ON_LEAVE_AFTER_MS) markIntroSeen() }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pagehide', onHide)
    const failsafe = window.setTimeout(() => endIntro(skippedVia.current ? 'skip' : 'complete'), FAILSAFE_MS)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pagehide', onHide); window.clearTimeout(failsafe) }
  }, [phase, skip, endIntro])

  if (phase === 'done') return null

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: buildIntroCss() }} />
      <div
        className={`qi${leaving ? ' qi--leaving' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={C.aria}
        data-qi
        onPointerDown={e => {
          if ((e.target as HTMLElement).closest('button')) return
          if (performance.now() - startedAt.current >= TAP_TO_SKIP_AFTER_MS) skip('tap')
        }}
        onAnimationEnd={e => {
          if (e.target !== e.currentTarget) return
          if (e.animationName === 'qi-leave') endIntro('skip')
          else if (e.animationName === 'qi-root') endIntro('complete')
        }}
      >
        <div className="qi-glow" aria-hidden="true" />

        {/* Fixed through the whole film: the brand mark and Skip. Only the centre of the screen changes. */}
        <div className="qi-chrome">
          <div className="qi-brand" aria-hidden="true">
            <svg viewBox="0 0 32 32"><path d="M16 2.5 27.5 9.2v13.6L16 29.5 4.5 22.8V9.2Z" /><path d="M16 9 21.8 12.4v7.2L16 23 10.2 19.6v-7.2Z" /></svg>
            <span>{C.word}</span>
          </div>
          <button ref={skipRef} type="button" className="qi-skip" onClick={() => skip('click')}>
            {C.skip} <span aria-hidden="true">→</span>
          </button>
        </div>

        <div className="qi-stage" aria-hidden="true">
          {/* Beat 1 */}
          <div className="qi-h1">{C.beat1.before}<em>{C.beat1.em}</em></div>
          <svg className="qi-arc" viewBox="0 0 1000 200" preserveAspectRatio="none">
            <defs>
              <linearGradient id="qiGrad" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" style={{ stopColor: 'var(--qi-line-a)' }} />
                <stop offset=".5" style={{ stopColor: 'var(--qi-line-b)' }} />
                <stop offset="1" style={{ stopColor: 'var(--qi-line-a)' }} />
              </linearGradient>
            </defs>
            <path pathLength={1} d="M-20 175 Q 500 35 1020 175" />
          </svg>

          {/* Beat 2: panels rise from the arc; the centre panel carries the line */}
          <div className="qi-panels">
            <Panel cls="qi-p1" tier={2} a={C.panels[0][0]} b={C.panels[0][1]} />
            <Panel cls="qi-p2" tier={1} a={C.panels[1][0]} b={C.panels[1][1]} />
            <div className="qi-panel qi-p3" data-tier="0"><div className="qi-b2">{C.beat2.before}<em>{C.beat2.em}</em></div></div>
            <Panel cls="qi-p4" tier={1} a={C.panels[2][0]} b={C.panels[2][1]} />
            <Panel cls="qi-p5" tier={2} a={C.panels[3][0]} b={C.panels[3][1]} />
          </div>

          {/* Beat 3: the panels become lines, the lines converge into the wordmark */}
          <div className="qi-h2">{C.beat3.before}<em>{C.beat3.em}</em>{C.beat3.after}</div>
          <div className="qi-lines">
            <svg viewBox="0 0 1000 200" preserveAspectRatio="none">{WAVES.map(d => <path key={d} pathLength={1} d={d} />)}</svg>
          </div>
          <div className="qi-word">{C.word}</div>
          <div className="qi-tag">{C.tagline}</div>
        </div>
      </div>
    </>
  )
}

function Panel({ cls, tier, a, b }: { cls: string; tier: 0 | 1 | 2; a: string; b: string }) {
  return (
    <div className={`qi-panel ${cls}`} data-tier={tier}>
      <div className="qi-lab">{a}<i>vs</i>{b}</div>
    </div>
  )
}
