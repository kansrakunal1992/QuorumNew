// app/cookies/page.tsx
// ── Sprint 3 (S3-03) — Cookie Policy ─────────────────────────────────────────
// Every localStorage key listed by name, purpose, category, and duration.
// Server component — static.
// ─────────────────────────────────────────────────────────────────────────────

import Link from 'next/link'

export const metadata = {
  title: 'Cookie Policy — Quorum',
  description: 'A full list of every item stored on your device by Quorum, and how to manage it.',
}

// Full registry of every localStorage / session storage key Quorum writes.
const STORAGE_REGISTRY = [
  {
    key: 'quorum_cookie_consent',
    category: 'Strictly Necessary',
    purpose: 'Records your cookie choice (Essential only or Accept all). Kept in local storage here and ALSO as one small cookie on quorumvault.org, so the website and this app share your answer and do not ask twice. It holds your choice and the time you made it, nothing else.',
    duration: 'Local storage: until manually cleared. Cookie: 1 year',
    consent: false,
  },
  {
    key: 'quorum_theme',
    category: 'Strictly Necessary',
    purpose: 'Remembers your light / dark mode preference so the interface loads in your chosen theme without a flash.',
    duration: 'Until manually cleared',
    consent: false,
  },
  {
    key: 'quorum_user_email',
    category: 'Authentication',
    purpose: 'Persists your email address after signing in so the interface can recognise you across page loads without requiring a fresh session check.',
    duration: 'Until you sign out or clear storage',
    consent: false,
  },
  {
    key: 'quorum_device_id',
    category: 'Functional',
    purpose: 'An anonymous identifier generated on your device. Used to group decision sessions created on this device before you sign in, so history is preserved at sign-up.',
    duration: 'Until manually cleared',
    consent: true,
  },
  {
    key: 'quorum_session_ids',
    category: 'Functional',
    purpose: 'A local list of decision session IDs created on this device. Allows the home screen to show your recent decisions without a server request.',
    duration: 'Until manually cleared',
    consent: true,
  },
  {
    key: 'sb-*-auth-token',
    category: 'Authentication',
    purpose: 'Supabase authentication session token. Maintains your signed-in state across browser sessions.',
    duration: 'Session, or until Supabase token expiry',
    consent: false,
  },
  {
    key: 'quorum_onboarded',
    category: 'Strictly Necessary',
    purpose: 'Remembers whether you\u2019ve completed the first-time home page walkthrough, so it doesn\u2019t show again.',
    duration: 'Until manually cleared',
    consent: false,
  },
  {
    key: 'quorum_tour.home / quorum_tour.record / quorum_tour.council',
    category: 'Strictly Necessary',
    purpose: 'Remembers which guided product tours (home, record, and Council pages) you\u2019ve already seen, so they don\u2019t repeat.',
    duration: 'Until manually cleared',
    consent: false,
  },
  {
    key: 'quorum_tips_open',
    category: 'Strictly Necessary',
    purpose: 'Remembers whether the "How to get the most out of Quorum" tips panel is expanded or collapsed.',
    duration: 'Until manually cleared',
    consent: false,
  },
  {
    key: 'quorum_profile_overlay_shown',
    category: 'Strictly Necessary',
    purpose: 'Remembers whether you\u2019ve already seen the profile-setup prompt, so it isn\u2019t shown again.',
    duration: 'Until manually cleared',
    consent: false,
  },
  {
    key: 'quorum_style_calibration_dismissed',
    category: 'Strictly Necessary',
    purpose: 'Remembers whether you\u2019ve dismissed the Council-style calibration prompt in Mirror.',
    duration: 'Until manually cleared',
    consent: false,
  },
  {
    key: 'quorum_mirror_welcomed',
    category: 'Strictly Necessary',
    purpose: 'Remembers whether you\u2019ve seen Mirror\u2019s first-time welcome message.',
    duration: 'Until manually cleared',
    consent: false,
  },
  {
    key: 'quorum_mirror_collapsed',
    category: 'Strictly Necessary',
    purpose: 'Remembers which cards or panels you\u2019ve collapsed on the Mirror page, so your layout persists between visits.',
    duration: 'Until manually cleared',
    consent: false,
  },
  {
    key: 'quorum_mirror_desc_hidden',
    category: 'Strictly Necessary',
    purpose: 'Remembers which explanatory description texts you\u2019ve hidden on the Mirror page.',
    duration: 'Until manually cleared',
    consent: false,
  },
  {
    key: 'quorum_visitor_counted',
    category: 'Strictly Necessary',
    purpose: 'A one-time marker so this browser is counted once, and only once, in the public \u201cpeople already here\u201d number. It holds no personal information and is written whichever cookie choice you make.',
    duration: 'Until manually cleared',
    consent: false,
  },
  {
    key: 'quorum_gate_arm_reported',
    category: 'Functional',
    purpose: 'Remembers which version of the first-screen experience was shown, so it is reported once. Not written if you choose Essential only.',
    duration: 'Until manually cleared',
    consent: true,
  },
  {
    key: 'quorum_hero_rotation_index / quorum_last_visit_at / quorum_research_video_seen',
    category: 'Functional',
    purpose: 'A visit counter, last-visit time and a "video seen" flag used to vary the cards on your home screen and to notice a return visit. Not written if you choose Essential only.',
    duration: 'Until manually cleared',
    consent: true,
  },
  {
    key: 'quorum_a2hs_dismissed_at / quorum_push_dismissed_at / quorum_push_subscribed / quorum_connect_dismissed_until / quorum_habit_prefs',
    category: 'Strictly Necessary',
    purpose: 'Remember a prompt you dismissed, a notification or install choice you made, or a setting you chose, so you are not asked again.',
    duration: 'Until manually cleared (dismissals expire after a set time)',
    consent: false,
  },
  {
    key: 'quorum_pending_park / quorum_return_to / quorum_prefill_decision',
    category: 'Strictly Necessary',
    purpose: 'Hold what you were doing while you sign in or move between pages (a decision you had typed, or the page to return to), so nothing is lost.',
    duration: 'Until used, or until the tab is closed',
    consent: false,
  },
  {
    key: 'quorum_resubmit_alert',
    category: 'Strictly Necessary',
    purpose: 'A short-lived flag noting a session was just resubmitted, so the record page can show a one-time notice.',
    duration: 'Removed automatically once the notice is shown',
    consent: false,
  },
]

