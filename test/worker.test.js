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

test('password mode challenges unauthenticated admin requests and requires the full credential', async () => {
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
  const challenge = await admin();
  assert.equal(challenge.status, 401);
  assert.match(challenge.headers.get('WWW-Authenticate'), /^Basic /);
  assert.match(challenge.headers.get('Cache-Control'), /no-store/);
  assert.equal((await admin('Basic ' + btoa('admin:' + password + 'x'))).status, 401);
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

  // Requests without credentials are the browser's first visit and never count.
  for (let index = 0; index < maxFailures + 3; index++) assert.equal((await attempt(undefined, '198.51.100.1')).status, 401);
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
  // Redirects are only for signed-in admins; everyone else still gets the sign-in challenge.
  assert.equal((await get('/admin/', null)).status, 401);
  assert.equal((await get('/admin/', 'wrong')).status, 401);
});
