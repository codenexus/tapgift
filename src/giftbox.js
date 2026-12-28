// The gift-box reveal: a box that wobbles, pops its lid, bursts into pixel confetti and releases the occasion icon,
// then the page submits the same form it always did, so the gift is still only revealed by a POST.
//
// Everything is CSS animation on inline SVG, driven by one small nonce'd script, so it fits the strict
// Content-Security-Policy (no fetch, no images, no inline styles). Without JavaScript the box is simply a submit button,
// and with "reduce motion" on, the animations are off and the button submits at once.

const confettiCount = 24;

export const confettiHtml = `<span class="confetti" aria-hidden="true">${'<i></i>'.repeat(confettiCount)}</span>`;

const boxSvg = `<svg class="gb" viewBox="0 0 120 110" aria-hidden="true" focusable="false">
<rect class="gb-body" x="18" y="52" width="84" height="54" rx="6"/>
<path class="gb-shade" d="M60 52h36a6 6 0 0 1 6 6v42a6 6 0 0 1-6 6H60z"/>
<rect class="gb-ribbon" x="54" y="52" width="12" height="54"/>
<g class="gb-lid"><rect class="gb-lidtop" x="12" y="36" width="96" height="20" rx="5"/>
<rect class="gb-ribbon" x="54" y="36" width="12" height="20"/>
<ellipse class="gb-ribbon" cx="46" cy="28" rx="13" ry="8" transform="rotate(-25 46 28)"/>
<ellipse class="gb-ribbon" cx="74" cy="28" rx="13" ry="8" transform="rotate(25 74 28)"/>
<circle class="gb-ribbon" cx="60" cy="31" r="6"/></g></svg>`;

// `prize` is the inline SVG that rises out of the box (the occasion's pixel art, or the gift icon).
export function giftBoxHtml(prize, { preview = false } = {}) {
  const button = `<button ${preview ? 'type="button" data-preview ' : ''}class="gb-button" data-gift-box aria-label="${preview ? 'Preview the reveal' : 'Reveal gift'}">
<span class="gb-glow"></span><span class="gb-prize">${prize}</span><span class="gb-box">${boxSvg}</span>
<span class="gb-hint">Tap to open</span></button>${confettiHtml}`;
  return preview ? `<div class="stage" data-gift-stage>${button}</div>` : `<form method="post" class="stage" data-gift-stage>${button}</form>`;
}

export const giftBoxScript = `
  const stage = document.querySelector('[data-gift-stage]');
  const trigger = document.querySelector('[data-gift-box]');
  const sample = document.querySelector('[data-sample]');
  if (sample) sample.hidden = true;
  if (stage && trigger) {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const form = stage.tagName === 'FORM' ? stage : null;
    let busy = false;
    const finish = () => {
      if (form) form.submit();
      else if (sample) { sample.hidden = false; sample.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); }
    };
    trigger.addEventListener('click', event => {
      if (busy) { event.preventDefault(); return; }
      busy = true;
      if (reduce && form) return;
      event.preventDefault();
      stage.classList.add('opening');
      setTimeout(finish, reduce ? 0 : 1500);
    });
    addEventListener('pageshow', event => {
      if (event.persisted) { stage.classList.remove('opening'); busy = false; }
    });
  }
`;

// Confetti pieces fly out on a fixed, hand-tuned spread (no randomness, so the CSS is the same on every response).
const confettiRules = Array.from({ length: confettiCount }, (_, index) => {
  const angle = (index / confettiCount) * Math.PI * 2 + (index % 3) * 0.15;
  const radius = 110 + ((index * 37) % 90);
  const dx = Math.round(Math.cos(angle) * radius);
  const dy = Math.round(Math.sin(angle) * radius * 0.75 - 30 + (index % 4) * 14);
  const spin = ((index * 97) % 720) - 360;
  return `.confetti i:nth-child(${index + 1}){--dx:${dx}px;--dy:${dy}px;--r:${spin}deg;--c:var(--cf${index % 5})}`;
}).join('\n');