// Session storage — cleared automatically when you close the tab or browser,
// unlike the persistent keys above.
const SESSION_STORAGE_REGISTRY = [
  {
    key: 'quorum_pending_strip_dismissed',
    category: 'Strictly Necessary',
    purpose: 'Remembers, for this browser tab, whether you\u2019ve dismissed the pending-decisions banner on the home page.',
    duration: 'Cleared when you close the tab or browser',
    consent: false,
  },
  {
    key: 'quorum_brief_email_pending / quorum_brief_email_dismissed',
    category: 'Functional',
    purpose: 'Remembers, for this browser tab, whether you\u2019ve submitted or dismissed the prompt to email yourself a decision brief.',
    duration: 'Cleared when you close the tab or browser',
    consent: true,
  },
  {
    key: 'quorum_admin_code',
    category: 'Authentication',
    purpose: 'Internal admin-panel access code. Only ever written on the /admin route \u2014 not set during normal use of Quorum.',
    duration: 'Cleared when you close the tab or browser',
    consent: false,
  },
]

const CATEGORY_COLOR: Record<string, string> = {
  'Strictly Necessary': '#2e6644',
  'Authentication':     '#1a52a8',
  'Functional':         '#5a3f1a',
}

export default function CookiePolicyPage() {
  return (
    <main style={{
      minHeight: '100vh',
      background: 'var(--bg-void)',
      padding: '48px 20px 96px',
    }}>
      <div style={{ maxWidth: 720, margin: '0 auto' }}>

        {/* Back link */}
        <Link href="/" style={{
          display: 'inline-flex', alignItems: 'center', gap: 6,
          fontSize: 11, color: 'var(--text-4)',
          fontFamily: 'var(--font-mono)', letterSpacing: '0.08em',
          textDecoration: 'none', marginBottom: 36,
        }}>
          ← Back to Quorum
        </Link>

        {/* Header */}
        <div style={{ marginBottom: 40 }}>
          <p style={{
            fontFamily: 'var(--font-mono)', fontSize: 10,
            letterSpacing: '0.18em', textTransform: 'uppercase',
            color: 'var(--text-4)', margin: '0 0 12px',
          }}>
            Legal
          </p>
          <h1 style={{
            fontFamily: 'var(--font-display)',
            fontSize: 'clamp(28px, 4vw, 42px)',
            fontWeight: 400, letterSpacing: '-0.02em',
            color: 'var(--text-1)', margin: '0 0 12px', lineHeight: 1.15,
          }}>
            Cookie Policy
          </h1>
          <p style={{
            fontFamily: 'var(--font-mono)', fontSize: 11,
            color: 'var(--text-4)', letterSpacing: '0.06em', margin: 0,
          }}>
            Effective 14 August 2026 · Version 1.1
          </p>
        </div>

        <hr style={{ border: 'none', borderTop: '1px solid var(--border-dim)', marginBottom: 40 }} />

        <div style={{ fontSize: 14, color: 'var(--text-2)', lineHeight: 1.85, fontFamily: 'var(--font-body)' }}>

          <p style={{
            fontSize: 15, color: 'var(--text-2)', lineHeight: 1.8, marginBottom: 36,
            borderLeft: '2px solid var(--gold-dim)', paddingLeft: 16,
          }}>
            Quorum mostly stores things in browser{' '}
            <strong style={{ color: 'var(--text-1)' }}>local storage</strong> and{' '}
            <strong style={{ color: 'var(--text-1)' }}>session storage</strong> — similar
            technologies that store small pieces of data in your browser. Local storage persists
            until cleared; session storage clears automatically when you close the tab or browser.
            The one cookie we set ourselves is a small one that records whether you chose &ldquo;Essential only&rdquo; or
            &ldquo;Accept all&rdquo;, so the website and the app do not ask you twice. This page lists every key we store,
            what it contains, and how to manage it.
          </p>

          {/* Category legend */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 28 }}>
            {Object.entries(CATEGORY_COLOR).map(([cat, col]) => (
              <span key={cat} style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '4px 10px', borderRadius: 100,
                border: `1px solid ${col}44`,
                background: `${col}18`,
                fontSize: 11, fontFamily: 'var(--font-mono)',
                color: 'var(--text-3)',
              }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: col, flexShrink: 0 }} />
                {cat}
              </span>
            ))}
            <span style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '4px 10px', borderRadius: 100,
              border: '1px solid var(--border-dim)',
              background: 'var(--bg-card)',
              fontSize: 11, fontFamily: 'var(--font-mono)',
              color: 'var(--text-3)',
            }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--gold)', flexShrink: 0 }} />
              Functional (consent required)
            </span>
          </div>

          {/* Storage registry */}
          <section style={{ marginBottom: 44 }}>
            <h2 style={{
              fontSize: 13, fontWeight: 600, color: 'var(--text-1)',
              fontFamily: 'var(--font-body)', margin: '0 0 14px', paddingBottom: 8,
              borderBottom: '1px solid var(--border-dim)',
            }}>
              Local storage registry
            </h2>
            <StorageRegistryList items={STORAGE_REGISTRY} />
          </section>

          {/* Session storage registry */}
          <section style={{ marginBottom: 44 }}>
            <h2 style={{
              fontSize: 13, fontWeight: 600, color: 'var(--text-1)',
              fontFamily: 'var(--font-body)', margin: '0 0 14px', paddingBottom: 8,
              borderBottom: '1px solid var(--border-dim)',
            }}>
              Session storage registry
            </h2>
            <p style={{ marginBottom: 14 }}>
              These keys are cleared automatically when you close the tab or browser — they
              don&apos;t persist across visits the way local storage does.
            </p>
            <StorageRegistryList items={SESSION_STORAGE_REGISTRY} />
          </section>

          {/* Analytics */}
          <section style={{ marginBottom: 44 }}>
            <h2 style={{
              fontSize: 13, fontWeight: 600, color: 'var(--text-1)',
              fontFamily: 'var(--font-body)', margin: '0 0 14px', paddingBottom: 8,
              borderBottom: '1px solid var(--border-dim)',
            }}>
              Analytics
            </h2>
            <p>
              Quorum does not currently use any third-party analytics, advertising trackers,
              or cross-site tracking technologies. The analytics toggle in your consent preferences
              is reserved for potential future use and is off by default.
            </p>
          </section>

          {/* Managing preferences */}
          <section style={{ marginBottom: 44 }}>
            <h2 style={{
              fontSize: 13, fontWeight: 600, color: 'var(--text-1)',
              fontFamily: 'var(--font-body)', margin: '0 0 14px', paddingBottom: 8,
              borderBottom: '1px solid var(--border-dim)',
            }}>
              Managing your preferences
            </h2>
            <p>
              You can update your consent choices at any time via the{' '}
              <Link href="/settings/privacy" style={{ color: 'var(--gold)', textDecoration: 'none' }}>
                Privacy Center
              </Link>
              {' '}in app Settings. Changing your functional cookie preference will not delete
              existing local data — you can clear browser local storage manually via your
              browser&apos;s developer tools if you wish to remove all stored data immediately.
            </p>
            <p>
              Revoking functional consent means new session IDs and device identifiers will
              no longer be written to your device. Previously created sessions remain accessible
              via their direct URL.
            </p>
          </section>

        </div>
      </div>
    </main>
  )
}

