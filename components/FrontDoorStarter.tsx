'use client'

// components/FrontDoorStarter.tsx
// ── The one on-ramp above the fold (the "disagree" front door) ───────────────────────────────────────────────────────
// ONE example question at a time, with a refresh to see another, plus a guided link for the visitor who cannot put it into words.
// It replaces the six founder rows, the six category pills and the "More examples" panel on the first screen. It adds no sign-in
// element, and it is never the loudest thing: the box and its button stay the primary action.
//
// Tapping the example sends it as the first message exactly like a typed one, plus its playbook (so the intake asks the right
// questions even when the sentence would not match by keyword: see lib/founder-starters.ts). Tapping the refresh only swaps the
// example. The guided link opens the existing one-tap category pills in guided mode (parent-owned); nothing new is sent.
// Plain buttons, 44-48px touch height, disabled while a request is in flight, the app's own tokens.

import { useState } from 'react'
import { DISAGREE_COPY as C, ROTATING_STARTERS, nextStarterIndex } from '@/lib/front-door-copy'
import type { FounderStarter } from '@/lib/founder-starters'
import { track } from '@/lib/track'

interface Props {
  onPick:        (s: FounderStarter) => void
  onToggleGuided: () => void
  guidedOpen:    boolean
  disabled?:     boolean
}

export default function FrontDoorStarter({ onPick, onToggleGuided, guidedOpen, disabled = false }: Props) {
  const [idx, setIdx] = useState(0)   // starts at the first of the six on the server and the client: no hydration mismatch
  const s = ROTATING_STARTERS[idx]

  return (
    <section aria-label="Examples to start from" style={{ width: '100%', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <p style={{ fontSize: 12.5, color: 'var(--text-3)', margin: 0 }}>{C.starterLead}</p>
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 8 }}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onPick(s)}
          aria-live="polite"
          style={{
            flex: 1, textAlign: 'left', minHeight: 48, padding: '10px 14px', borderRadius: 12, fontFamily: 'inherit',
            fontSize: 14.5, lineHeight: 1.4, color: 'var(--text-1)', background: 'var(--bg-card)', border: '1px solid var(--border-dim)',
            cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.6 : 1,
          }}
        >
          {s.label}
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-label={C.cycleLabel}
          title={C.cycleLabel}
          onClick={() => { track('starter_cycled', { position: idx }); setIdx(i => nextStarterIndex(i)) }}
          style={{
            width: 48, minHeight: 48, borderRadius: 12, fontFamily: 'inherit', fontSize: 18, lineHeight: 1,
            color: 'var(--text-3)', background: 'transparent', border: '1px solid var(--border-dim)',
            cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.6 : 1,
          }}
        >
          <span aria-hidden="true">{'\u21BB'}</span>
        </button>
      </div>
      <button
        type="button"
        disabled={disabled}
        aria-expanded={guidedOpen}
        onClick={onToggleGuided}
        style={{
          alignSelf: 'center', background: 'none', border: 'none', padding: '6px 4px', fontFamily: 'inherit', fontSize: 12.5,
          color: 'var(--text-3)', textDecoration: 'underline', cursor: disabled ? 'default' : 'pointer', textAlign: 'center',
        }}
      >
        {C.guided}
      </button>
    </section>
  )
}
