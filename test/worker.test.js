import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import worker from '../src/worker.js';
import { base64url } from '../src/security.js';
import { maxFailures } from '../src/throttle.js';

// Minimal D1 stand-in over node:sqlite.
function d1(database) {
  return {
    prepare(sql) {
      const statement = database.prepare(sql);
      function withParams(params) {
        return {
          first: async () => statement.get(...params) ?? null,
          all: async () => ({ results: statement.all(...params) }),
          run: async () => ({ meta: statement.run(...params) }),
          bind: (...values) => withParams(values),
        };
      }
      return withParams([]);
    },
  };
}

test('an authorized admin can reuse a card without changing its QR', async t => {
  const origin = 'https://gift.example.test';
  const issuer = 'https://tapgift-test.cloudflareaccess.com';
  const audience = 'tapgift-test-application';
  const encoder = new TextEncoder();
  const { privateKey, publicKey } = await crypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256',
  }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', publicKey);
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, issuer + '/cdn-cgi/access/certs');
    return Response.json({ keys: [{ ...jwk, kid: 'test-key' }] });
  });
  const encode = object => base64url(encoder.encode(JSON.stringify(object)));
  async function jwt(aud) {
    const body = encode({ alg: 'RS256', kid: 'test-key' }) + '.' + encode({
      iss: issuer, aud: [aud], exp: Math.floor(Date.now() / 1000) + 600,
      type: 'app', email: 'test@example.test',
    });
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, encoder.encode(body));
    return body + '.' + base64url(new Uint8Array(signature));
  }

  const database = new DatabaseSync(':memory:');
  t.after(() => database.close());
  database.exec(readFileSync(new URL('../migrations/0001_cards.sql', import.meta.url), 'utf8'));
  const env = {
    PUBLIC_ORIGIN: origin, ACCESS_ISSUER: issuer, ACCESS_AUD: audience,
    GIFT_KEY: crypto.getRandomValues(new Uint8Array(32)).toBase64(),
    DB: d1(database),
  };

  const signed = await jwt(audience);
  function request(path, { token, form, hostname = origin, source = origin, method } = {}) {
    const headers = { Origin: source };
    if (token) headers['Cf-Access-Jwt-Assertion'] = token;
    const body = form instanceof FormData ? form : form && new URLSearchParams(form);
    return worker.fetch(new Request(hostname + path, {
      method: method || (body ? 'POST' : 'GET'), headers, body,
    }), env);
  }

  const admin = (path, form) => request(path, { token: signed, form });
  assert.equal((await request('/admin')).status, 403);
  assert.equal((await request('/admin', { token: await jwt('wrong-audience') })).status, 403);
  assert.equal((await request('/admin', { token: signed, hostname: 'https://alternate.example.test' })).status, 404);
  assert.equal((await request('/admin', {
    token: signed, form: { label: 'Cross-origin' }, source: 'https://another.example.test',
  })).status, 403);

  const created = await admin('/admin', { label: 'Puzzle box' });
  assert.equal(created.status, 303);
  const path = created.headers.get('Location');
  const recipient = path.replace('/admin/', '/g/');
  const originalQr = await admin(path + '/qr.svg');
  const svg = await originalQr.text();
  assert.match(originalQr.headers.get('Content-Disposition'), /^attachment/);
  assert.match(svg, /viewBox="0 0 \d+ \d+"/);
  assert.equal((await request(recipient)).status, 404);
  const otherCard = (await admin('/admin', { label: 'Other card' })).headers.get('Location');
  assert.notEqual(path, otherCard);
  assert.equal((await request(path + '/qr.svg')).status, 403);

  const form = new FormData();
  for (const [key, value] of Object.entries({
    action: 'save', revision: '0', retailer: 'Test & Shop', value: '$25', code: 'SPEND-123',
    pin: '0000', url: 'https://retailer.example.test/redeem', message: '<script>dummy</script>',
  })) form.set(key, value);
  form.set('image', new File([
    Uint8Array.fromBase64('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP6sAAAAASUVORK5CYII='),
  ], 'pixel.png'));
  assert.equal((await admin(path, form)).status, 303);
  assert.equal((await request(recipient)).status, 404);
  assert.equal((await admin(path, { action: 'activate', revision: '0' })).status, 409);
  assert.equal((await admin(path, { action: 'activate', revision: '1' })).status, 303);
  const landing = await request(recipient);
  assert.match(await landing.text(), /Reveal gift/);
  assert.match(landing.headers.get('Cache-Control'), /no-store/);
  assert.match(landing.headers.get('X-Robots-Tag'), /noindex/);
  const revealed = await (await request(recipient, { method: 'POST' })).text();
  assert.match(revealed, /SPEND-123/);
  assert.match(revealed, /Copy PIN/);
  assert.match(revealed, /data:image\/png;base64,/);
  assert.match(revealed, /&lt;script&gt;dummy/);
  assert.doesNotMatch(database.prepare('SELECT gift FROM cards WHERE active = 1').get().gift, /SPEND-123/);
  assert.equal((await request(otherCard.replace('/admin/', '/g/'), { method: 'POST' })).status, 404);

  assert.equal((await admin(path, { action: 'deactivate', revision: '2' })).status, 303);
  assert.equal((await request(recipient, { method: 'POST' })).status, 404);
  assert.equal((await admin(path, { action: 'clear', revision: '3' })).status, 303);
  assert.equal((await admin(path, { action: 'activate', revision: '4' })).status, 400);
  assert.equal((await admin(path, {
    action: 'save', revision: '4', code: 'NEW-456', retailer: 'Second shop', value: '$10',
    url: 'https://retailer.example.test/redeem',
  })).status, 303);
  assert.equal((await admin(path, { action: 'activate', revision: '5' })).status, 303);
  const reused = await (await request(recipient, { method: 'POST' })).text();
  assert.match(reused, /NEW-456/);
  assert.doesNotMatch(reused, /SPEND-123|data:image\/png/);
  assert.equal(await (await admin(path + '/qr.svg')).text(), svg);
});