type StorageItem = { key: string; category: string; purpose: string; duration: string; consent: boolean }

function StorageRegistryList({ items }: { items: StorageItem[] }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {items.map((item) => {
        const catColor = item.consent
          ? 'var(--gold)'
          : (CATEGORY_COLOR[item.category] ?? 'var(--text-4)')
        return (
          <div key={item.key} style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-dim)',
            borderRadius: 10, overflow: 'hidden',
          }}>
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '10px 14px', gap: 12, flexWrap: 'wrap',
              background: 'var(--bg-card-alt)',
              borderBottom: '1px solid var(--border-dim)',
            }}>
              <code style={{
                fontFamily: 'var(--font-mono)', fontSize: 11.5,
                color: 'var(--text-1)', letterSpacing: '0.04em',
              }}>
                {item.key}
              </code>
              <span style={{
                padding: '3px 9px', borderRadius: 100,
                border: `1px solid ${catColor}44`,
                background: `${catColor === 'var(--gold)' ? 'rgba(201,168,76' : catColor.replace('#', 'rgba(').replace(')', ',')}0.14)`,
                fontSize: 10.5, fontFamily: 'var(--font-mono)',
                color: 'var(--text-3)',
                whiteSpace: 'nowrap',
              }}>
                {item.consent ? 'Functional — consent required' : item.category}
              </span>
            </div>
            <div style={{ padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-3)', lineHeight: 1.65 }}>
                {item.purpose}
              </p>
              <p style={{
                margin: 0, fontSize: 11.5,
                fontFamily: 'var(--font-mono)', color: 'var(--text-4)',
                letterSpacing: '0.04em',
              }}>
                Duration: {item.duration}
              </p>
            </div>
          </div>
        )
      })}
    </div>
  )
}
