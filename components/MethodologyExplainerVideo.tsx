'use client'
// components/MethodologyExplainerVideo.tsx
// Video 3 (explainer) — 2-min extended cut, embedded on /methodology
// ("How Quorum Works"), right below the intro quote and above the
// step-by-step written breakdown. This page is already linked from
// AppFooter ("How Quorum Works"), so no extra discoverability work
// needed here — just the video itself.
//
// Distinct file from the website's 45-sec cut: this is the longer,
// extended version (per the video strategy doc's "two cuts" plan), so
// it gets its own filename rather than reusing quorum-explainer.mp4.
//
// Existence is checked via a HEAD request (cheap — headers only, no
// video bytes) before rendering anything. If the file 404s, this
// component renders null and the page looks exactly as it does today.
// preload="none" means even once shown, nothing downloads until the
// person presses play — this page is a deliberate destination, not a
// passive interruption, so there's no reason to autoplay or prefetch.

import { useEffect, useState } from 'react'

const VIDEO_SRC  = '/videos/quorum-explainer-extended.mp4'
const POSTER_SRC = '/videos/quorum-explainer-extended-poster.jpg'

// R2-11: a video that exists but cannot show anything used to leave an empty black box (no poster image to fall back
// on, and preload="none" meant nothing was drawn until Play). Now: the file must really be a video, the poster must
// really load (otherwise the browser is asked for the first frame instead), and a playback error swaps the box for a
// plain line pointing at the written steps below.
type VideoState = 'checking' | 'ready' | 'missing' | 'failed'

export default function MethodologyExplainerVideo() {
  const [state, setState]     = useState<VideoState>('checking')
  const [posterOk, setPosterOk] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch(VIDEO_SRC, { method: 'HEAD' })
      .then(res => {
        const type = res.headers.get('content-type') ?? ''
        if (!cancelled) setState(res.ok && type.startsWith('video/') ? 'ready' : 'missing')
      })
      .catch(() => { if (!cancelled) setState('missing') })
    const img = new Image()
    img.onload = () => { if (!cancelled) setPosterOk(true) }
    img.src = POSTER_SRC
    return () => { cancelled = true }
  }, [])

  if (state === 'checking' || state === 'missing') return null

  if (state === 'failed') {
    return (
      <p style={{ fontSize: 13, color: 'var(--text-3)', lineHeight: 1.6, margin: '0 0 44px' }}>
        The explainer video isn&rsquo;t available right now. The written steps below cover the same ground.
      </p>
    )
  }

  return (
    <div style={{ marginBottom: 44 }}>
      <p style={{
        fontFamily:    'var(--font-mono)',
        fontSize:      10,
        letterSpacing: '0.14em',
        textTransform: 'uppercase',
        color:         'var(--text-4)',
        margin:        '0 0 12px',
      }}>
        Watch: how a session actually works
      </p>
      <video
        controls
        playsInline
        // With a working poster nothing downloads until Play; without one, load enough to draw the first frame.
        preload={posterOk ? 'none' : 'metadata'}
        poster={posterOk ? POSTER_SRC : undefined}
        onError={() => setState('failed')}
        style={{
          width:        '100%',
          display:      'block',
          borderRadius: 10,
          border:       '1px solid var(--border-dim)',
          background:   '#000',
        }}
      >
        <source src={VIDEO_SRC} type="video/mp4" onError={() => setState('failed')} />
        <track kind="captions" src="/videos/quorum-explainer-extended.vtt" srcLang="en" label="English" default />
      </video>
    </div>
  )
}
