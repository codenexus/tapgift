import { inkFor, isColor, mixWith } from './color.js';
import { confettiHtml, giftBoxHtml, giftBoxScript } from './giftbox.js';
import { presetColors, styles } from './styles.js';
import { occasionById, occasions, spriteSvg } from './templates.js';

export function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

const defaultAccent = '#5b5bd6';

function cleanText(value, max) {
  return typeof value === 'string' ? value.replace(/\p{Cc}/gu, '').trim().slice(0, max) : '';
}

// Optional settings. SITE_NAME, ACCENT_COLOR (#rrggbb) and RECIPIENT_TITLE are plain Worker variables; an accent
// color saved on the admin Settings page (`settings.accent`) takes precedence over ACCENT_COLOR. A card's occasion
// theme (see templates.js) replaces the colors, headline and pixel art on the pages that card's recipient sees.
export function themeFrom(env = {}, settings = {}, occasionId = '') {
  const saved = isColor(settings.accent) ? settings.accent.toLowerCase() : '';
  const configured = isColor(env.ACCENT_COLOR) ? env.ACCENT_COLOR.toLowerCase() : '';
  const occasion = occasionById(occasionId);
  const accent = occasion?.accent || saved || configured || defaultAccent;
  const ink = inkFor(accent);
  return {
    accent,
    ink,
    // The gift card fades to a darker shade under white text and a lighter one under dark text.
    accentEnd: occasion?.end || (ink === '#ffffff' ? mixWith(accent, [0, 0, 0], 0.55) : mixWith(accent, [255, 255, 255], 0.6)),
    accentSource: saved ? 'saved' : configured ? 'environment' : 'default',
    siteName: cleanText(env.SITE_NAME, 40) || 'Tapgift',
    recipientTitle: occasion?.headline || cleanText(env.RECIPIENT_TITLE, 80) || 'You have a gift',
    prompt: occasion?.prompt || 'Tap the box when you’re ready to open it.',
    sprite: occasion ? spriteSvg(occasion.sprite) : '',
    occasionId: occasion?.id || '',
  };
}

const giftIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>`;

// Runs in <head> before first paint so a saved choice never flashes the wrong theme. With no saved choice the page
// follows the system setting; one click then switches to the opposite and the choice sticks, even if the system changes.
const themeInit = `try{const t=localStorage.getItem('tapgift-theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t}catch{}`;

const themeScript = `
  const toggle = document.querySelector('[data-theme-toggle]');
  if (toggle) {
    const root = document.documentElement;
    const dark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
    const label = () => { toggle.setAttribute('aria-label', dark() ? 'Switch to light theme' : 'Switch to dark theme'); };
    toggle.hidden = false;
    label();
    toggle.addEventListener('click', () => {
      const next = dark() ? 'light' : 'dark';
      root.dataset.theme = next;
      try { localStorage.setItem('tapgift-theme', next); } catch {}
      label();
    });
  }
`;

const cogLink = active => `<a class="icon-link" href="/admin/settings" aria-label="Settings" title="Settings"${active ? ' aria-current="page"' : ''}>
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></a>`;

// Only the admin and sign-in pages offer installing as an app; recipient pages stay plain.
const appHead = `<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f6f5f2">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#131312">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">`;

const signOutForm = `<form method="post" action="/admin/logout"><button class="icon-link" aria-label="Sign out" title="Sign out">
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/></svg></button></form>`;

const themeButton = (extra = '') => `<button type="button" class="theme-toggle btn-secondary${extra}" data-theme-toggle hidden aria-label="Switch theme">
<svg class="i-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
<svg class="i-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button>`;

const copyScript = `
  for (const button of document.querySelectorAll('[data-copy]')) {
    button.addEventListener('click', async () => {
      const value = document.getElementById(button.dataset.copy);
      const status = document.getElementById('copy-status');
      try {
        await navigator.clipboard.writeText(value.textContent);
        status.textContent = 'Copied ' + button.dataset.copy + '.';
      } catch {
        const selection = window.getSelection();
        selection.selectAllChildren(value);
        status.textContent = 'Copy the selected text.';
      }
    });
  }
`;

// Live preview on the Settings page: updates the page's color variables as you pick, before anything is saved.
const accentScript = `
  const picker = document.getElementById('picker');
  const text = document.getElementById('accent');
  const channels = hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
  const mix = (hex, target, share) => '#' + channels(hex)
    .map((value, index) => Math.round(value * share + target[index] * (1 - share)).toString(16).padStart(2, '0')).join('');
  function ink(hex) {
    const [r, g, b] = channels(hex).map(value => value / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#14130f' : '#ffffff';
  }
  function preview(hex) {
    const root = document.documentElement.style;
    const light = ink(hex) !== '#ffffff';
    root.setProperty('--accent', hex);
    root.setProperty('--accent-ink', ink(hex));
    root.setProperty('--accent-end', light ? mix(hex, [255, 255, 255], 0.6) : mix(hex, [0, 0, 0], 0.55));
  }
  picker.addEventListener('input', () => { text.value = picker.value; preview(picker.value); });
  text.addEventListener('input', () => {
    if (/^#[0-9a-f]{6}$/i.test(text.value)) { picker.value = text.value.toLowerCase(); preview(text.value); }
  });
`;

const confirmScript = `
  for (const form of document.querySelectorAll('form[data-confirm]')) {
    form.addEventListener('submit', event => {
      if (!confirm(form.dataset.confirm)) event.preventDefault();
    });
  }
`;

// Wraps every response. `admin` pages get the top bar; recipient and error pages are a centered card.
export function page({
  title, body, nonce, theme = themeFrom(), admin = false, back, badge: titleBadge = '', nav = false, current = 'cards',
  signOut = false, login = false,
}) {
  const t = escapeHtml(title);
  const scripts = [
    themeScript,
    body.includes('data-gift-box') && giftBoxScript,
    body.includes('data-copy') && copyScript,
    body.includes('data-confirm') && confirmScript,
    body.includes('data-accent-form') && accentScript,
  ]
    .filter(Boolean).join('\n');
  const shell = login
    ? `${themeButton(' public-toggle')}<main class="wrap narrow public login"><div class="mark">${giftIcon}</div>
<h1>${escapeHtml(theme.siteName)}</h1><p class="lead">Sign in to manage your gift cards.</p>${body}</main>`
    : admin
    ? `<header class="topbar"><a class="brand" href="/admin">${giftIcon}<span>${escapeHtml(theme.siteName)}</span></a>
${nav ? `<nav class="nav" aria-label="Admin"><a href="/admin"${current === 'cards' ? ' aria-current="page"' : ''}>Cards</a>
</nav>`
    : '<span class="pill">Admin</span>'}
<div class="top-actions">${nav ? cogLink(current === 'settings') : ''}${themeButton()}${signOut ? signOutForm : ''}</div></header>
<main class="wrap stack">${back ? `<p class="crumb"><a href="${escapeHtml(back.href)}">← ${escapeHtml(back.label)}</a></p>` : ''}
<div class="page-head"><h1>${t}</h1>${titleBadge}</div>${body}</main>`
    : `${themeButton(' public-toggle')}<main class="wrap narrow public">${body.includes('data-gift-box') ? '' : `<div class="mark${theme.sprite ? ' mark-art' : ''}">${theme.sprite || giftIcon}</div>`}<h1>${t}</h1>${body}</main>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<link rel="icon" type="image/png" href="/icon-192.png">
${admin || login ? appHead : ''}<script nonce="${nonce}">${themeInit}</script>
<title>${t}</title><style nonce="${nonce}">${styles}:root{--accent:${theme.accent};--accent-ink:${theme.ink};--accent-end:${theme.accentEnd}}</style>
</head><body>${shell}
${scripts ? `<script nonce="${nonce}">${scripts}</script>` : ''}</body></html>`;
}

export function revealPrompt(theme = themeFrom()) {
  return `<p class="lead">${escapeHtml(theme.prompt)}</p>
    ${giftBoxHtml(theme.sprite || giftIcon)}`;
}

export function unavailablePage() {
  return `<p class="lead">There’s no active gift at this link right now. If you were expecting one, check with whoever gave you this card.</p>`;
}

export function alertPage(message) {
  return `<div class="alert" role="alert">${message}</div>`;
}

export function recipientGift(gift, theme = themeFrom()) {
  const copyField = (label, id, value) => `<div class="copy-field"><div class="copy-label">${label}</div>
    <div class="copy-box"><code id="${id}">${escapeHtml(value)}</code>
    <button type="button" class="btn-secondary btn-sm" data-copy="${id}">Copy ${id}</button></div></div>`;
  return `<div class="stack arrive">
    ${confettiHtml}
    <section class="ticket" aria-label="Gift card">
      ${theme.sprite ? `<div class="ticket-deco" aria-hidden="true">${theme.sprite.repeat(7)}</div>` : ''}
      ${gift.image ? `<img alt="Gift card artwork" src="${escapeHtml(gift.image)}">` : ''}
      <div class="ticket-body">
        <h2 class="ticket-retailer">${escapeHtml(gift.retailer)}</h2>
        <p class="ticket-value">${escapeHtml(gift.value)}</p>
      </div>
    </section>
    ${gift.message ? `<p class="note">${escapeHtml(gift.message)}</p>` : ''}
    ${copyField('Gift card number or code', 'code', gift.code)}
    ${gift.pin ? copyField('PIN', 'PIN', gift.pin) : ''}
    <p id="copy-status" class="copy-status" role="status"></p>
    <a class="btn btn-block" href="${escapeHtml(gift.url)}" rel="noreferrer noopener">Redeem gift card</a>
  </div>`;
}

const statusOf = (card, hasGift) => (card.active ? 'Active' : hasGift ? 'Inactive' : 'Empty');
const badge = status => `<span class="badge badge-${status.toLowerCase()}">${status}</span>`;
export const statusBadge = (card, hasGift) => badge(statusOf(card, hasGift));

export function adminList(cards) {
  const rows = cards.map(card => `<li><a class="row" href="/admin/${card.id}">
    <span class="row-title">${escapeHtml(card.label)}</span>${badge(statusOf(card, card.has_gift))}</a></li>`).join('');
  return `${rows ? `<ul class="rows">${rows}</ul>`
    : '<div class="empty"><p>No physical cards yet. Create your first one below.</p></div>'}
    <section class="card"><h2>New card</h2>
      <p class="muted">Give each physical card a label you will recognise. Its QR code never changes, so you can reuse the card for different gifts.</p>
      <form method="post" class="inline-form"><div class="field"><label for="label">Card label</label>
        <input id="label" name="label" required maxlength="80" placeholder="e.g. Black puzzle box"></div>
      <button>Create card</button></form></section>`;
}

export const fields = [
  ['retailer', 'Retailer', 120, true],
  ['value', 'Value including currency', 40, true],
  ['code', 'Gift card number or code', 256, true],
  ['pin', 'PIN', 80, false],
  ['url', 'HTTPS redemption URL', 2048, true],
  ['message', 'Personal message', 1200, false],
];

const placeholders = {
  retailer: 'e.g. Amazon', value: 'e.g. $50.00 USD', url: 'https://', message: 'Optional note shown above the code',
};

export function adminCard(card, gift, publicUrl, previews = {}, occasion = '') {
  const version = `<input type="hidden" name="revision" value="${card.revision}">`;
  const status = statusOf(card, Boolean(gift));
  const inputs = fields.map(([name, label, limit, required]) => {
    const value = escapeHtml(gift?.[name]);
    const hint = placeholders[name] ? ` placeholder="${placeholders[name]}"` : '';
    const control = name === 'message'
      ? `<textarea id="${name}" name="${name}" maxlength="${limit}" rows="4"${hint}>${value}</textarea>`
      : `<input id="${name}" name="${name}" type="${name === 'url' ? 'url' : 'text'}"
        value="${value}" maxlength="${limit}"${hint} ${required ? 'required' : ''}>`;
    return `<div class="field"><label for="${name}">${label}${required ? '' : ' <span class="muted">(optional)</span>'}</label>${control}</div>`;
  }).join('');
  const action = (name, title, style, confirm) => `<form method="post"${confirm ? ` data-confirm="${confirm}"` : ''}>${version}
    <button name="action" value="${name}" class="${style}">${title}</button></form>`;
  const hint = {
    Empty: 'Save a gift above before you can activate this card.',
    Inactive: 'Recipients see “no active gift” until you activate the card.',
    Active: 'Anyone who scans the QR code can reveal the gift. Once it has been used, clear the gift so the code and PIN are removed.',
  }[status];
  const qrItem = (title, note, svg, file) => (svg ? `<div class="qr-item"><div class="qr-frame">${
    svg.replace('<svg ', `<svg role="img" aria-label="${title} QR code preview" `)}</div>
      <div><strong>${title}</strong><p class="hint">${note}</p></div>
      <a class="btn btn-secondary btn-sm" href="/admin/${card.id}/${file}">Download SVG</a></div>` : '');
  return `<section class="card"><h2>QR code and link</h2>
      <p class="muted">The QR code never changes. Print it once and reuse the card. Scan a preview with your phone before you print.</p>
      <div class="qr-grid">${qrItem('Standard', 'Smallest and easiest to scan. Use this for printing.', previews.standard, 'qr.svg')}
      ${qrItem('Invader', 'An 8-bit invader in the middle. The code is denser, so print it about 25% larger.', previews.invader, 'qr-invader.svg')}</div>
      <div class="actions"><a class="btn btn-secondary btn-sm" href="${escapeHtml(publicUrl)}">Open recipient page</a></div></section>
    <section class="card"><h2>Occasion theme</h2>
      <p class="muted">Pick the look this card shows its recipient: colors, headline and pixel art. It saves on its own and does not change the gift or deactivate the card. The theme is removed if you clear the gift.</p>
      <form method="post" autocomplete="off"><input type="hidden" name="action" value="theme">
        <div class="occasions pick">
          <label class="occasion"><input type="radio" name="theme" value=""${occasion ? '' : ' checked'}>
            <span class="occasion-art oc-classic">${giftIcon}</span><strong>Classic</strong></label>
          ${occasions.map(item => `<label class="occasion"><input type="radio" name="theme" value="${item.id}"${item.id === occasion ? ' checked' : ''}>
            <span class="occasion-art oc-${item.id}">${spriteSvg(item.sprite)}</span><strong>${escapeHtml(item.name)}</strong></label>`).join('')}
        </div>
        <div class="actions reset"><button>Save theme</button>
          ${occasion ? `<a class="btn btn-secondary" href="/admin/preview/${occasion}">Preview</a>` : ''}</div>
      </form></section>
    <section class="card"><h2>Gift details</h2>
      <p class="muted">Saving always deactivates the card so you can check the details before it goes live.</p>
      <form method="post" enctype="multipart/form-data" autocomplete="off">${version}${inputs}
        <div class="field"><label for="image">Gift image <span class="muted">(optional)</span></label>
          <input id="image" type="file" name="image" accept="image/png,image/jpeg,image/webp">
          <p class="hint">PNG, JPEG or WebP, up to 256 KiB.</p></div>
        ${gift?.image ? '<div class="field"><label class="check"><input type="checkbox" name="removeImage"> Remove current image</label></div>' : ''}
        <button name="action" value="save">Save as inactive</button>
      </form></section>
    <section class="card"><h2>Card status</h2><p class="muted">${hint}</p>
      <div class="actions">
        ${gift ? (card.active ? action('deactivate', 'Deactivate', 'btn-secondary') : action('activate', 'Activate', ''))
    : ''}
        ${gift ? action('clear', 'Clear gift', 'btn-danger', 'Clear this gift? The saved details are removed and the card is deactivated.') : ''}
      </div></section>`;
}

export function settingsPage(theme, { saved = false } = {}) {
  const source = {
    saved: 'a color saved here', environment: 'the ACCENT_COLOR setting', default: 'the default',
  }[theme.accentSource];
  const swatches = presetColors.map(([name, hex], index) => `<button class="swatch sw-${index}" name="accent"
    value="${hex}" aria-pressed="${theme.accent === hex}" title="${hex}">${name}</button>`).join('');
  return `${saved ? '<div class="alert alert-ok" role="status">Saved.</div>' : ''}
    <section class="card"><h2>Accent color</h2>
      <p class="muted">Used for buttons, links and the gift card, on every page including the one recipients see.
      Currently ${source}: <code>${theme.accent}</code>. Choose a preset to apply it straight away.</p>
      <form method="post"><input type="hidden" name="action" value="save"><div class="swatches">${swatches}</div></form></section>
    <section class="card" data-accent-form><h2>Custom color</h2>
      <p class="muted">Pick any color. This page previews it as you choose, and nothing changes for visitors until you save.
      Darker colors read best as link text.</p>
      <form method="post" autocomplete="off"><input type="hidden" name="action" value="save">
        <div class="color-row"><input type="color" id="picker" value="${theme.accent}" aria-label="Color picker">
          <div class="field"><label for="accent">Hex color</label>
            <input id="accent" name="accent" value="${theme.accent}" required maxlength="7" pattern="#[0-9a-fA-F]{6}"
              placeholder="#5b5bd6" spellcheck="false"></div>
          <button>Save color</button></div></form>
      <form method="post" class="reset"><input type="hidden" name="action" value="reset">
        <button class="btn-secondary btn-sm">Reset to default</button></form></section>
    <section class="card"><h2>Occasion themes</h2>
      <p class="muted">Set an occasion on each card, from the card's own page. That card's recipient then sees the theme's colors, headline
      and pixel art, even before they press the button. Cards without one use the accent color above. These previews use sample data.</p>
      <div class="occasions">${occasions.map(item => `<div class="occasion"><div class="occasion-art oc-${item.id}">${spriteSvg(item.sprite)}</div>
        <strong>${escapeHtml(item.name)}</strong>
        <a class="btn btn-secondary btn-sm" href="/admin/preview/${item.id}">Preview</a></div>`).join('')}</div></section>`;
}

// Shown at /admin/preview/<occasion>: the recipient pages with sample data, so a theme can be judged without a real gift.
export function previewPage(theme) {
  const sample = {
    retailer: 'Example Store', value: '$25.00 USD', code: 'SAMPLE-1234-5678', pin: '0000',
    url: 'https://example.com/', message: 'This is a sample message.',
  };
  return `<p class="note-box">Preview with sample data. Nothing here is a real gift. <a href="/admin/settings">Back to Settings</a></p>
    <p class="lead">${escapeHtml(theme.prompt)}</p>
    ${giftBoxHtml(theme.sprite || giftIcon, { preview: true })}
    <div data-sample>${recipientGift(sample, theme)}</div>
    <p class="center"><a href="">Replay the reveal</a></p>`;
}

export function loginPage({ error = '' } = {}) {
  return `${error ? `<div class="alert" role="alert">${escapeHtml(error)}</div>` : ''}
    <form method="post" action="/admin/login" class="card login-card">
      <div class="field"><label for="username">Username</label>
        <input id="username" name="username" value="admin" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
      <div class="field"><label for="password">Password</label>
        <input id="password" name="password" type="password" autocomplete="current-password" required autofocus></div>
      <button class="btn-block">Sign in</button>
    </form>`;
}
