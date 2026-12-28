import {
  adminCard, adminList, alertPage, fields, loginPage, page, previewPage, recipientGift, revealPrompt, settingsPage, statusBadge,
  themeFrom, unavailablePage,
} from './pages.js';
import {
  deleteSetting, loadCardOccasion, loadSettings, saveCardOccasion, saveSetting,
} from './settings.js';
import { occasionById } from './templates.js';
import { icons } from './icons.js';
import { qrSvg } from './qr.js';
import {
  clearedSessionCookieHeader, createSession, decryptGift, encryptGift, hasSession, isAdmin, passwordMatches, randomId,
  sessionCookieHeader,
} from './security.js';
import { clearFailures, clientKey, failureState, recordFailure } from './throttle.js';

const maxImage = 256 * 1024;
const maxForm = maxImage + 16 * 1024;
const idPattern = '[A-Za-z0-9_-]{22}';
const adminPattern = new RegExp(`^/admin/(${idPattern})(/qr(?:-invader)?\\.svg)?$`);
const giftPattern = new RegExp(`^/g/(${idPattern})$`);

class InputError extends Error {}

async function readForm(request) {
  const type = request.headers.get('Content-Type') || '';
  if (!/^(multipart\/form-data|application\/x-www-form-urlencoded)(;|$)/i.test(type)) {
    throw new InputError('Expected a form submission.');
  }
  const buffer = new Uint8Array(maxForm);
  let size = 0;
  if (!request.body) throw new InputError('The form was empty.');
  for await (const chunk of request.body) {
    if (size + chunk.byteLength > maxForm) throw new InputError('The form was too large.');
    buffer.set(chunk, size);
    size += chunk.byteLength;
  }
  try {
    return await new Response(buffer.subarray(0, size), { headers: { 'Content-Type': type } }).formData();
  } catch {
    throw new InputError('Could not read the form.');
  }
}

function textField(form, name, limit, required = false) {
  const raw = form.get(name) ?? '';
  if (typeof raw !== 'string' || raw.length > limit || (required && !raw.trim())) {
    throw new InputError(`Check the ${name} field.`);
  }
  return raw.trim();
}