export const giftBoxStyles = `
/* Gift box reveal */
.public{overflow-x:clip}
.stage{position:relative;width:min(100%,15rem);margin:1.25rem auto .25rem}
button.gb-button{position:relative;display:block;width:100%;min-height:0;padding:0;background:none;border:0;color:inherit;
  font-weight:inherit;filter:none;border-radius:var(--radius)}
button.gb-button:hover{filter:none}
.gb-button:focus-visible{outline:3px solid var(--accent-text);outline-offset:6px}
.gb-box{display:block;animation:gb-bob 2.6s ease-in-out infinite}
.gb{display:block;width:100%;height:auto;overflow:visible;filter:drop-shadow(0 14px 14px rgb(0 0 0/.18));transition:transform .2s}
.gb-button:hover .gb{transform:scale(1.04)}
.gb-body{fill:var(--accent)}
.gb-shade{fill:rgb(0 0 0/.16)}
.gb-lidtop{fill:color-mix(in srgb,var(--accent) 80%,#fff)}
.gb-ribbon{fill:#ffcf56;stroke:rgb(0 0 0/.2);stroke-width:.8}
.gb-lid{transform-box:fill-box;transform-origin:50% 100%;animation:gb-tease 4.2s ease-in-out infinite}
.gb-hint{display:block;margin-top:.9rem;text-align:center;font-weight:650;color:var(--muted);animation:gb-pulse 1.8s ease-in-out infinite}
.gb-glow{position:absolute;left:50%;top:30%;width:120%;aspect-ratio:1;margin-left:-60%;margin-top:-30%;border-radius:50%;opacity:0;pointer-events:none;
  background:radial-gradient(circle,color-mix(in srgb,var(--accent) 55%,#fff) 0,transparent 65%)}
.gb-prize{position:absolute;left:50%;top:22%;width:4.2rem;height:4.2rem;margin-left:-2.1rem;color:var(--accent-text);opacity:0;pointer-events:none}
.gb-prize svg{display:block;width:100%;height:100%}
.confetti{position:absolute;left:50%;top:32%;width:0;height:0;pointer-events:none}
.confetti i{position:absolute;left:-.3rem;top:-.3rem;width:.6rem;height:.6rem;border-radius:1px;background:var(--c);opacity:0}
.confetti{--cf0:var(--accent-text);--cf1:#ffcf56;--cf2:#7dd3fc;--cf3:var(--accent);--cf4:#ff7aa8}
${confettiRules}

/* Opening: shake, pop the lid, light up, release the prize and the confetti, then the page continues. */
.opening .gb-box{animation:gb-shake .55s ease-in-out both}
.opening .gb-lid{animation:gb-lid .8s .55s cubic-bezier(.2,.7,.3,1) forwards}
.opening .gb-glow{animation:gb-glow 1s .5s ease-out forwards}
.opening .gb-prize{animation:gb-prize .9s .6s cubic-bezier(.2,1.3,.4,1) forwards}
.opening .confetti i{animation:gb-confetti 1.2s .55s cubic-bezier(.1,.7,.3,1) both}
.opening .gb-hint{animation:none;opacity:0;transition:opacity .2s}

/* Arriving: the revealed gift pops in and confetti bursts over it. */
.arrive{position:relative}
.arrive .confetti{top:6.5rem}
.arrive>*:not(.confetti){animation:gb-rise .5s ease-out both}
.arrive>.ticket{animation:gb-arrive .8s cubic-bezier(.2,1.3,.4,1) both}
.arrive>:nth-child(3){animation-delay:.12s}.arrive>:nth-child(4){animation-delay:.2s}.arrive>:nth-child(5){animation-delay:.28s}
.arrive>:nth-child(6){animation-delay:.36s}.arrive>:nth-child(7){animation-delay:.44s}
.arrive .confetti i{animation:gb-confetti 1.3s .15s cubic-bezier(.1,.7,.3,1) both}

@keyframes gb-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-.4rem)}}
@keyframes gb-tease{0%,84%,100%{transform:rotate(0)}88%{transform:rotate(-5deg) translateY(-3px)}93%{transform:rotate(4deg) translateY(-2px)}97%{transform:rotate(-1deg)}}
@keyframes gb-pulse{0%,100%{opacity:.55}50%{opacity:1}}
@keyframes gb-shake{0%,100%{transform:translateX(0) rotate(0)}15%{transform:translateX(-7px) rotate(-3deg)}30%{transform:translateX(7px) rotate(3deg)}
  45%{transform:translateX(-6px) rotate(-2deg)}60%{transform:translateX(6px) rotate(2deg)}78%{transform:translateX(-3px)}90%{transform:translateX(3px)}}
@keyframes gb-lid{0%{transform:translate(0,0) rotate(0);opacity:1}35%{transform:translate(6px,-62px) rotate(14deg);opacity:1}
  100%{transform:translate(58px,26px) rotate(64deg);opacity:0}}
@keyframes gb-glow{0%{opacity:0;transform:scale(.2)}35%{opacity:.95}100%{opacity:0;transform:scale(1.7)}}
@keyframes gb-prize{0%{opacity:0;transform:translateY(40%) scale(.3)}30%{opacity:1}100%{opacity:1;transform:translateY(-80%) scale(1.2)}}
@keyframes gb-confetti{0%{opacity:1;transform:translate(0,0) rotate(0) scale(.5)}15%{opacity:1}
  70%{opacity:1}100%{opacity:0;transform:translate(var(--dx),var(--dy)) rotate(var(--r)) scale(1)}}
@keyframes gb-arrive{0%{opacity:0;transform:scale(.7) translateY(24px)}100%{opacity:1;transform:none}}
@keyframes gb-rise{0%{opacity:0;transform:translateY(14px)}100%{opacity:1;transform:none}}

@media (prefers-reduced-motion:reduce){
  .gb-box,.gb-lid,.gb-hint,.arrive>*,.arrive>.ticket{animation:none!important}
  .gb{transition:none}
  .confetti{display:none}
}
`;
