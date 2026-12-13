// lib/consent-cookie.ts
// ── Carrying the cookie choice between quorumvault.org and app.quorumvault.org (R1-1) ─────────────────────────
//
// A browser's local storage belongs to one site, so someone who answered the cookie banner on the website was asked the same
// question again the moment they reached the app. The CHOICE ITSELF (Essential only / Accept all) is now also kept in one small
// first-party cookie on the parent domain, which both sites can read. It holds nothing else: no id, no history, no tracking.
//
// Rules:
//   · It only ever records what the person chose. Neither site writes it before a choice is made.
//   · Where it is read, it is copied into local storage once, so everything that already checks local storage keeps working.
//   · A local choice always wins over the cookie (the person's latest answer on this site).
//   · Outside quorumvault.org (localhost, preview URLs) the cookie is host-only, so a test build can never affect production.
//
// Pure helpers apart from document.cookie; every call is wrapped so a blocked cookie jar just means "no shared choice".

export const CONSENT_COOKIE = 'quorum_cookie_consent'
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60

export interface SharedConsent {
  necessary:  true
  functional: boolean
  analytics:  boolean
  ts:         number
}

/** ".quorumvault.org" on the real site and the app, otherwise null (host-only cookie). */
export function sharedCookieDomain(hostname: string | null | undefined): string | null {
  const h = (hostname ?? '').toLowerCase()
  return h === 'quorumvault.org' || h.endsWith('.quorumvault.org') ? '.quorumvault.org' : null
}

/** Only the three booleans/timestamp we expect; anything else is rejected, so a tampered cookie cannot carry other data. */
export function parseSharedConsent(raw: unknown): SharedConsent | null {
  if (typeof raw !== 'string' || !raw) return null
  try {
    const o = JSON.parse(raw) as Partial<SharedConsent> | null
    if (!o || typeof o !== 'object') return null
    if (typeof o.functional !== 'boolean') return null
    return { necessary: true, functional: o.functional, analytics: o.analytics === true, ts: typeof o.ts === 'number' ? o.ts : Date.now() }
  } catch { return null }
}

export function readConsentCookie(): SharedConsent | null {
  if (typeof document === 'undefined') return null
  try {
    const hit = document.cookie.split('; ').find(p => p.startsWith(CONSENT_COOKIE + '='))
    if (!hit) return null
    return parseSharedConsent(decodeURIComponent(hit.slice(CONSENT_COOKIE.length + 1)))
  } catch { return null }
}

export function writeConsentCookie(c: SharedConsent): void {
  if (typeof document === 'undefined') return
  try {
    const domain = sharedCookieDomain(typeof location !== 'undefined' ? location.hostname : null)
    const secure = typeof location !== 'undefined' && location.protocol === 'https:'
    document.cookie =
      `${CONSENT_COOKIE}=${encodeURIComponent(JSON.stringify({ functional: c.functional, analytics: c.analytics, ts: c.ts }))}` +
      `; Max-Age=${ONE_YEAR_SECONDS}; Path=/; SameSite=Lax${secure ? '; Secure' : ''}${domain ? `; Domain=${domain}` : ''}`
  } catch { /* a blocked cookie jar only means the choice is not shared */ }
}
