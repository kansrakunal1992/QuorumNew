// lib/first-visit-intro-css.ts
// ── Stylesheet for the first-visit intro overlay (pure: a string) ───────────────────────────────────────────────────
// One fixed overlay, one 7-second timeline. Every element has ONE keyframe set spanning the whole 7 seconds, with the
// stops generated from the shared timeline `T` (lib/first-visit-intro.ts), so the beats cannot drift apart.
// Fonts and colours: the display serif and body sans are the app's existing --font-display / --font-body. The scene has its own
// scoped tokens (dark by default, light when the visitor's theme is light) and uses the app's --gold for the input pulse.
// Performance: transform / opacity / stroke-dashoffset only, no backdrop-filter, no images, no scripts.

import { INTRO_DURATION_S as D, T, keyframes as kf } from '@/lib/first-visit-intro'

const PANEL_START = (tier: number) => T.panelsIn + tier * T.panelStagger

export function buildIntroCss(): string {
  const panelFrames = [0, 1, 2].map(tier => {
    const s = PANEL_START(tier)
    const from = 'opacity:0;transform:translateY(46px) rotateY(var(--ry)) scale(.96)'
    const to   = 'opacity:1;transform:translateY(0) rotateY(var(--ry)) scale(1)'
    return kf(`qi-panel-${tier}`, [[0, from], [s, from], [s + T.panelsIn_dur, to], [T.panelsOut[0], to],
      [T.panelsOut[1], 'opacity:0;transform:translateY(10px) rotateY(var(--ry)) scale(1.02,.02)']])
  }).join('')

  const frames = [
    kf('qi-root',   [[0, 'opacity:1'], [T.rootOut[0], 'opacity:1'], [T.rootOut[1], 'opacity:0']]),
    kf('qi-chrome', [[0, 'opacity:0'], [T.chromeIn[0], 'opacity:0'], [T.chromeIn[1], 'opacity:1']]),
    kf('qi-h1', [
      [0,             'opacity:0;top:var(--h1a);transform:translate(-50%,-46%) scale(1)'],
      [T.h1In[0],     'opacity:0;top:var(--h1a);transform:translate(-50%,-46%) scale(1)'],
      [T.h1In[1],     'opacity:1;top:var(--h1a);transform:translate(-50%,-50%) scale(1)'],
      [T.h1Move[0],   'opacity:1;top:var(--h1a);transform:translate(-50%,-50%) scale(1)'],
      [T.h1Move[1],   'opacity:1;top:var(--h1b);transform:translate(-50%,-50%) scale(.8)'],
      [T.h1Out[0],    'opacity:1;top:var(--h1b);transform:translate(-50%,-50%) scale(.8)'],
      [T.h1Out[1],    'opacity:0;top:var(--h1b);transform:translate(-50%,-50%) scale(.8)'],
    ]),
    kf('qi-arc', [
      [0, 'stroke-dashoffset:1;opacity:1'], [T.arcDraw[0], 'stroke-dashoffset:1;opacity:1'],
      [T.arcDraw[1], 'stroke-dashoffset:0;opacity:1'], [T.arcFade[0], 'stroke-dashoffset:0;opacity:1'], [T.arcFade[1], 'stroke-dashoffset:0;opacity:.0'],
    ]),
    kf('qi-glow', [[0, 'opacity:0'], [1.2, 'opacity:0'], [2.0, 'opacity:.9'], [4.0, 'opacity:.9'], [4.9, 'opacity:.25'], [5.9, 'opacity:.95']]),
    panelFrames,
    kf('qi-b2', [[0, 'opacity:0'], [T.beat2In[0], 'opacity:0'], [T.beat2In[1], 'opacity:1'], [T.beat2Out[0], 'opacity:1'], [T.beat2Out[1], 'opacity:0']]),
    kf('qi-h2', [[0, 'opacity:0'], [T.beat3In[0], 'opacity:0'], [T.beat3In[1], 'opacity:1']]),
    kf('qi-lines',  [[0, 'opacity:0;transform:scaleY(1)'], [T.linesDraw[0], 'opacity:0;transform:scaleY(1)'], [T.linesDraw[0] + 0.1, 'opacity:1;transform:scaleY(1)'],
      [T.linesConverge[0], 'opacity:1;transform:scaleY(1)'], [T.linesConverge[1], 'opacity:.75;transform:scaleY(.3)']]),
    kf('qi-draw',   [[0, 'stroke-dashoffset:1'], [T.linesDraw[0], 'stroke-dashoffset:1'], [T.linesDraw[1], 'stroke-dashoffset:0']]),
    kf('qi-word',   [[0, 'opacity:0;letter-spacing:.55em'], [T.wordIn[0], 'opacity:0;letter-spacing:.55em'], [T.wordIn[1], 'opacity:1;letter-spacing:.36em']]),
    kf('qi-tag',    [[0, 'opacity:0'], [T.tagIn[0], 'opacity:0'], [T.tagIn[1], 'opacity:1']]),
  ].join('')

  const ease = 'cubic-bezier(.4,0,.2,1)'
  const run  = (name: string, extra = '') => `animation:${name} ${D}s ${ease} both;${extra}`

  return `
html[data-intro="1"]{overflow:hidden}
.qi{display:none;position:fixed;inset:0;z-index:9990;overflow:hidden;color:var(--qi-fg);background:var(--qi-bg);
  --qi-bg:radial-gradient(120% 90% at 50% 70%,#17120d 0%,#0a0b0f 46%,#05060a 100%);
  --qi-fg:#efe8dc;--qi-fg2:rgba(239,232,220,.62);--qi-line-a:rgba(232,196,138,.0);--qi-line-b:rgba(240,206,150,.95);
  --qi-glass:linear-gradient(165deg,rgba(255,244,226,.10),rgba(255,244,226,.02));--qi-edge:rgba(240,206,150,.34);--qi-edge-hi:rgba(255,236,205,.35);
  --qi-halo:rgba(226,170,96,.30);--qi-floor:rgba(226,170,96,.20);
  --h1a:42%;--h1b:19%;
  font-family:var(--font-body);}
html[data-theme="light"] .qi{
  --qi-bg:radial-gradient(120% 90% at 50% 70%,#fbf7f0 0%,#f1ebe1 52%,#e8e0d3 100%);
  --qi-fg:#1b1612;--qi-fg2:rgba(27,22,18,.62);--qi-line-b:rgba(150,104,40,.9);
  --qi-glass:linear-gradient(165deg,rgba(255,255,255,.75),rgba(255,255,255,.28));--qi-edge:rgba(140,100,45,.30);--qi-edge-hi:rgba(255,255,255,.9);
  --qi-halo:rgba(200,150,80,.28);--qi-floor:rgba(200,150,80,.16);}
html[data-intro="1"] .qi{display:block;${run('qi-root', 'animation-timing-function:linear;animation-fill-mode:forwards;')}}
html[data-intro="1"] .qi.qi--leaving{animation:qi-leave .45s ease forwards;pointer-events:none}
@keyframes qi-leave{from{opacity:1}to{opacity:0}}
.qi *{box-sizing:border-box}
.qi-chrome{position:absolute;left:0;right:0;top:0;display:flex;justify-content:space-between;align-items:center;padding:calc(20px + env(safe-area-inset-top,0px)) clamp(18px,4vw,48px) 0;z-index:3;${run('qi-chrome', 'animation-fill-mode:forwards;')}}
.qi-brand{display:flex;align-items:center;gap:12px;letter-spacing:.34em;font-size:.82rem;text-transform:uppercase;color:var(--qi-fg)}
.qi-brand svg{width:30px;height:30px;stroke:var(--qi-line-b);fill:none;stroke-width:1.4}
.qi-skip{appearance:none;background:none;border:0;color:var(--qi-fg);font:inherit;font-size:.95rem;cursor:pointer;padding:10px 6px;display:inline-flex;gap:8px;align-items:center;opacity:.9}
.qi-skip:hover{opacity:1}.qi-skip:focus-visible{outline:1px solid var(--qi-line-b);outline-offset:4px;border-radius:4px}
.qi-stage{position:absolute;inset:0;z-index:2}
.qi-glow{position:absolute;left:50%;top:62%;width:min(900px,120vw);height:46%;transform:translate(-50%,-50%);background:radial-gradient(closest-side,var(--qi-halo),transparent 70%);${run('qi-glow')}}
.qi-h1,.qi-h2{position:absolute;left:50%;width:92%;text-align:center;font-family:var(--font-display);font-weight:400;color:var(--qi-fg);line-height:1.08}
.qi-h1{font-size:clamp(2.1rem,6.2vw,4.4rem);${run('qi-h1')}}
.qi-h2{top:33%;transform:translateX(-50%);font-size:clamp(1.5rem,3.6vw,2.5rem);${run('qi-h2')}}
.qi-h1 em,.qi-h2 em,.qi-b2 em{font-style:italic}
.qi-arc{position:absolute;left:0;top:57%;width:100%;height:24%;overflow:visible}
.qi-arc path{fill:none;stroke:url(#qiGrad);stroke-width:1.6;stroke-dasharray:1;stroke-linecap:round;${run('qi-arc')}}
.qi-panels{position:absolute;left:50%;top:29%;width:min(1100px,94vw);height:min(290px,31vh);transform:translateX(-50%);perspective:1500px}
.qi-panel{position:absolute;top:0;height:calc(100% * var(--hh,1));left:var(--l);width:var(--w);border:1px solid var(--qi-edge);border-radius:6px;background:var(--qi-glass);
  box-shadow:0 0 44px var(--qi-halo),inset 0 1px 0 var(--qi-edge-hi);display:flex;align-items:center;justify-content:center;text-align:center;transform-origin:50% 100%}
.qi-panel::after{content:"";position:absolute;left:0;right:0;top:100%;height:55%;background:linear-gradient(to bottom,var(--qi-floor),transparent);opacity:.8;border-radius:0 0 6px 6px}
.qi-panel[data-tier="0"]{animation:qi-panel-0 ${D}s ${ease} both}
.qi-panel[data-tier="1"]{animation:qi-panel-1 ${D}s ${ease} both}
.qi-panel[data-tier="2"]{animation:qi-panel-2 ${D}s ${ease} both}
.qi-p1{--l:1%;--w:16%;--ry:30deg;--hh:.92}.qi-p2{--l:19%;--w:15%;--ry:22deg;--hh:.98}.qi-p3{--l:34.5%;--w:31%;--ry:0deg}
.qi-p4{--l:66%;--w:15%;--ry:-22deg;--hh:.98}.qi-p5{--l:83%;--w:16%;--ry:-30deg;--hh:.92}
.qi-lab{font-family:var(--font-display);font-size:clamp(.85rem,1.7vw,1.3rem);line-height:1.35;color:var(--qi-fg2)}
.qi-lab i{display:block;font-size:.8em;opacity:.8}
.qi-b2{font-family:var(--font-display);font-size:clamp(1.15rem,2.9vw,2.2rem);line-height:1.15;padding:0 6%;color:var(--qi-fg);${run('qi-b2')}}
.qi-lines{position:absolute;left:0;top:47%;width:100%;height:26%;transform-origin:50% 50%;${run('qi-lines')}}
.qi-lines svg{width:100%;height:100%;overflow:visible}
.qi-lines path{fill:none;stroke:var(--qi-line-b);stroke-width:1.1;stroke-dasharray:1;opacity:.85;${run('qi-draw')}}
.qi-word{position:absolute;left:50%;top:71%;transform:translateX(-50%);padding-left:.36em;font-size:clamp(1.3rem,3.2vw,2.1rem);font-weight:400;color:var(--qi-fg);white-space:nowrap;${run('qi-word')}}
.qi-tag{position:absolute;left:50%;top:79%;width:90%;text-align:center;transform:translateX(-50%);font-size:clamp(.82rem,1.5vw,1rem);letter-spacing:.06em;color:var(--qi-fg2);${run('qi-tag')}}
@media (max-width:640px){
  .qi{--h1a:40%;--h1b:15%}
  .qi-p1,.qi-p5{display:none}
  .qi-p2{--l:0%;--w:25%}.qi-p3{--l:27%;--w:46%}.qi-p4{--l:75%;--w:25%}
  .qi-panels{top:27%;height:30vh}.qi-h2{top:31%}.qi-word{top:68%}.qi-tag{top:75%}.qi-arc{top:55%}
}
@media (prefers-reduced-motion:reduce){.qi{display:none!important}html[data-intro="1"]{overflow:auto}}
${frames}`.replace(/\n\s*/g, '\n').trim()
}
