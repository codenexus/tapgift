import { styles } from './styles.js';

export function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

const defaultAccent = '#5b5bd6';

function cleanText(value, max) {
  return typeof value === 'string' ? value.replace(/\p{Cc}/gu, '').trim().slice(0, max) : '';
}

// White or near-black text, whichever reads better on the accent color.
function inkFor(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#14130f' : '#ffffff';
}

// Optional settings, all plain Worker variables: SITE_NAME, ACCENT_COLOR (#rrggbb), RECIPIENT_TITLE.
export function themeFrom(env = {}) {
  const accent = /^#[0-9a-f]{6}$/i.test(env.ACCENT_COLOR ?? '') ? env.ACCENT_COLOR.toLowerCase() : defaultAccent;
  return {
    accent,
    ink: inkFor(accent),
    siteName: cleanText(env.SITE_NAME, 40) || 'Tapgift',
    recipientTitle: cleanText(env.RECIPIENT_TITLE, 80) || 'You have a gift',
  };
}

const giftIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>`;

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

const confirmScript = `
  for (const form of document.querySelectorAll('form[data-confirm]')) {
    form.addEventListener('submit', event => {
      if (!confirm(form.dataset.confirm)) event.preventDefault();
    });
  }
`;

// Wraps every response. `admin` pages get the top bar; recipient and error pages are a centered card.
export function page({ title, body, nonce, theme = themeFrom(), admin = false, back, badge: titleBadge = '' }) {
  const t = escapeHtml(title);
  const scripts = [body.includes('data-copy') && copyScript, body.includes('data-confirm') && confirmScript]
    .filter(Boolean).join('\n');
  const shell = admin
    ? `<header class="topbar"><a class="brand" href="/admin">${giftIcon}<span>${escapeHtml(theme.siteName)}</span></a>
<span class="pill">Admin</span></header>
<main class="wrap stack">${back ? `<p class="crumb"><a href="${escapeHtml(back.href)}">← ${escapeHtml(back.label)}</a></p>` : ''}
<div class="page-head"><h1>${t}</h1>${titleBadge}</div>${body}</main>`
    : `<main class="wrap narrow public"><div class="mark">${giftIcon}</div><h1>${t}</h1>${body}</main>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${t}</title><style nonce="${nonce}">${styles}:root{--accent:${theme.accent};--accent-ink:${theme.ink}}</style>
</head><body>${shell}
${scripts ? `<script nonce="${nonce}">${scripts}</script>` : ''}</body></html>`;
}

export function revealPrompt() {
  return `<p class="lead">Tap the button when you’re ready to see it.</p>
    <form method="post"><button class="btn-block">Reveal gift</button></form>`;
}

export function unavailablePage() {
  return `<p class="lead">There’s no active gift at this link right now. If you were expecting one, check with whoever gave you this card.</p>`;
}

export function alertPage(message) {
  return `<div class="alert" role="alert">${message}</div>`;
}

export function recipientGift(gift) {
  const copyField = (label, id, value) => `<div class="copy-field"><div class="copy-label">${label}</div>
    <div class="copy-box"><code id="${id}">${escapeHtml(value)}</code>
    <button type="button" class="btn-secondary btn-sm" data-copy="${id}">Copy ${id}</button></div></div>`;
  return `<div class="stack">
    <section class="ticket" aria-label="Gift card">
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

export function adminCard(card, gift, publicUrl, previews = {}) {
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