test('password mode sends people to the sign-in page, challenges bad Basic credentials and requires the full credential', async () => {
  const origin = 'https://gift.example.test';
  const password = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const env = {
    PUBLIC_ORIGIN: origin,
    ADMIN_PASSWORD: password,
    DB: { prepare: () => ({ all: async () => ({ results: [] }) }) },
  };
  const admin = authorization => worker.fetch(new Request(origin + '/admin', {
    headers: authorization ? { Authorization: authorization } : {},
  }), env);
  // People without credentials are sent to the sign-in page (no browser password prompt).
  const visit = await admin();
  assert.equal(visit.status, 303);
  assert.equal(visit.headers.get('Location'), '/admin/login');
  assert.equal(visit.headers.get('WWW-Authenticate'), null);
  assert.match(visit.headers.get('Cache-Control'), /no-store/);
  // Scripts that send wrong HTTP Basic credentials still get a challenge.
  const challenge = await admin('Basic ' + btoa('admin:' + password + 'x'));
  assert.equal(challenge.status, 401);
  assert.match(challenge.headers.get('WWW-Authenticate'), /^Basic /);
  assert.equal((await admin('Basic ' + btoa('visitor:' + password))).status, 401);
  assert.equal((await admin('Basic ' + btoa('admin:' + password))).status, 200);
});

test('theme settings are validated and escaped', async () => {
  const { page, themeFrom } = await import('../src/pages.js');
  assert.equal(themeFrom({}).accent, '#5b5bd6');
  assert.equal(themeFrom({ ACCENT_COLOR: 'red;}</style><script>' }).accent, '#5b5bd6');
  const dark = themeFrom({ ACCENT_COLOR: '#112233' });
  assert.equal(dark.accent, '#112233');
  assert.equal(dark.ink, '#ffffff');
  assert.equal(themeFrom({ ACCENT_COLOR: '#ffee00' }).ink, '#14130f');
  const theme = themeFrom({ SITE_NAME: '<b>Home</b>\u0007', RECIPIENT_TITLE: 'x'.repeat(200) });
  assert.equal(theme.recipientTitle.length, 80);
  const html = page({ title: 'T', body: '', nonce: 'n', theme, admin: true });
  assert.match(html, /&lt;b&gt;Home&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>Home|\u0007/);
});

test('password mode throttles repeated wrong passwords per client and resets on success', async t => {
  const origin = 'https://gift.example.test';
  const password = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const database = new DatabaseSync(':memory:');
  t.after(() => database.close());
  database.exec(readFileSync(new URL('../migrations/0001_cards.sql', import.meta.url), 'utf8'));
  const env = { PUBLIC_ORIGIN: origin, ADMIN_PASSWORD: password, DB: d1(database) };
  const attempt = (secret, ip = '203.0.113.9') => worker.fetch(new Request(origin + '/admin', {
    headers: { 'CF-Connecting-IP': ip, ...(secret === undefined ? {} : { Authorization: 'Basic ' + btoa('admin:' + secret) }) },
  }), env);

  // Requests without credentials are just a visit to the sign-in page and never count.
  for (let index = 0; index < maxFailures + 3; index++) assert.equal((await attempt(undefined, '198.51.100.1')).status, 303);
  assert.equal((await attempt(password, '198.51.100.1')).status, 200);

  // A success clears earlier failures, so the counter starts over.
  for (let index = 0; index < maxFailures - 1; index++) assert.equal((await attempt('wrong')).status, 401);
  assert.equal((await attempt(password)).status, 200);
  for (let index = 0; index < maxFailures; index++) assert.equal((await attempt('wrong')).status, 401);

  // Now locked: even the right password is refused, with a wait time. Other clients are unaffected.
  const locked = await attempt(password);
  assert.equal(locked.status, 429);
  assert.ok(Number(locked.headers.get('Retry-After')) > 0);
  assert.match(locked.headers.get('Cache-Control'), /no-store/);
  assert.match(await locked.text(), /Too many failed sign-in attempts/);
  assert.equal((await attempt(password, '198.51.100.2')).status, 200);

  // Raw addresses are never stored.
  const keys = database.prepare('SELECT key FROM auth_failures').all().map(row => row.key);
  assert.ok(keys.length > 0 && keys.every(key => /^[0-9a-f]{64}$/.test(key)));

  // The lock ends when the window passes.
  database.exec('UPDATE auth_failures SET window_start = window_start - 901');
  assert.equal((await attempt(password)).status, 200);
});

test('a database error never locks the owner out of the admin', async () => {
  const origin = 'https://gift.example.test';
  const password = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const broken = { prepare: () => { throw new Error('D1 unavailable'); } };
  const response = await worker.fetch(new Request(origin + '/admin', {
    headers: { Authorization: 'Basic ' + btoa('admin:' + password) },
  }), { PUBLIC_ORIGIN: origin, ADMIN_PASSWORD: password, DB: { ...broken, prepare: sql => (/auth_failures/.test(sql)
    ? broken.prepare() : { all: async () => ({ results: [] }) }) } });
  assert.equal(response.status, 200);
});

