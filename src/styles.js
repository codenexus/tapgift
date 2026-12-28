// One stylesheet for every page. The Content-Security-Policy allows only a nonce'd <style>,
// so there are no external fonts, no inline style attributes and no CDN: system fonts and plain CSS.
// Change the look by editing the tokens in :root, or set ACCENT_COLOR (see README).
// One-click accent presets on the Settings page. Each is dark enough to read as link text on a light page.
export const presetColors = [
  ['Indigo', '#5b5bd6'], ['Blue', '#2563eb'], ['Teal', '#0f766e'], ['Green', '#15803d'],
  ['Orange', '#c2410c'], ['Rose', '#be123c'], ['Purple', '#7e22ce'], ['Slate', '#475569'],
];

import { giftBoxStyles } from './giftbox.js';
import { occasions } from './templates.js';

export const styles = `
/* Tokens */
:root{
  color-scheme:light dark;
  --accent:#5b5bd6;--accent-ink:#fff;--accent-end:#323276;
  /* The accent nudged toward black (light mode) or white (dark mode), for text, icons and focus rings. */
  --accent-text:color-mix(in srgb,var(--accent) 75%,#000);
  --bg:#f6f5f2;--surface:#fff;--surface-2:#f0eee9;--text:#1d1c1a;--muted:#67645d;--border:#dcd9d1;
  --danger:#b42318;--danger-bg:#fef3f2;--ok:#067647;--ok-bg:#ecfdf3;--warn:#b54708;--warn-bg:#fffaeb;
  --radius:14px;--radius-sm:9px;
  --shadow:0 1px 2px rgb(0 0 0/.05),0 10px 30px rgb(0 0 0/.07);
  --font:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
  --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;
}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){
  --bg:#131312;--surface:#1d1c1a;--surface-2:#272624;--text:#f1efea;--muted:#a5a199;--border:#3a3835;
  --danger:#f97066;--danger-bg:#2b1412;--ok:#47cd89;--ok-bg:#10231a;--warn:#fdb022;--warn-bg:#2a2010;
  --shadow:0 1px 2px rgb(0 0 0/.4);
  --accent-text:color-mix(in srgb,var(--accent) 65%,#fff);
}}
:root[data-theme=light]{color-scheme:light}
:root[data-theme=dark]{color-scheme:dark;
  --bg:#131312;--surface:#1d1c1a;--surface-2:#272624;--text:#f1efea;--muted:#a5a199;--border:#3a3835;
  --danger:#f97066;--danger-bg:#2b1412;--ok:#47cd89;--ok-bg:#10231a;--warn:#fdb022;--warn-bg:#2a2010;
  --shadow:0 1px 2px rgb(0 0 0/.4);
  --accent-text:color-mix(in srgb,var(--accent) 65%,#fff);
}

/* Base */
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;background:var(--bg);color:var(--text);
  font:16px/1.55 var(--font);-webkit-font-smoothing:antialiased}
/* Texture: a soft accent glow and a faint dot grid (::before), plus fine grain (::after), all behind the content and
   fading out toward the bottom. Surfaces stay solid, so text never sits on the pattern. No images are fetched: the
   grain is an inline SVG noise filter. */
body::before,body::after{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;
  -webkit-mask-image:linear-gradient(#000 40%,transparent 100%);mask-image:linear-gradient(#000 40%,transparent 100%)}
body::before{background:
    radial-gradient(60rem 28rem at 50% -8rem,color-mix(in srgb,var(--accent) 18%,transparent),transparent 70%),
    radial-gradient(circle at 1px 1px,color-mix(in srgb,var(--text) 16%,transparent) 1.1px,transparent 1.6px) 0 0/22px 22px}
body::after{opacity:.07;
  background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) body::after{filter:invert(1);opacity:.06}}
:root[data-theme=dark] body::after{filter:invert(1);opacity:.06}
h1,h2,h3{line-height:1.2;margin:0}
h1{font-size:clamp(1.65rem,5vw,2.25rem);letter-spacing:-.025em;font-weight:750}
h2{font-size:1.1rem;font-weight:700}
p{margin:0 0 1rem}
a{color:var(--accent-text);text-underline-offset:.18em}
a:hover{text-decoration-thickness:2px}
code{font-family:var(--mono);font-size:.95em;overflow-wrap:anywhere;user-select:all}
img{max-width:100%}
:focus-visible{outline:3px solid var(--accent-text);outline-offset:2px;border-radius:4px}
.muted{color:var(--muted)}
.small{font-size:.875rem}

/* Layout */
.topbar{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:max(.85rem,env(safe-area-inset-top)) clamp(16px,4vw,32px) .85rem;
  background:var(--surface);border-bottom:1px solid var(--border)}
.brand{display:inline-flex;align-items:center;gap:.55rem;font-weight:750;color:var(--text);text-decoration:none;letter-spacing:-.01em}
.brand svg,.mark svg{width:1.5rem;height:1.5rem;color:var(--accent-text);flex:none}
.nav{display:flex;gap:.25rem;margin-right:auto;margin-left:.75rem}
.nav a{padding:.4rem .75rem;border-radius:var(--radius-sm);color:var(--muted);font-weight:600;font-size:.9rem;text-decoration:none}
.nav a:hover{background:var(--surface-2);color:var(--text)}
.nav a[aria-current=page]{background:var(--surface-2);color:var(--text)}
.pill{font-size:.75rem;font-weight:650;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
.wrap{width:min(100%,44rem);margin:0 auto;padding:clamp(20px,5vw,40px) clamp(16px,4vw,24px) 56px;flex:1}
.wrap.narrow{width:min(100%,30rem);display:flex;flex-direction:column;justify-content:center}
.stack>*+*{margin-top:1.25rem}
.public h1{text-align:center;margin-bottom:.35rem}
.public .stack,.public .alert{margin-top:1.25rem}
.public .lead{text-align:center}
.center{text-align:center}
.mark{display:grid;place-items:center;width:3.25rem;height:3.25rem;margin:0 auto 1.1rem;border-radius:50%;
  background:color-mix(in srgb,var(--accent) 14%,var(--surface))}
.mark svg{width:1.7rem;height:1.7rem}
.lead{color:var(--muted);font-size:1.05rem;margin:.6rem 0 1.5rem}
.crumb{margin:0 0 .35rem;font-size:.9rem}
.page-head{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem 1rem}
.page-head+*{margin-top:1.5rem!important}

/* Cards */
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:clamp(16px,4vw,24px);box-shadow:var(--shadow)}
.card>h2{margin-bottom:.35rem}
.card>p.muted{margin-bottom:1rem}

/* Buttons */
.btn,button{font:inherit;font-weight:650;line-height:1.2;display:inline-flex;align-items:center;justify-content:center;gap:.4rem;
  min-height:2.75rem;padding:.6rem 1.1rem;border-radius:var(--radius-sm);border:1px solid transparent;cursor:pointer;
  text-decoration:none;background:var(--accent);color:var(--accent-ink);transition:filter .12s,background .12s}
.btn:hover,button:hover{filter:brightness(1.08)}
.btn:active,button:active{filter:brightness(.95)}
.btn-secondary{background:var(--surface);color:var(--text);border-color:var(--border)}
.btn-secondary:hover{background:var(--surface-2);filter:none}
.btn-danger{background:var(--surface);color:var(--danger);border-color:color-mix(in srgb,var(--danger) 45%,var(--border))}
.btn-danger:hover{background:var(--danger-bg);filter:none}
.btn-sm{min-height:2.25rem;padding:.35rem .75rem;font-size:.9rem}
.btn-block{display:flex;width:100%;min-height:3.1rem;font-size:1.05rem}
.actions{display:flex;flex-wrap:wrap;gap:.65rem}
.actions form{margin:0}

/* Forms */
form{margin:0}
.field{margin-bottom:1.1rem}
label{display:block;font-weight:650;font-size:.95rem;margin-bottom:.3rem}
input,textarea,select{display:block;width:100%;font:inherit;color:var(--text);background:var(--surface);
  border:1px solid var(--border);border-radius:var(--radius-sm);padding:.6rem .75rem;min-height:2.75rem}
textarea{resize:vertical}
input::placeholder,textarea::placeholder{color:color-mix(in srgb,var(--muted) 70%,transparent)}
input:hover,textarea:hover,select:hover{border-color:color-mix(in srgb,var(--muted) 55%,var(--border))}
input:focus-visible,textarea:focus-visible,select:focus-visible{outline:3px solid color-mix(in srgb,var(--accent) 45%,transparent);outline-offset:0;border-color:var(--accent-text)}
input[type=file]{padding:.45rem;min-height:0}
.check{display:flex;align-items:center;gap:.55rem;font-weight:500}
.check input{width:1.1rem;height:1.1rem;min-height:0;margin:0}
.hint{font-size:.85rem;color:var(--muted);margin:.3rem 0 0;font-weight:400}
.inline-form{display:flex;flex-wrap:wrap;gap:.65rem;align-items:flex-end}
.inline-form .field{flex:1 1 14rem;margin:0}

/* Status badges */
.badge{display:inline-flex;align-items:center;gap:.4rem;font-size:.8rem;font-weight:650;padding:.2rem .65rem;border-radius:999px;
  border:1px solid var(--border);background:var(--surface-2);color:var(--muted);white-space:nowrap}
.badge::before{content:"";width:.5rem;height:.5rem;border-radius:50%;background:currentColor}
.badge-active{background:var(--ok-bg);color:var(--ok);border-color:color-mix(in srgb,var(--ok) 35%,transparent)}
.badge-inactive{background:var(--warn-bg);color:var(--warn);border-color:color-mix(in srgb,var(--warn) 35%,transparent)}

/* Card list */
.rows{list-style:none;margin:0;padding:0;border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;background:var(--surface)}
.rows li+li{border-top:1px solid var(--border)}
.row{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:.9rem 1.1rem;color:var(--text);text-decoration:none}
.row:hover{background:var(--surface-2)}
.row-title{font-weight:650;overflow-wrap:anywhere}
.empty{text-align:center;color:var(--muted);padding:2rem 1rem;border:1px dashed var(--border);border-radius:var(--radius);background:var(--surface)}
.empty p{margin:0}

/* QR previews */
.qr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(12rem,1fr));gap:1.25rem;margin:1rem 0 1.25rem}
.qr-item{display:flex;flex-direction:column;align-items:center;gap:.65rem;text-align:center}
.qr-item .hint{margin:.15rem 0 0}
.qr-frame{width:100%;max-width:13rem;padding:.6rem;background:#fff;border:1px solid var(--border);border-radius:var(--radius-sm)}
.qr-frame svg{display:block;width:100%;height:auto}

/* Settings */
.swatches{display:grid;grid-template-columns:repeat(auto-fill,minmax(7rem,1fr));gap:.6rem}
.swatch{justify-content:flex-start;background:var(--surface);color:var(--text);border-color:var(--border);font-size:.9rem}
.swatch::before{content:"";width:1.15rem;height:1.15rem;border-radius:50%;flex:none;background:var(--dot);box-shadow:inset 0 0 0 1px rgb(0 0 0/.15)}
.swatch:hover{background:var(--surface-2);filter:none}
.swatch[aria-pressed=true]{border-color:var(--accent-text);box-shadow:0 0 0 2px var(--accent-text)}
${presetColors.map(([, hex], index) => `.sw-${index}{--dot:${hex}}`).join('')}
.color-row{display:flex;flex-wrap:wrap;gap:.75rem;align-items:flex-end}
.color-row input[type=color]{width:3.25rem;flex:none;padding:.2rem;cursor:pointer}
.color-row .field{flex:1 1 9rem;margin:0}
.reset{margin-top:1rem}

/* Occasion themes */
.occasions{display:grid;grid-template-columns:repeat(auto-fill,minmax(9.5rem,1fr));gap:.9rem;margin-top:1rem}
.occasion{display:flex;flex-direction:column;gap:.5rem;text-align:center}
.occasion-art{display:grid;place-items:center;height:5.5rem;border-radius:var(--radius-sm);
  background:linear-gradient(145deg,var(--oc),var(--oc-end));color:var(--oc-ink)}
.occasion-art svg{width:3.1rem;height:3.1rem}
.occasion strong{font-size:.95rem}
${occasions.map(o => `.oc-${o.id}{--oc:${o.accent};--oc-end:${o.end};--oc-ink:${o.ink}}`).join('')}
.pick .occasion{position:relative;cursor:pointer;font-weight:400}
.pick input{position:absolute;opacity:0;width:1px;height:1px;min-height:0;padding:0;border:0}
.pick .occasion-art{border:2px solid transparent;transition:box-shadow .12s}
.pick input:checked+.occasion-art{box-shadow:0 0 0 3px var(--surface),0 0 0 6px var(--accent-text)}
.pick input:focus-visible+.occasion-art{outline:3px solid var(--accent-text);outline-offset:3px}
.pick .occasion:hover .occasion-art{filter:brightness(1.08)}
.oc-classic{--oc:var(--accent);--oc-end:var(--accent-end);--oc-ink:var(--accent-ink)}
.ticket-deco{display:flex;justify-content:center;gap:.8rem;padding:.9rem 1rem 0;opacity:.3}
.ticket-deco svg{width:1.05rem;height:1.05rem}
.mark-art{width:4rem;height:4rem}
.mark-art svg{width:2.15rem;height:2.15rem}
.note-box{padding:.75rem 1rem;border-radius:var(--radius-sm);background:var(--surface-2);color:var(--muted);font-size:.9rem;text-align:center}

/* Light/dark toggle: the sun shows while dark is active (click for light), the moon while light is active. */
.theme-toggle{min-height:2.25rem;width:2.25rem;padding:0;background:transparent;color:var(--muted);border-color:var(--border);flex:none}
.theme-toggle:hover{background:var(--surface-2);color:var(--text);filter:none}
.theme-toggle svg{width:1.15rem;height:1.15rem}
.theme-toggle[hidden]{display:none}
.theme-toggle .i-sun{display:none}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .theme-toggle .i-sun{display:block}:root:not([data-theme=light]) .theme-toggle .i-moon{display:none}}
:root[data-theme=dark] .theme-toggle .i-sun{display:block}
:root[data-theme=dark] .theme-toggle .i-moon{display:none}
.icon-link{display:inline-grid;place-items:center;width:2.25rem;height:2.25rem;border-radius:var(--radius-sm);color:var(--muted);border:1px solid var(--border)}
.icon-link:hover{background:var(--surface-2);color:var(--text)}
.icon-link[aria-current=page]{background:var(--surface-2);color:var(--text)}
.icon-link svg{width:1.15rem;height:1.15rem}
.top-actions form{margin:0}
button.icon-link{min-height:2.25rem;padding:0;background:transparent;font-weight:400}
button.icon-link:hover{filter:none}
.login-card{margin-top:1.25rem}
.top-actions{display:flex;align-items:center;gap:.75rem}
.public-toggle{position:fixed;top:.75rem;right:.75rem;background:var(--surface)}

/* Alerts */
.alert-ok{background:var(--ok-bg)!important;color:var(--ok)!important;border-color:color-mix(in srgb,var(--ok) 40%,transparent)!important}
.alert{padding:.85rem 1rem;border-radius:var(--radius-sm);border:1px solid color-mix(in srgb,var(--danger) 40%,transparent);
  background:var(--danger-bg);color:var(--danger);font-weight:550;margin-bottom:1rem}

/* Recipient gift */
.ticket{overflow:hidden;border-radius:var(--radius);color:var(--accent-ink);text-align:center;
  background:linear-gradient(145deg,var(--accent),var(--accent-end));box-shadow:var(--shadow)}
.ticket img{display:block;width:100%;max-height:15rem;object-fit:cover}
.ticket-body{padding:1.5rem 1.25rem 1.6rem}
.ticket-retailer{margin:0 0 .15rem;font-size:.85rem;font-weight:650;letter-spacing:.09em;text-transform:uppercase;opacity:.85}
.ticket-value{margin:0;font-size:clamp(2.2rem,9vw,3rem);font-weight:800;letter-spacing:-.03em;line-height:1.1;overflow-wrap:anywhere}
.note{margin:1.25rem 0 0;padding:1rem 1.15rem;border-left:4px solid var(--accent);background:var(--surface);
  border-radius:0 var(--radius-sm) var(--radius-sm) 0;white-space:pre-wrap;overflow-wrap:anywhere}
.copy-label{font-size:.8rem;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin-bottom:.35rem}
.copy-box{display:flex;align-items:center;justify-content:space-between;gap:.75rem;padding:.65rem .65rem .65rem 1rem;
  background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-sm)}
.copy-box code{font-size:1.1rem;font-weight:600}
.copy-box button{flex:none}
.copy-status{min-height:1.4rem;margin:0;text-align:center;font-size:.9rem;color:var(--ok);font-weight:600}
.copy-status:empty{display:none}

@media (prefers-reduced-motion:reduce){*{transition:none!important}}
${giftBoxStyles}`;
