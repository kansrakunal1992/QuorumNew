'use client'
// components/CookieConsent.tsx
// ── In-App Cookie Consent Banner ─────────────────────────────────────────────
//
// Two choices only, and the default is the safe one:
//   · Essential only (default) — nothing optional is written to this device. This is ALSO what applies when the
//     visitor ignores the banner: optional storage (device ID, session history, and the other optional flags) is
//     gated on an explicit `functional === true` in quorum_cookie_consent (see lib/storage.ts → hasFunctionalConsent),
//     so "no choice yet" behaves exactly like "Essential only".
//   · Accept all (optional) — also allows the optional storage, so decision history persists across visits.
//
// The choice is stored in quorum_cookie_consent (strictly necessary — always allowed). The saved shape is unchanged
// ({ necessary, functional, analytics, ts }), so the Privacy Center and every reader keep working.
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useEffect } from 'react'
import { track } from '@/lib/track'   // v14: how many visitors see, accept, reject or ignore the banner
import { readConsentCookie, writeConsentCookie } from '@/lib/consent-cookie'   // R1-1: the choice follows the person from the website

const CONSENT_KEY = 'quorum_cookie_consent'

interface ConsentState {
  necessary: true
  functional: boolean
  analytics: boolean
  ts: number
}

function readConsent(): ConsentState | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(CONSENT_KEY)
    if (raw) return JSON.parse(raw) as ConsentState
    // Answered already on the website (same parent domain)? Adopt it quietly: no second banner, nothing new stored.
    const shared = readConsentCookie()
    if (shared) { try { localStorage.setItem(CONSENT_KEY, JSON.stringify(shared)) } catch {} ; return shared }
    return null
  } catch { return null }
}

function writeConsent(s: ConsentState): void {
  try { localStorage.setItem(CONSENT_KEY, JSON.stringify(s)) } catch {}
  writeConsentCookie(s)   // so the website knows too
}

export default function CookieConsent() {
  const [visible, setVisible] = useState(false)
  // Phones start with a one-line bar so the banner does not cover the bottom third of the first screen. Same two
  // choices, same effects; "Cookies" opens the full text and the Cookie Policy link. Wide screens are unchanged.
  const [slim, setSlim] = useState(false)

  useEffect(() => {
    if (!readConsent()) {
      const t = setTimeout(() => {
        try { setSlim(window.matchMedia('(max-width: 480px)').matches) } catch {}
        setVisible(true)
        track('consent_shown')
      }, 900)
      return () => clearTimeout(t)
    }
  }, [])

  if (!visible) return null

  const acceptAll = () => {
    writeConsent({ necessary: true, functional: true, analytics: true, ts: Date.now() })
    track('consent_accepted', { functional: true, via: 'all' })
    setVisible(false)
  }

  const essentialOnly = () => {
    writeConsent({ necessary: true, functional: false, analytics: false, ts: Date.now() })
    track('consent_rejected', { functional: false, via: 'essential_only' })
    setVisible(false)
  }

  const primaryBtn = {
    border: '1px solid var(--gold-dim)',
    background: 'rgba(201,168,76,0.12)', color: 'var(--gold)',
    fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' as const,
  }
  const quietBtn = {
    border: '1px solid var(--border-mid)',
    background: 'none', color: 'var(--text-3)',
    fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' as const,
  }

  return (
    <>
      {/* ── Slim bar (phones, before the person opens the full text) ───────── */}
      {slim && (
        <div style={{
          position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 9000,
          background: 'var(--bg-card)',
          borderTop: '1px solid var(--border-mid)',
          padding: '8px 12px calc(8px + env(safe-area-inset-bottom, 0px))',
          display: 'flex', alignItems: 'center', gap: 6,
          boxShadow: '0 -6px 32px rgba(0,0,0,0.38)',
        }}>
          <button
            onClick={() => setSlim(false)}
            aria-expanded={false}
            style={{
              flex: 1, textAlign: 'left', minWidth: 0, padding: '7px 4px',
              background: 'none', border: 'none', color: 'var(--text-2)',
              fontSize: 12, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit',
              textDecoration: 'underline', textUnderlineOffset: 2,
            }}
          >
            Cookies
          </button>
          <button
            onClick={essentialOnly}
            aria-label="Essential cookies only"
            style={{ ...primaryBtn, padding: '7px 10px', borderRadius: 7, fontSize: 12 }}
          >
            Essential only
          </button>
          <button
            onClick={acceptAll}
            style={{ ...quietBtn, padding: '7px 10px', borderRadius: 7, fontSize: 12 }}
          >
            Accept all
          </button>
        </div>
      )}

      {/* ── Consent Banner ────────────────────────────────────────────────── */}
      {!slim && (
        <div style={{
          position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 9000,
          background: 'var(--bg-card)',
          borderTop: '1px solid var(--border-mid)',
          padding: '14px 24px',
          display: 'flex', alignItems: 'center',
          flexWrap: 'wrap', gap: 14,
          boxShadow: '0 -6px 32px rgba(0,0,0,0.38)',
          animation: 'qcbSlideIn 0.36s cubic-bezier(0.22,1,0.36,1) both',
        }}>
          <style>{`
            @keyframes qcbSlideIn {
              from { transform: translateY(100%); opacity: 0; }
              to   { transform: translateY(0);    opacity: 1; }
            }
          `}</style>

          <div style={{ flex: 1, minWidth: 220 }}>
            <p style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-1)', margin: '0 0 3px' }}>
              Quorum uses essential cookies
            </p>
            <p style={{ fontSize: 11.5, color: 'var(--text-4)', lineHeight: 1.55, margin: 0 }}>
              Essential cookies keep the app working and are always on. Choosing &ldquo;Accept all&rdquo; also lets us remember
              your decision history on this device, so your Desk is there when you come back. If you stay on essential only,
              the app still works, but your history won&rsquo;t be kept on this device.{' '}
              <a
                href="/cookies"
                style={{ color: 'var(--text-3)', textDecoration: 'underline', textUnderlineOffset: 2 }}
              >
                Cookie Policy
              </a>
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
            <button
              onClick={essentialOnly}
              style={{ ...primaryBtn, padding: '7px 16px', borderRadius: 7, fontSize: 12, transition: 'opacity 0.15s' }}
            >
              Essential only
            </button>
            <button
              onClick={acceptAll}
              style={{ ...quietBtn, padding: '7px 14px', borderRadius: 7, fontSize: 12, transition: 'opacity 0.15s' }}
            >
              Accept all
            </button>
          </div>
        </div>
      )}
    </>
  )
}