test('admin paths with a trailing slash redirect to the canonical page', async t => {
  const origin = 'https://gift.example.test';
  const password = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const database = new DatabaseSync(':memory:');
  t.after(() => database.close());
  database.exec(readFileSync(new URL('../migrations/0001_cards.sql', import.meta.url), 'utf8'));
  const env = { PUBLIC_ORIGIN: origin, ADMIN_PASSWORD: password, DB: d1(database) };
  const get = (path, secret = password) => worker.fetch(new Request(origin + path, {
    redirect: 'manual', headers: secret ? { Authorization: 'Basic ' + btoa('admin:' + secret) } : {},
  }), env);
  const id = 'A'.repeat(22);

  for (const [from, to] of [['/admin/', '/admin'], ['/admin//', '/admin'], [`/admin/${id}/`, `/admin/${id}`]]) {
    const response = await get(from);
    assert.equal(response.status, 303, from);
    assert.equal(response.headers.get('Location'), to);
  }
  assert.equal((await get('/admin')).status, 200);
  // Redirects are only for signed-in admins; everyone else goes to sign in (or gets the challenge for wrong Basic credentials).
  const anonymous = await get('/admin/', null);
  assert.equal(anonymous.status, 303);
  assert.equal(anonymous.headers.get('Location'), '/admin/login');
  assert.equal((await get('/admin/', 'wrong')).status, 401);
});

test('the standard QR code never changes, and the invader style is a denser variant of the same link', async () => {
  const { createHash } = await import('node:crypto');
  const { qrSvg } = await import('../src/qr.js');
  const link = 'https://gift.example.test/g/AAAAAAAAAAAAAAAAAAAAAA';
  // Printed cards depend on this exact output: if this hash changes, existing physical QR codes stop matching.
  assert.equal(createHash('sha256').update(qrSvg(link)).digest('hex'),
    'bbb878d0930d119aa8ea477f4d1d9390f497178998a513dcb3f1edd4726ac12e');
  assert.equal(qrSvg(link, 'standard'), qrSvg(link));
  assert.equal(qrSvg(link, 'unknown'), qrSvg(link));
  const size = svg => Number(/viewBox="0 0 (\d+)/.exec(svg)[1]);
  const invader = qrSvg(link, 'invader');
  assert.ok(size(invader) > size(qrSvg(link)), 'invader uses higher error correction, so more modules');
  assert.notEqual(invader, qrSvg(link));
  assert.equal(invader, qrSvg(link, 'invader'));
  assert.match(invader, /^<svg [^>]*viewBox="0 0 \d+ \d+"/);
});

test('the admin card page previews both QR styles inline and offers both downloads', async t => {
  const origin = 'https://gift.example.test';
  const password = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const database = new DatabaseSync(':memory:');
  t.after(() => database.close());
  database.exec(readFileSync(new URL('../migrations/0001_cards.sql', import.meta.url), 'utf8'));
  const env = {
    PUBLIC_ORIGIN: origin, ADMIN_PASSWORD: password, GIFT_KEY: crypto.getRandomValues(new Uint8Array(32)).toBase64(),
    DB: d1(database),
  };
  const auth = { Authorization: 'Basic ' + btoa('admin:' + password) };
  const call = (path, init = {}, signedIn = true) => worker.fetch(new Request(origin + path, {
    redirect: 'manual', ...init, headers: { ...(signedIn ? auth : {}), ...init.headers },
  }), env);

  const created = await call('/admin', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'label=Preview',
  });
  const path = created.headers.get('Location');
  const card = await (await call(path)).text();
  assert.equal(card.match(/<svg /g).length - (card.match(/aria-hidden="true"/g) || []).length, 2, 'two QR previews');
  assert.match(card, /aria-label="Standard QR code preview"/);
  assert.match(card, /aria-label="Invader QR code preview"/);
  assert.match(card, new RegExp(`href="${path}/qr\\.svg"`));
  assert.match(card, new RegExp(`href="${path}/qr-invader\\.svg"`));
  assert.doesNotMatch(card, /<img[^>]+qr/, 'previews are inline, because the policy only allows data: images');
  assert.match((await call(path)).headers.get('Content-Security-Policy'), /img-src 'self' data:; manifest-src 'self';/);

  const plain = await call(path + '/qr.svg');
  const invader = await call(path + '/qr-invader.svg');
  assert.equal(plain.headers.get('Content-Type'), 'image/svg+xml');
  assert.equal(invader.headers.get('Content-Type'), 'image/svg+xml');
  assert.match(plain.headers.get('Content-Disposition'), /filename="tapgift-qr\.svg"/);
  assert.match(invader.headers.get('Content-Disposition'), /filename="tapgift-qr-invader\.svg"/);
  assert.notEqual(await plain.text(), await invader.text());
  assert.equal((await call(path + '/qr-invader.svg', {}, false)).status, 303, 'downloads need sign-in');
});

