const encoder = new TextEncoder();
const decoder = new TextDecoder();
const signingKeys = new Map();

export function base64url(bytes) {
  return bytes.toBase64({ alphabet: 'base64url', omitPadding: true });
}

export function randomId() {
  return base64url(crypto.getRandomValues(new Uint8Array(16)));
}

async function giftKey(secret) {
  const raw = Uint8Array.fromBase64(secret);
  if (raw.length !== 32) throw new Error('Invalid encryption key');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptGift(gift, id, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await giftKey(secret);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(id) },
    key, encoder.encode(JSON.stringify(gift)),
  );
  return iv.toBase64() + '.' + new Uint8Array(ciphertext).toBase64();
}

export async function decryptGift(stored, id, secret) {
  const [iv, ciphertext] = stored.split('.').map(part => Uint8Array.fromBase64(part));
  const key = await giftKey(secret);
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(id) }, key, ciphertext,
  );
  return JSON.parse(decoder.decode(plaintext));
}

async function getSigningKey(issuer, kid) {
  let entry = signingKeys.get(issuer);
  if (!entry || entry.expiresAt <= Date.now()) {
    const response = await fetch(issuer + '/cdn-cgi/access/certs', { redirect: 'error' });
    if (!response.ok) throw new Error('Could not load Access signing keys');
    const { keys } = await response.json();
    entry = { keys, expiresAt: Date.now() + 60_000 };
    signingKeys.set(issuer, entry);
  }
  return entry.keys.find(key => key.kid === kid && key.kty === 'RSA');
}

export async function isAdmin(request, env) {
  if (env.ADMIN_PASSWORD) {
    return verifyAdminPassword(request, env.ADMIN_PASSWORD);
  }
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  const issuer = env.ACCESS_ISSUER;
  const audience = env.ACCESS_AUD;
  if (!token || !audience || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)) return false;

  try {
    const parts = token.split('.');
    if (parts.length !== 3 || parts.some(part => !/^[\w-]+$/.test(part))) return false;
    const [header, payload, signature] = parts;
    const decode = part => Uint8Array.fromBase64(part, { alphabet: 'base64url' });
    const { alg, kid } = JSON.parse(decoder.decode(decode(header)));
    if (alg !== 'RS256' || typeof kid !== 'string') return false;
    const claims = JSON.parse(decoder.decode(decode(payload)));
    const now = Date.now() / 1000;
    if (claims.iss !== issuer || !Array.isArray(claims.aud) || !claims.aud.includes(audience)
      || !Number.isFinite(claims.exp) || claims.exp <= now
      || (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > now))
      || typeof claims.email !== 'string' || !claims.email || claims.type !== 'app') return false;
    const jwk = await getSigningKey(issuer, kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey(
      'jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'],
    );
    return await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5', key, decode(signature), encoder.encode(header + '.' + payload),
    );
  } catch {
    return false;
  }
}

async function verifyAdminPassword(request, password) {
  const header = request.headers.get('Authorization') || '';
  if (password.length < 32 || header.length > 512 || !/^Basic [A-Za-z0-9+/]+=*$/i.test(header)) {
    return false;
  }
  try {
    const credentials = atob(header.slice(6));
    if (!credentials.startsWith('admin:')) return false;
    return await passwordMatches(credentials.slice(6), password);
  } catch {
    return false;
  }
}

// Compares SHA-256 digests of both values so the comparison time does not depend on where they differ.
export async function passwordMatches(candidate, password) {
  if (password.length < 32 || typeof candidate !== 'string' || candidate.length > 1024) return false;
  const submitted = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(candidate)));
  const expected = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(password)));
  let different = 0;
  for (let index = 0; index < expected.length; index++) {
    different |= submitted[index] ^ expected[index];
  }
  return different === 0;
}

// Sign-in sessions (password mode). The cookie holds only an expiry time and an HMAC of it, keyed from ADMIN_PASSWORD,
// so there is nothing to store and changing the password signs every session out. `__Host-` makes browsers insist on
// Secure, Path=/ and no Domain, so another subdomain cannot plant a cookie.
export const sessionSeconds = 7 * 24 * 60 * 60;
export const sessionCookie = '__Host-tapgift-session';

async function sessionKey(password) {
  const raw = await crypto.subtle.digest('SHA-256', encoder.encode('tapgift-session-v1|' + password));
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function createSession(password, now = Date.now()) {
  if (password.length < 32) throw new Error('ADMIN_PASSWORD is too short');
  const expires = Math.floor(now / 1000) + sessionSeconds;
  const signature = await crypto.subtle.sign('HMAC', await sessionKey(password), encoder.encode('session|' + expires));
  return `v1.${expires}.${base64url(new Uint8Array(signature))}`;
}

export async function verifySession(token, password, now = Date.now()) {
  const match = /^v1\.(\d{1,12})\.([\w-]{43})$/.exec(token || '');
  if (!match || !password || password.length < 32) return false;
  const expires = Number(match[1]);
  const seconds = now / 1000;
  if (expires <= seconds || expires > seconds + sessionSeconds + 60) return false;
  try {
    return await crypto.subtle.verify('HMAC', await sessionKey(password),
      Uint8Array.fromBase64(match[2], { alphabet: 'base64url' }), encoder.encode('session|' + expires));
  } catch {
    return false;
  }
}

export function sessionFrom(request) {
  for (const part of (request.headers.get('Cookie') || '').split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === sessionCookie) return value.join('=');
  }
  return '';
}

export const hasSession = (request, password) => verifySession(sessionFrom(request), password);

export const sessionCookieHeader = token =>
  `${sessionCookie}=${token}; Max-Age=${sessionSeconds}; Path=/; HttpOnly; Secure; SameSite=Strict`;
export const clearedSessionCookieHeader = `${sessionCookie}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict`;