async function readGift(form, current) {
  const gift = Object.fromEntries(fields.map(([name, , limit, required]) =>
    [name, textField(form, name, limit, required)]));
  const url = URL.parse(gift.url);
  if (!url || url.protocol !== 'https:' || url.username || url.password) {
    throw new InputError('Enter an HTTPS redemption URL.');
  }
  gift.url = url.href;
  gift.image = form.has('removeImage') ? '' : current?.image || '';
  const file = form.get('image');
  if (file instanceof File && file.size) {
    if (file.size > maxImage) throw new InputError('The image must be 256 KiB or smaller.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const magic = bytes.subarray(0, 12).toHex();
    const mime = magic.startsWith('89504e470d0a1a0a') ? 'image/png'
      : magic.startsWith('ffd8ff') ? 'image/jpeg'
      : /^52494646.{8}57454250$/.test(magic) ? 'image/webp' : '';
    if (!mime) throw new InputError('Choose a PNG, JPEG or WebP image.');
    gift.image = `data:${mime};base64,${bytes.toBase64()}`;
  }
  return gift;
}

function createResponder(admin, env, settings) {
  let theme = themeFrom(env, settings);
  const nonce = randomId();
  const headers = {
    'Cache-Control': 'no-store, private',
    'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
    'Referrer-Policy': admin ? 'same-origin' : 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; img-src 'self' data:; manifest-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
  };
  let nav = false;
  let signOut = false;
  return {
    get theme() { return theme; },
    // Only call this for a card that is active: a themed page for an inactive card would reveal that the link is real.
    useOccasion(id) { theme = themeFrom(env, settings, id); },
    showNav(withSignOut = false) { nav = true; signOut = withSignOut; },
    html(title, body, status = 200, extraHeaders = {}, options = {}) {
      return new Response(page({ title, body, nonce, theme, admin, nav, signOut, ...options }), {
        status, headers: { ...headers, ...extraHeaders, 'Content-Type': 'text/html; charset=utf-8' },
      });
    },
    redirect(location, extraHeaders = {}) {
      return new Response(null, { status: 303, headers: { ...headers, ...extraHeaders, Location: location } });
    },
    svg(value, style = 'standard') {
      return new Response(qrSvg(value, style), {
        headers: {
          ...headers, 'Content-Type': 'image/svg+xml',
          'Content-Disposition': `attachment; filename="tapgift-qr${style === 'invader' ? '-invader' : ''}.svg"`,
        },
      });
    },
  };
}

const signInPage = (response, error, status = 200) => response.html('Sign in', loginPage({ error }), status, {}, { login: true });

async function loginRoute(request, env, url, response, { key, session }) {
  if (session) return response.redirect('/admin');
  if (request.method === 'GET') return signInPage(response);
  if (request.method !== 'POST') return response.html('Method unavailable', '', 405);
  if (request.headers.get('Origin') !== url.origin) return response.html('Request blocked', '', 403);
  const form = await readForm(request);
  const username = form.get('username');
  // Both checks always run so a wrong username takes as long as a wrong password.
  const passwordOk = await passwordMatches(form.get('password'), env.ADMIN_PASSWORD);
  if (username !== 'admin' || !passwordOk) {
    await recordFailure(env.DB, key);
    return signInPage(response, 'That username or password is not right.', 401);
  }
  await clearFailures(env.DB, key);
  return response.redirect('/admin', { 'Set-Cookie': sessionCookieHeader(await createSession(env.ADMIN_PASSWORD)) });
}

function logoutRoute(request, url, response) {
  if (request.method !== 'POST') return response.redirect('/admin/login');
  if (request.headers.get('Origin') !== url.origin) return response.html('Request blocked', '', 403);
  return response.redirect('/admin/login', { 'Set-Cookie': clearedSessionCookieHeader });
}

async function adminRoute(request, env, url, response) {
  const passwordMode = Boolean(env.ADMIN_PASSWORD);
  // A valid session cookie is a signed token that cannot be guessed, so it is never throttled; only sign-in attempts are.
  const session = passwordMode && await hasSession(request, env.ADMIN_PASSWORD);
  const key = passwordMode ? await clientKey(request, env.ADMIN_PASSWORD) : '';
  const state = passwordMode && !session ? await failureState(env.DB, key) : { wait: 0, failures: 0 };
  if (state.wait) {
    const minutes = Math.ceil(state.wait / 60);
    return response.html('Too many attempts', alertPage(
      `Too many failed sign-in attempts. Try again in about ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    ), 429, { 'Retry-After': String(state.wait) });
  }
  if (passwordMode && url.pathname === '/admin/login') return loginRoute(request, env, url, response, { key, session });
  if (passwordMode && url.pathname === '/admin/logout') return logoutRoute(request, url, response);
  if (!session && !await isAdmin(request, env)) {
    if (passwordMode) {
      // Scripts can still send HTTP Basic credentials; a wrong password counts as a failure. People get the sign-in page.
      if (request.headers.has('Authorization')) {
        await recordFailure(env.DB, key);
        return response.html('Sign-in required', '', 401, {
          'WWW-Authenticate': 'Basic realm="Tapgift admin", charset="UTF-8"',
        });
      }
      if (request.method === 'GET') return response.redirect('/admin/login');
      return response.html('Session expired', alertPage('Your session has expired. <a href="/admin/login">Sign in again</a>.'), 401);
    }
    return response.html('Sign-in required', '', 403);
  }
  if (state.failures) await clearFailures(env.DB, key);
  response.showNav(session);
  // A trailing slash (a bookmark, autocomplete or a typo) should land on the page, not on an error.
  if (request.method === 'GET' && url.pathname.length > 1 && url.pathname.endsWith('/')) {
    return response.redirect(url.pathname.replace(/\/+$/, '') + url.search);
  }
  if (url.pathname === '/admin/settings') return settingsRoute(request, env, url, response);
  const preview = /^\/admin\/preview\/([a-z0-9]+)$/.exec(url.pathname);
  if (preview) {
    if (request.method !== 'GET') return response.html('Method unavailable', '', 405);
    const occasion = occasionById(preview[1]);
    if (!occasion) return response.html('Page unavailable', '', 404);
    response.useOccasion(occasion.id);
    return response.html(response.theme.recipientTitle, previewPage(response.theme), 200, {}, { admin: false });
  }
  const creating = url.pathname === '/admin';
  const match = adminPattern.exec(url.pathname);
  if (!creating && !match) return response.html('Page unavailable', '', 404);
  const [, id, svg] = match || [];
  const db = env.DB;
  if (request.method === 'GET') {
    if (creating) {
      const { results } = await db.prepare(
        'SELECT id, label, active, gift IS NOT NULL AS has_gift FROM cards ORDER BY label, id',
      ).all();
      return response.html('Physical cards', adminList(results));
    }
    const card = await db.prepare('SELECT * FROM cards WHERE id = ?').bind(id).first();
    if (!card) return response.html('Card unavailable', '', 404);
    const publicUrl = new URL('/g/' + id, env.PUBLIC_ORIGIN).href;
    if (svg) return response.svg(publicUrl, svg.includes('invader') ? 'invader' : 'standard');
    const gift = card.gift && await decryptGift(card.gift, id, env.GIFT_KEY);
    const previews = { standard: qrSvg(publicUrl), invader: qrSvg(publicUrl, 'invader') };
    const occasion = await loadCardOccasion(db, id);
    return response.html(card.label, adminCard(card, gift, publicUrl, previews, occasion), 200, {}, {
      back: { href: '/admin', label: 'All cards' }, badge: statusBadge(card, Boolean(gift)),
    });
  }

  if (request.method !== 'POST' || svg) return response.html('Method unavailable', '', 405);
  if (request.headers.get('Origin') !== url.origin) return response.html('Request blocked', '', 403);
  const form = await readForm(request);
  if (creating) {
    const label = textField(form, 'label', 80, true);
    const newId = randomId();
    await db.prepare('INSERT INTO cards (id, label) VALUES (?, ?)').bind(newId, label).run();
    return response.redirect('/admin/' + newId);
  }

  const card = await db.prepare('SELECT * FROM cards WHERE id = ?').bind(id).first();
  if (!card) return response.html('Card unavailable', '', 404);
  const action = form.get('action');
  // The occasion theme is the card's look, not part of the gift: it saves on its own and never deactivates the card.
  if (action === 'theme') {
    const occasion = textField(form, 'theme', 40);
    if (occasion && !occasionById(occasion)) throw new InputError('Choose an occasion from the list.');
    await saveCardOccasion(db, id, occasion);
    return response.redirect('/admin/' + id);
  }
  if (String(card.revision) !== form.get('revision')) return outdated(response, id);
  let payload = card.gift;
  let active = 0;
  switch (action) {
    case 'save': {
      const current = card.gift && await decryptGift(card.gift, id, env.GIFT_KEY);
      payload = await encryptGift(await readGift(form, current), id, env.GIFT_KEY);
      break;
    }
    case 'activate':
      if (!payload) throw new InputError('Save a gift before activating the card.');
      await decryptGift(payload, id, env.GIFT_KEY);
      active = 1;
      break;
    case 'deactivate':
      break;
    case 'clear':
      payload = null;
      break;
    default:
      throw new InputError('Choose a card action.');
  }
  const result = await db.prepare(
    'UPDATE cards SET gift = ?, active = ?, revision = revision + 1 WHERE id = ? AND revision = ?',
  ).bind(payload, active, id, card.revision).run();
  if (!result.meta.changes) return outdated(response, id);
  if (action === 'clear') await saveCardOccasion(db, id, '');
  return response.redirect('/admin/' + id);
}

async function settingsRoute(request, env, url, response) {
  if (request.method === 'GET') {
    return response.html('Settings', settingsPage(response.theme, { saved: url.searchParams.has('saved') }),
      200, {}, { current: 'settings' });
  }
  if (request.method !== 'POST') return response.html('Method unavailable', '', 405);
  if (request.headers.get('Origin') !== url.origin) return response.html('Request blocked', '', 403);
  const form = await readForm(request);
  const action = form.get('action');
  if (action === 'reset') {
    await deleteSetting(env.DB, 'accent');
  } else if (action === 'save') {
    const accent = textField(form, 'accent', 7, true).toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(accent)) {
      throw new InputError('Enter a color as # followed by six letters or digits, like #5b5bd6.');
    }
    await saveSetting(env.DB, 'accent', accent);
  } else {
    throw new InputError('Choose a settings action.');
  }
  return response.redirect('/admin/settings?saved=1');
}

function outdated(response, id) {
  return response.html('Card changed', alertPage(`This card was changed somewhere else. <a href="/admin/${id}">Reload the card</a> to see the current details.`), 409);
}

async function recipientRoute(request, env, id, response) {
  if (request.method === 'GET') {
    const card = await env.DB.prepare('SELECT 1 FROM cards WHERE id = ? AND active = 1').bind(id).first();
    if (!card) return unavailable(response);
    response.useOccasion(await loadCardOccasion(env.DB, id));
    return response.html(response.theme.recipientTitle, revealPrompt(response.theme));
  }
  if (request.method !== 'POST') return response.html('Method unavailable', '', 405);
  const card = await env.DB.prepare('SELECT gift FROM cards WHERE id = ? AND active = 1').bind(id).first();
  if (!card) return unavailable(response);
  const gift = await decryptGift(card.gift, id, env.GIFT_KEY);
  response.useOccasion(await loadCardOccasion(env.DB, id));
  return response.html(response.theme.recipientTitle, recipientGift(gift, response.theme));
}

// Public files that make the admin installable as a web app. They contain nothing private: the app name and icons.
const iconFiles = { '/icon-192.png': 192, '/icon-512.png': 512, '/apple-touch-icon.png': 180 };

function appFile(pathname, response) {
  const common = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=86400' };
  if (pathname === '/manifest.webmanifest') {
    const { siteName } = response.theme;
    return new Response(JSON.stringify({
      name: siteName, short_name: siteName.slice(0, 12), description: 'Manage reusable QR gift cards.',
      start_url: '/admin', scope: '/admin', display: 'standalone', orientation: 'any',
      background_color: '#f6f5f2', theme_color: '#f6f5f2',
      icons: [192, 512].flatMap(size => ['any', 'maskable'].map(purpose => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose }))),
    }), { headers: { ...common, 'Content-Type': 'application/manifest+json' } });
  }
  const size = iconFiles[pathname];
  return size ? new Response(Uint8Array.fromBase64(icons[size]), { headers: { ...common, 'Content-Type': 'image/png' } }) : null;
}

function unavailable(response) {
  return response.html('Gift unavailable', unavailablePage(), 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const admin = url.pathname === '/admin' || url.pathname.startsWith('/admin/');
    const response = createResponder(admin, env, await loadSettings(env.DB));
    if (url.origin !== env.PUBLIC_ORIGIN || url.protocol !== 'https:') return unavailable(response);
    try {
      if (request.method === 'GET') {
        const file = appFile(url.pathname, response);
        if (file) return file;
      }
      if (admin) return await adminRoute(request, env, url, response);
      const gift = giftPattern.exec(url.pathname);
      return gift ? await recipientRoute(request, env, gift[1], response) : unavailable(response);
    } catch (error) {
      if (error instanceof InputError) {
        const onSettings = url.pathname === '/admin/settings';
        return response.html('Check your entry', alertPage(error.message), 400, {}, admin ? {
          back: onSettings ? { href: '/admin/settings', label: 'Settings' } : { href: '/admin', label: 'All cards' },
          current: onSettings ? 'settings' : 'cards',
        } : {});
      }
      return response.html('Temporarily unavailable', alertPage('Please try again shortly.'), 503);
    }
  },
};