test('the admin can change the accent color, and it applies to every page', async t => {
  const origin = 'https://gift.example.test';
  const password = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const database = new DatabaseSync(':memory:');
  t.after(() => database.close());
  database.exec(readFileSync(new URL('../migrations/0001_cards.sql', import.meta.url), 'utf8'));
  const env = { PUBLIC_ORIGIN: origin, ADMIN_PASSWORD: password, DB: d1(database) };
  const auth = { Authorization: 'Basic ' + btoa('admin:' + password) };
  const call = (path, { signedIn = true, form, source = origin } = {}) => worker.fetch(new Request(origin + path, {
    redirect: 'manual',
    method: form ? 'POST' : 'GET',
    headers: { ...(signedIn ? auth : {}), ...(form ? { Origin: source, 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    body: form ? new URLSearchParams(form) : undefined,
  }), env);
  const publicPage = async () => (await call('/g/AAAAAAAAAAAAAAAAAAAAAA', { signedIn: false })).text();

  // Signed-out visitors cannot see or change settings.
  assert.equal((await call('/admin/settings', { signedIn: false })).status, 303);
  assert.equal((await call('/admin/settings', { signedIn: false, form: { action: 'save', accent: '#0a7d5a' } })).status, 401);

  const first = await (await call('/admin/settings')).text();
  assert.match(first, /Accent color/);
  assert.match(first, /the default: <code>#5b5bd6<\/code>/);
  assert.match(first, /<a class="icon-link" href="\/admin\/settings" aria-label="Settings" title="Settings" aria-current="page">/);
  assert.equal(first.match(/class="swatch sw-/g).length, 8);
  assert.match(await publicPage(), /--accent:#5b5bd6;/);

  // Saving (any letter case) applies everywhere, including pages a recipient sees.
  const saved = await call('/admin/settings', { form: { action: 'save', accent: '#0A7D5A' } });
  assert.equal(saved.status, 303);
  assert.equal(saved.headers.get('Location'), '/admin/settings?saved=1');
  const after = await (await call('/admin/settings?saved=1')).text();
  assert.match(after, /a color saved here: <code>#0a7d5a<\/code>/);
  assert.match(after, /Saved\./);
  assert.match(await publicPage(), /--accent:#0a7d5a;/);

  // Anything that is not #rrggbb is refused and nothing changes.
  for (const bad of ['#fff;}</style><script>alert(1)</script>', 'red', '#12345', '#12345g', 'javascript:1', '#0a7d5a ', '']) {
    const response = await call('/admin/settings', { form: { action: 'save', accent: bad } });
    assert.ok([303, 400].includes(response.status), bad);
    if (response.status === 303) assert.equal(bad, '#0a7d5a ', 'only surrounding whitespace is tolerated');
  }
  assert.equal((await call('/admin/settings', { form: { action: 'save', accent: '#12345g' } })).status, 400);
  assert.equal((await call('/admin/settings', { form: { action: 'nope' } })).status, 400);
  assert.match(await publicPage(), /--accent:#0a7d5a;/);
  assert.doesNotMatch(await publicPage(), /<script>alert/);

  // Cross-site posts are blocked.
  assert.equal((await call('/admin/settings', { form: { action: 'save', accent: '#ff0000' }, source: 'https://evil.example' })).status, 403);
  assert.match(await publicPage(), /--accent:#0a7d5a;/);

  // A saved color beats the ACCENT_COLOR variable; resetting falls back to it, then to the default.
  env.ACCENT_COLOR = '#112233';
  assert.match(await publicPage(), /--accent:#0a7d5a;/);
  assert.equal((await call('/admin/settings', { form: { action: 'reset' } })).status, 303);
  assert.match(await publicPage(), /--accent:#112233;/);
  assert.match(await (await call('/admin/settings')).text(), /the ACCENT_COLOR setting: <code>#112233<\/code>/);
  delete env.ACCENT_COLOR;
  assert.match(await publicPage(), /--accent:#5b5bd6;/);
});

test('light accent colors get a lighter gradient end, and settings storage failures keep the default look', async () => {
  const { themeFrom } = await import('../src/pages.js');
  assert.equal(themeFrom({}).accentEnd, '#323276');
  const yellow = themeFrom({ ACCENT_COLOR: '#ffee00' });
  assert.equal(yellow.ink, '#14130f');
  assert.ok(parseInt(yellow.accentEnd.slice(3, 5), 16) >= parseInt('ee', 16), 'light accents fade lighter, not darker');
  assert.equal(themeFrom({ ACCENT_COLOR: '#112233' }, { accent: '#0a7d5a' }).accent, '#0a7d5a');
  assert.equal(themeFrom({ ACCENT_COLOR: '#112233' }, { accent: 'not-a-color' }).accent, '#112233');

  const broken = { prepare() { throw new Error('D1 unavailable'); } };
  const response = await worker.fetch(new Request('https://gift.example.test/g/AAAAAAAAAAAAAAAAAAAAAA'), {
    PUBLIC_ORIGIN: 'https://gift.example.test', DB: broken,
  });
  assert.equal(response.status, 503);
  assert.match(await response.text(), /--accent:#5b5bd6;/);
});

test('occasion theme data is valid, readable and drawable', async () => {
  const { occasions, spriteSvg } = await import('../src/templates.js');
  const { contrast, inkFor, isColor } = await import('../src/color.js');
  assert.ok(occasions.length >= 8);
  assert.equal(new Set(occasions.map(item => item.id)).size, occasions.length, 'ids are unique');
  for (const item of occasions) {
    assert.match(item.id, /^[a-z0-9]+$/);
    assert.ok(item.name && item.headline && item.prompt, item.id);
    assert.ok(isColor(item.accent) && isColor(item.end), item.id);
    assert.ok(contrast(item.accent, inkFor(item.accent)) >= 4.5, `${item.id}: button text on the accent`);
    assert.ok(contrast(item.end, inkFor(item.accent)) >= 3, `${item.id}: large gift card text at the end of the gradient`);
    const width = item.sprite[0].length;
    assert.ok(item.sprite.every(row => row.length === width && /^[#.]+$/.test(row)), `${item.id}: sprite rows match`);
    assert.ok(item.sprite.some(row => row.includes('#')) && width <= 17 && item.sprite.length <= 17, item.id);
    const svg = spriteSvg(item.sprite);
    assert.match(svg, new RegExp(`viewBox="0 0 ${width} ${item.sprite.length}"`));
    assert.doesNotMatch(svg, /\sstyle=|<script|href=/, 'inline SVG that the CSP allows');
  }
});

test('a card’s occasion theme saves on its own, shows only while the card is active, and clearing removes it', async t => {
  const origin = 'https://gift.example.test';
  const password = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const database = new DatabaseSync(':memory:');
  t.after(() => database.close());
  database.exec(readFileSync(new URL('../migrations/0001_cards.sql', import.meta.url), 'utf8'));
  const env = { PUBLIC_ORIGIN: origin, ADMIN_PASSWORD: password, GIFT_KEY: crypto.getRandomValues(new Uint8Array(32)).toBase64(), DB: d1(database) };
  const auth = { Authorization: 'Basic ' + btoa('admin:' + password) };
  const call = (path, { form, signedIn = true, method } = {}) => worker.fetch(new Request(origin + path, {
    redirect: 'manual', method: method || (form ? 'POST' : 'GET'),
    headers: { ...(signedIn ? auth : {}), ...(form ? { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    body: form ? new URLSearchParams(form) : undefined,
  }), env);
  const newCard = async label => (await call('/admin', { form: { label } })).headers.get('Location');
  const gift = code => ({ retailer: 'Example', value: '$10 USD', code, pin: '', url: 'https://example.com/', message: '' });
  const themeRows = () => database.prepare("SELECT key, value FROM settings WHERE key LIKE 'theme:%'").all();
  const setTheme = (path, theme) => call(path, { form: { action: 'theme', theme } });
  const card = id => database.prepare('SELECT active, revision FROM cards WHERE id = ?').get(id);

  const a = await newCard('A');
  const b = await newCard('B');
  const idA = a.split('/').pop();
  const idB = b.split('/').pop();

  // The picker lives on the card page: Classic plus every occasion, with the current choice checked.
  const form = await (await call(a)).text();
  assert.equal(form.match(/type="radio" name="theme"/g).length, 9);
  assert.match(form, /name="theme" value="" checked/);
  assert.doesNotMatch(form.split('Gift details')[1], /name="theme"/, 'not part of the gift form');

  // Unknown occasions are refused; a known one saves without touching the gift or the revision.
  assert.equal((await setTheme(a, 'nope')).status, 400);
  assert.equal((await call(a, { form: { ...gift('CODE-A'), action: 'save', revision: '0' } })).status, 303);
  assert.equal((await call(a, { form: { action: 'activate', revision: '1' } })).status, 303);
  assert.deepEqual({ ...card(idA) }, { active: 1, revision: 2 });
  assert.equal((await setTheme(a, 'christmas')).status, 303);
  assert.deepEqual({ ...card(idA) }, { active: 1, revision: 2 }, 'theme change keeps the card live and the revision');
  assert.match(await (await call(a)).text(), /name="theme" value="christmas" checked/);
  assert.equal((await setTheme(a, 'christmas')).status, 303, 'a stale page can still change the theme');

  // Themes are admin-only to change and need the same-origin check.
  assert.equal((await worker.fetch(new Request(origin + a, { method: 'POST', headers: { Origin: origin }, body: new URLSearchParams({ action: 'theme', theme: 'birthday' }) }), env)).status, 401);
  assert.equal((await worker.fetch(new Request(origin + a, { method: 'POST', headers: { ...auth, Origin: 'https://evil.example' }, body: new URLSearchParams({ action: 'theme', theme: 'birthday' }) }), env)).status, 403);
  assert.deepEqual(themeRows().map(row => row.value), ['christmas']);

  // Active: the themed prompt before the reveal, then the themed gift.
  const prompt = await (await call('/g/' + idA, { signedIn: false })).text();
  assert.match(prompt, /Merry Christmas!/);
  assert.doesNotMatch(prompt, /CODE-A|redeem/i, 'a GET of an active card never contains the gift');
  assert.match(prompt, /--accent:#b91c1c;/);
  assert.match(prompt, /<span class="gb-prize"><svg viewBox="0 0 11 11"/, 'the occasion pixel art rises out of the box');
  assert.doesNotMatch(prompt, /class="mark/, 'the box replaces the header icon on the prompt page');
  const revealed = await (await call('/g/' + idA, { signedIn: false, method: 'POST', form: {} })).text();
  assert.match(revealed, /CODE-A/);
  assert.match(revealed, /class="ticket-deco"/);
  assert.doesNotMatch(prompt + revealed, /\sstyle="/, 'no inline style attributes (the policy forbids them)');

  // While the card is inactive its link looks exactly like an unknown one: no themed colors, so nothing leaks.
  assert.equal((await call(a, { form: { action: 'deactivate', revision: '2' } })).status, 303);
  const unknown = await (await call('/g/' + 'Z'.repeat(22), { signedIn: false })).text();
  const inactive = await call('/g/' + idA, { signedIn: false });
  assert.equal(inactive.status, 404);
  assert.equal((await inactive.text()).replace(/nonce="[^"]*"/g, ''), unknown.replace(/nonce="[^"]*"/g, ''));

  // A card without a theme is untouched, and saving the gift keeps the theme.
  assert.equal((await call(b, { form: { ...gift('CODE-B'), action: 'save', revision: '0' } })).status, 303);
  assert.equal((await call(b, { form: { action: 'activate', revision: '1' } })).status, 303);
  const plain = await (await call('/g/' + idB, { signedIn: false })).text();
  assert.match(plain, /You have a gift/);
  assert.match(plain, /--accent:#5b5bd6;/);
  assert.doesNotMatch(plain, /class="ticket-deco"|class="mark mark-art"/);
  assert.equal((await call(a, { form: { ...gift('CODE-A2'), action: 'save', revision: '3' } })).status, 303);
  assert.deepEqual(themeRows().map(row => row.value), ['christmas']);

  // Switching occasion, then back to Classic (empty choice).
  assert.equal((await setTheme(a, 'birthday')).status, 303);
  assert.equal((await call(a, { form: { action: 'activate', revision: '4' } })).status, 303);
  assert.match(await (await call('/g/' + idA, { signedIn: false })).text(), /Happy Birthday!/);
  assert.equal((await setTheme(a, '')).status, 303);
  assert.deepEqual(themeRows(), []);

  // Clearing a card removes its theme along with the gift.
  assert.equal((await setTheme(a, 'halloween')).status, 303);
  assert.equal(themeRows().length, 1);
  assert.equal((await call(a, { form: { action: 'clear', revision: '5' } })).status, 303);
  assert.deepEqual(themeRows(), []);

  // Per-card themes are not site-wide settings: the Settings page is only a gallery of previews.
  const settings = await (await call('/admin/settings')).text();
  assert.match(settings, /the default: <code>#5b5bd6<\/code>/);
  assert.equal(settings.match(/class="occasion-art oc-/g).length, 8);
  assert.doesNotMatch(settings, /name="theme"/);
});

test('theme previews are admin-only, use sample data and never touch real gifts', async t => {
  const origin = 'https://gift.example.test';
  const password = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const database = new DatabaseSync(':memory:');
  t.after(() => database.close());
  database.exec(readFileSync(new URL('../migrations/0001_cards.sql', import.meta.url), 'utf8'));
  const env = { PUBLIC_ORIGIN: origin, ADMIN_PASSWORD: password, DB: d1(database) };
  const get = (path, { signedIn = true, method = 'GET' } = {}) => worker.fetch(new Request(origin + path, {
    method, headers: signedIn ? { Authorization: 'Basic ' + btoa('admin:' + password) } : {},
  }), env);

  assert.equal((await get('/admin/preview/christmas', { signedIn: false })).status, 303);
  assert.equal((await get('/admin/preview/nope')).status, 404);
  assert.equal((await get('/admin/preview/christmas', { method: 'POST' })).status, 405);
  const page = await (await get('/admin/preview/christmas')).text();
  assert.match(page, /Merry Christmas!/);
  assert.match(page, /Preview with sample data/);
  assert.match(page, /SAMPLE-1234-5678/);
  assert.match(page, /--accent:#b91c1c;/);
  assert.doesNotMatch(page, /<form/, 'the preview button is inert');
});

test('every page has a theme toggle that follows the system until clicked, with no flash and no inline styles', async () => {
  const { page, themeFrom } = await import('../src/pages.js');
  for (const admin of [true, false]) {
    const html = page({ title: 'T', body: '<p>x</p>', nonce: 'N', theme: themeFrom(), admin, nav: admin });
    assert.match(html, /<script nonce="N">try\{const t=localStorage\.getItem\('tapgift-theme'\)/, 'saved choice applied in <head>');
    assert.ok(html.indexOf("getItem('tapgift-theme')") < html.indexOf('<style'), 'before the stylesheet, so no flash');
    assert.match(html, /<button type="button" class="theme-toggle[^"]*" data-theme-toggle hidden /, 'hidden until JavaScript runs');
    assert.match(html, /setItem\('tapgift-theme', next\)/);
    assert.doesNotMatch(html, /\sstyle="/);
    assert.doesNotMatch(html, /<script(?![^>]*nonce="N")/, 'every script carries the nonce');
  }
  assert.match(page({ title: 'T', body: '', nonce: 'N', admin: true, nav: true }), /class="icon-link" href="\/admin\/settings"/);
});

test('the sign-in form sets a signed session cookie, throttles guesses and signs out', async t => {
  const { createSession, verifySession, sessionSeconds } = await import('../src/security.js');
  const origin = 'https://gift.example.test';
  const password = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const database = new DatabaseSync(':memory:');
  t.after(() => database.close());
  database.exec(readFileSync(new URL('../migrations/0001_cards.sql', import.meta.url), 'utf8'));
  const env = { PUBLIC_ORIGIN: origin, ADMIN_PASSWORD: password, DB: d1(database) };
  const send = (path, { form, cookie, method, headers = {}, ip = '203.0.113.7' } = {}) => worker.fetch(new Request(origin + path, {
    redirect: 'manual', method: method || (form ? 'POST' : 'GET'),
    headers: {
      'CF-Connecting-IP': ip, ...(cookie ? { Cookie: cookie } : {}),
      ...(form ? { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...headers,
    },
    body: form ? new URLSearchParams(form) : undefined,
  }), env);
  const login = (secret, extra = {}) => send('/admin/login', { form: { username: 'admin', password: secret }, ...extra });
  const cookieOf = response => response.headers.get('Set-Cookie').split(';')[0];

  // The sign-in page is a normal page with a form: no browser password prompt, password managers can fill it.
  const page = await send('/admin/login');
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('WWW-Authenticate'), null);
  assert.match(page.headers.get('Content-Security-Policy'), /form-action 'self'/);
  const html = await page.text();
  assert.match(html, /<form method="post" action="\/admin\/login"/);
  assert.match(html, /autocomplete="username"/);
  assert.match(html, /type="password" autocomplete="current-password"/);
  assert.doesNotMatch(html, /\sstyle="/);

  // A wrong password is refused with the same message as a wrong username, and counts toward the throttle.
  const wrong = await login('nope');
  assert.equal(wrong.status, 401);
  assert.equal(wrong.headers.get('Set-Cookie'), null);
  assert.match(await wrong.text(), /That username or password is not right/);
  const badUser = await send('/admin/login', { form: { username: 'root', password } });
  assert.equal(badUser.status, 401);
  assert.equal(badUser.headers.get('Set-Cookie'), null);
  assert.equal(database.prepare('SELECT failures FROM auth_failures').get().failures, 2);

  // Sign-in needs a same-origin POST.
  assert.equal((await send('/admin/login', { form: { username: 'admin', password }, headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await worker.fetch(new Request(origin + '/admin/login', { method: 'POST', body: new URLSearchParams({ username: 'admin', password }) }), env)).status, 403);

  // Success: a hardened session cookie, a redirect to the admin, and the failure counter is cleared.
  const ok = await login(password);
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get('Location'), '/admin');
  const header = ok.headers.get('Set-Cookie');
  assert.match(header, /^__Host-tapgift-session=v1\.\d+\.[\w-]{43};/);
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', `Max-Age=${sessionSeconds}`]) assert.ok(header.includes(flag), flag);
  assert.doesNotMatch(header, /Domain=/i);
  assert.ok(!header.includes(password), 'the password is never in the cookie');
  assert.equal(database.prepare('SELECT COUNT(*) AS n FROM auth_failures').get().n, 0);
  const cookie = cookieOf(ok);

  // The cookie opens the admin, shows a sign-out button, and works for changes (still behind the Origin check).
  const home = await send('/admin', { cookie });
  assert.equal(home.status, 200);
  assert.match(await home.text(), /action="\/admin\/logout"/);
  assert.equal((await send('/admin', { cookie, form: { label: 'Via cookie' } })).status, 303);
  assert.equal((await send('/admin/login', { cookie })).headers.get('Location'), '/admin', 'already signed in');
  const noOrigin = await worker.fetch(new Request(origin + '/admin', { method: 'POST', headers: { Cookie: cookie }, body: new URLSearchParams({ label: 'x' }) }), env);
  assert.equal(noOrigin.status, 403);

  // Forged, tampered, expired, far-future and wrong-password tokens are all refused.
  const [, expires, signature] = cookie.split('=')[1].split('.');
  const forged = [
    // The first character carries six real bits (the last carries unused ones, so flipping it can decode to the same bytes).
    `v1.${expires}.${signature.startsWith('A') ? 'B' : 'A'}${signature.slice(1)}`,
    `v1.${Number(expires) + 60}.${signature}`,
    `v1.${expires}.${'A'.repeat(43)}`, 'v1.1.x', 'garbage', '',
  ];
  for (const token of forged) assert.equal((await send('/admin', { cookie: '__Host-tapgift-session=' + token })).status, 303, token);
  const past = Date.now() - (sessionSeconds + 5) * 1000;
  assert.equal(await verifySession(await createSession(password, past), password), false, 'expired');
  assert.equal(await verifySession(await createSession(password, Date.now() + 30 * 86400_000), password), false, 'expiry too far ahead');
  assert.equal(await verifySession(await createSession(password), password + 'x'), false, 'changing the password signs everyone out');
  assert.equal(await verifySession(await createSession(password), password), true);
  await assert.rejects(createSession('short'));

  // Guessing is limited: after five misses even the right password is refused, but an existing session is not locked out.
  for (let index = 0; index < maxFailures; index++) assert.equal((await login('wrong', { ip: '198.51.100.5' })).status, 401);
  const locked = await login(password, { ip: '198.51.100.5' });
  assert.equal(locked.status, 429);
  assert.equal(locked.headers.get('Set-Cookie'), null);
  assert.equal((await send('/admin', { cookie, ip: '198.51.100.5' })).status, 200);

  // Scripts can still use HTTP Basic.
  assert.equal((await send('/admin', { headers: { Authorization: 'Basic ' + btoa('admin:' + password) } })).status, 200);

  // A stale page that posts without a session gets a clear message, not a lost redirect.
  const expired = await send('/admin', { form: { label: 'x' } });
  assert.equal(expired.status, 401);
  assert.match(await expired.text(), /Sign in again/);

  // Sign out clears the cookie; it needs a POST from the same origin.
  assert.match((await send('/admin/logout')).headers.get('Location'), /\/admin\/login$/);
  assert.equal((await send('/admin/logout')).headers.get('Set-Cookie'), null, 'GET cannot sign you out');
  assert.equal((await send('/admin/logout', { form: {}, headers: { Origin: 'https://evil.example' } })).status, 403);
  const out = await send('/admin/logout', { form: {}, cookie });
  assert.equal(out.status, 303);
  assert.equal(out.headers.get('Location'), '/admin/login');
  assert.match(out.headers.get('Set-Cookie'), /^__Host-tapgift-session=; Max-Age=0;/);
});

test('sign-in form and sessions do not exist when Cloudflare Access is in charge', async () => {
  const origin = 'https://gift.example.test';
  const env = { PUBLIC_ORIGIN: origin, DB: { prepare: () => ({ all: async () => ({ results: [] }) }) } };
  for (const path of ['/admin/login', '/admin/logout']) {
    const response = await worker.fetch(new Request(origin + path), env);
    assert.equal(response.status, 403, path);
    assert.doesNotMatch(await response.text(), /type="password"/);
  }
  const cookie = '__Host-tapgift-session=v1.9999999999.' + 'A'.repeat(43);
  assert.equal((await worker.fetch(new Request(origin + '/admin', { headers: { Cookie: cookie } }), env)).status, 403);
});

test('the admin can be installed as a web app: public manifest and icons, linked only from admin pages', async () => {
  const origin = 'https://gift.example.test';
  const password = crypto.getRandomValues(new Uint8Array(32)).toHex();
  const env = { PUBLIC_ORIGIN: origin, ADMIN_PASSWORD: password, SITE_NAME: 'Gift Desk', DB: { prepare: () => ({ all: async () => ({ results: [] }), first: async () => null, bind() { return this; }, run: async () => ({}) }) } };
  const get = (path, headers = {}) => worker.fetch(new Request(origin + path, { headers }), env);

  // The manifest and icons need no sign-in (browsers fetch them without credentials) and hold nothing private.
  const manifest = await get('/manifest.webmanifest');
  assert.equal(manifest.status, 200);
  assert.equal(manifest.headers.get('Content-Type'), 'application/manifest+json');
  const data = await manifest.json();
  assert.equal(data.name, 'Gift Desk');
  assert.equal(data.display, 'standalone');
  assert.equal(data.start_url, '/admin');
  assert.ok(data.start_url.startsWith(data.scope));
  assert.ok(data.icons.some(icon => icon.sizes === '192x192') && data.icons.some(icon => icon.sizes === '512x512'));
  assert.ok(data.icons.some(icon => icon.purpose === 'maskable'));
  assert.doesNotMatch(JSON.stringify(data), new RegExp(password));
  for (const [path, size] of [['/icon-192.png', 192], ['/icon-512.png', 512], ['/apple-touch-icon.png', 180]]) {
    const icon = await get(path);
    assert.equal(icon.status, 200, path);
    assert.equal(icon.headers.get('Content-Type'), 'image/png');
    const bytes = new Uint8Array(await icon.arrayBuffer());
    assert.equal(bytes.subarray(0, 8).toHex(), '89504e470d0a1a0a', 'a PNG');
    const view = new DataView(bytes.buffer);
    assert.deepEqual([view.getUint32(16), view.getUint32(20)], [size, size], path + ' is the right size');
  }

  // Admin and sign-in pages link the manifest; recipient pages do not offer installation but do get the tab icon.
  const admin = await (await get('/admin', { Authorization: 'Basic ' + btoa('admin:' + password) })).text();
  const login = await (await get('/admin/login')).text();
  for (const html of [admin, login]) {
    assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest">/);
    assert.match(html, /rel="apple-touch-icon"/);
    assert.match(html, /name="theme-color"/);
  }
  const recipient = await (await get('/g/' + 'A'.repeat(22))).text();
  assert.doesNotMatch(recipient, /rel="manifest"/);
  assert.match(recipient, /<link rel="icon" type="image\/png" href="\/icon-192\.png">/);

  // Only GET reads these files, and unknown paths are still "unavailable".
  assert.notEqual((await worker.fetch(new Request(origin + '/manifest.webmanifest', { method: 'POST' }), env)).status, 200);
  assert.equal((await get('/icon-1.png')).status, 404);
});

test('the textured background is plain CSS: no network fetches, no inline styles, readable surfaces', async () => {
  const { styles } = await import('../src/styles.js');
  assert.match(styles, /body::before,body::after\{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none/);
  const urls = [...styles.matchAll(/url\(([^)]*)\)/g)].map(match => match[1]);
  assert.ok(urls.length > 0 && urls.every(value => /^"data:image\/svg\+xml,/.test(value)), 'only inline data: images');
  assert.match(styles, /\.card\{background:var\(--surface\)/, 'cards stay solid so text never sits on the pattern');
});

test('the gift-box reveal is a real form button, keeps the POST, and respects reduced motion', async () => {
  const { page, revealPrompt, recipientGift, previewPage, themeFrom } = await import('../src/pages.js');
  const { styles } = await import('../src/styles.js');
  for (const id of ['', 'christmas']) {
    const theme = themeFrom({}, {}, id);
    const prompt = revealPrompt(theme);
    assert.match(prompt, /<form method="post" class="stage" data-gift-stage>/, 'still a POST, so link scanners cannot open a gift');
    assert.match(prompt, /<button class="gb-button" data-gift-box aria-label="Reveal gift">/, 'a submit button without JavaScript');
    assert.equal(prompt.match(/<i><\/i>/g).length, 24);
    assert.equal(/class="gb-prize"><svg/.test(prompt), true, 'prize art is inline SVG');
    const html = page({ title: 'T', body: prompt, nonce: 'N', theme });
    assert.match(html, /<script nonce="N">[^]*data-gift-stage/, 'animation script is nonce-protected');
    assert.doesNotMatch(html, /\sstyle="|<script(?![^>]*nonce="N")|\sonclick=/);
    assert.doesNotMatch(html, /class="mark/, 'the box replaces the header icon');
  }
  // After the reveal, the gift arrives with confetti; the sample on the admin preview is the same markup.
  assert.match(recipientGift({ retailer: 'R', value: '$1', code: 'C', url: 'https://example.com/' }), /class="stack arrive">\s*<span class="confetti"/);
  const preview = previewPage(themeFrom());
  assert.match(preview, /<button type="button" data-preview class="gb-button" data-gift-box aria-label="Preview the reveal">/);
  assert.doesNotMatch(preview, /<form/);
  assert.match(preview, /<div data-sample>[^]*SAMPLE-1234-5678/);

  // Every animation the stylesheet uses has keyframes, and reduced motion switches them off.
  const defined = new Set([...styles.matchAll(/@keyframes ([\w-]+)/g)].map(match => match[1]));
  const used = new Set([...styles.matchAll(/animation:([\w-]+)/g)].map(match => match[1]));
  for (const name of used) assert.ok(name === 'none' || defined.has(name), `keyframes for ${name}`);
  const reduced = styles.slice(styles.indexOf('@media (prefers-reduced-motion:reduce)'));
  assert.match(reduced, /\.gb-box,\.gb-lid,\.gb-hint,\.arrive>\*,\.arrive>\.ticket\{animation:none!important\}/);
  assert.match(reduced, /\.confetti\{display:none\}/);
  const idle = [...styles.matchAll(/(\.[\w-]+)\{[^}]*animation:[^;}]*infinite/g)].map(match => match[1]);
  for (const selector of idle) assert.ok(reduced.includes(selector), `${selector} loops forever, so reduced motion must stop it`);
});
