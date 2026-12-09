// tests/sprint1-polish.test.ts
// Sprint 1 of the first-visitor test fixes (R1-2, R1-5, R1-6/R2-7, R2-3, R2-4, R2-5, R2-6, R2-9, R2-10, R2-11).
// Source-reading tests, same style as the rest of this folder.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const src = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

describe('R2-4 wait copy matches measured timings', () => {
  const dc = src('components/DecisionCheckpoint.tsx')
  it('no longer promises "about a minute"; says "usually under a minute"', () => {
    expect(dc).not.toContain('About a minute')
    expect(dc).not.toContain('About a minute.')
    expect((dc.match(/[Uu]sually under a minute/g) ?? []).length).toBe(3)
  })
})

describe('R2-5 founding offer states its terms wherever the price is shown', () => {
  it('the verdict page and the timeline teaser name the regular price', () => {
    expect(src('components/SynthesisCard.tsx')).toContain('regular price ₹2,999/mo')
    expect(src('components/DecisionTimeline.tsx')).toContain('regular ₹2,999')
  })
})

describe('R1-5 / R2-6 the tour is an offer, and skipping takes one tap', () => {
  const sv = src('components/SessionView.tsx')
  it('after the verdict the tour is offered, not started', () => {
    expect(sv).toContain('setTourOffered(true)')
    expect(sv).not.toContain('setTimeout(() => setShowCouncilTour(true), 800)')
    expect(sv).toContain('Take the tour')
    expect(sv).toContain('No thanks')
  })
  it('only the person starting it from the offer turns the tour on', () => {
    expect(sv).toContain('setTourOffered(false); setShowCouncilTour(true)')
  })
  it('"Skip tour" ends the tour directly (no second confirmation tap)', () => {
    const t = src('components/OnboardingTour.tsx')
    expect(t).toMatch(/onClick=\{handleSkip\}[\s\S]{0,700}Skip tour/)
  })
})

describe('R1-6 / R2-7 one Save action, with an honest result', () => {
  const sv = src('components/SessionView.tsx')
  it('the page has a single Save button wired to handleSaveRecord', () => {
    expect((sv.match(/onClick=\{handleSaveRecord\}/g) ?? []).length).toBe(1)
    expect(sv).not.toContain('Save to Record')
    expect(sv).not.toContain('>Save Record<')
  })
  it('a failed save shows an inline message instead of a browser pop-up, and success shows Saved', () => {
    expect(sv).not.toContain("alert('Could not save record")
    expect(sv).toContain('setSaveError(')
    expect(sv).toContain('role="alert"')
    expect(sv).toContain('Saved \\u2713')
  })
  it('the tour step for saving points at the remaining Save button', () => {
    expect((sv.match(/^\s+data-tour-id="council-save"$/gm) ?? []).length).toBe(1)   // the JSX attribute (the step's selector string is separate)
  })
  it('the sign-in card says what it is for, not "record"', () => {
    expect(src('components/ConnectCard.tsx')).toContain('Sign in to keep this on any device')
  })
})

describe('R2-9 "Bring me another decision" visibly lands somewhere', () => {
  it('an empty click opens the home screen with the input focused (?q=1) and shows an Opening state', () => {
    const n = src('components/NextDecisionPrompt.tsx')
    expect(n).toContain("router.push(trimmed ? '/' : '/?q=1')")
    expect(n).toContain("'Opening")
    expect(src('app/record/[id]/page.tsx')).toContain('<Link href="/?q=1">')
  })
})

describe('R2-10 mobile friction', () => {
  it('the profile modal has Skip at the top', () => {
    const p = src('components/ProfileCaptureOverlay.tsx')
    const skip = p.indexOf('Skip for now')
    const firstQuestion = p.indexOf('How do you see yourself')
    expect(skip).toBeGreaterThan(-1)
    expect(skip).toBeLessThan(firstQuestion)
  })
  it('the Dark toggle is icon-only and tucked into the corner on phones', () => {
    expect(src('components/ThemeToggle.tsx')).toContain('theme-toggle-label')
    const css = src('app/globals.css')
    expect(css).toMatch(/@media \(max-width: 520px\)\s*\{\s*\.theme-toggle \{ top: 10px; right: 10px;/)
    expect(css).toContain('.theme-toggle-label { display: none; }')
  })
})

describe('R2-11 methodology video cannot show an empty black box', () => {
  const v = src('components/MethodologyExplainerVideo.tsx')
  it('checks the file is a real video and that the poster loads', () => {
    expect(v).toContain("type.startsWith('video/')")
    expect(v).toContain('img.onload')
  })
  it('asks for the first frame when there is no poster, and shows a fallback line on a playback error', () => {
    expect(v).toContain("preload={posterOk ? 'none' : 'metadata'}")
    expect(v).toContain('onError={() => setState(\'failed\')}')
    expect(v).toContain('written steps below')
  })
})

describe('R2-3 "More examples" lists examples, not the same category row again', () => {
  const d = src('components/DecisionStarters.tsx')
  it('compact mode renders specific example sentences', () => {
    expect(d).toContain('COMPACT_EXAMPLES')
    expect(d).toContain('Should I take a startup offer?')
    expect(d).toMatch(/if \(compact\) \{[\s\S]*COMPACT_EXAMPLES\.map/)
  })
})
