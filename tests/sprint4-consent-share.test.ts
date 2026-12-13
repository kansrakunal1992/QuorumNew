// tests/sprint4-consent-share.test.ts
// R1-1 / R1-7: the cookie choice is shared with the website (one first-party cookie on the parent domain),
// and the website's anonymous visit/click beacons are accepted safely.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CONSENT_COOKIE, parseSharedConsent, sharedCookieDomain } from '@/lib/consent-cookie'
import { isIntakeEvent, sanitizeIntakeProps } from '@/lib/event-props'

const src = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

describe('shared cookie domain', () => {
  it('is the parent domain only on the real site and app', () => {
    expect(sharedCookieDomain('quorumvault.org')).toBe('.quorumvault.org')
    expect(sharedCookieDomain('app.quorumvault.org')).toBe('.quorumvault.org')
    expect(sharedCookieDomain('www.quorumvault.org')).toBe('.quorumvault.org')
  })
  it('is host-only everywhere else, so a test or preview build can never touch production', () => {
    for (const h of ['localhost', '127.0.0.1', 'quorum-app-production.up.railway.app', 'evilquorumvault.org', 'quorumvault.org.evil.com', '', null, undefined]) {
      expect(sharedCookieDomain(h as string | null)).toBeNull()
    }
  })
})

describe('parseSharedConsent only accepts what the banner writes', () => {
  it('accepts a real choice, ignoring any extra fields', () => {
    expect(parseSharedConsent('{"functional":true,"analytics":true,"ts":1765000000000,"extra":"x"}'))
      .toEqual({ necessary: true, functional: true, analytics: true, ts: 1765000000000 })
    expect(parseSharedConsent('{"functional":false}')?.functional).toBe(false)
  })
  it('rejects anything that is not a choice', () => {
    for (const bad of [null, undefined, '', 'nope', '[]', '{}', '{"functional":"yes"}', '{"analytics":true}', 42]) {
      expect(parseSharedConsent(bad as string)).toBeNull()
    }
  })
  it('never lets the cookie grant more than was stored: analytics is true only when exactly true', () => {
    expect(parseSharedConsent('{"functional":true,"analytics":"true"}')?.analytics).toBe(false)
  })
})

describe('wiring', () => {
  it('the banner adopts a choice made on the website and shares the choice it records', () => {
    const c = src('components/CookieConsent.tsx')
    expect(c).toContain('readConsentCookie()')
    expect(c).toContain('writeConsentCookie(s)')
  })
  it('the functional-consent check also honours the shared choice', () => {
    expect(src('lib/storage.ts')).toMatch(/hasFunctionalConsent[\s\S]{0,700}readConsentCookie\(\)/)
  })
  it('a change in the Privacy Center is shared too', () => {
    expect(src('app/settings/privacy/page.tsx')).toContain('writeConsentCookie(next)')
  })
  it('the cookie policy names the cookie and no longer says the app uses no cookies', () => {
    const p = src('app/cookies/page.tsx')
    expect(p).toContain('ALSO as one small cookie on quorumvault.org')
    expect(p).not.toContain('does not use traditional HTTP cookies')
    expect(CONSENT_COOKIE).toBe('quorum_cookie_consent')
  })
})

describe('website visit / click beacons', () => {
  it('are accepted events, in the server list and the privacy guard', () => {
    for (const e of ['site_view', 'site_cta_click']) {
      expect(src('app/api/events/route.ts')).toContain(`'${e}'`)
      expect(isIntakeEvent(e)).toBe(true)
    }
  })
  it('keep only a page and a button name, plus safe campaign tags; free text is dropped', () => {
    expect(sanitizeIntakeProps('site_cta_click', { page: 'home', cta: 'cta_home_hero', target: 'app', utm_content: 'hero_primary', utm_source: 'website', note: 'hello there' }))
      .toEqual({ page: 'home', cta: 'cta_home_hero', target: 'app', utm_content: 'hero_primary', utm_source: 'website' })
  })
})
