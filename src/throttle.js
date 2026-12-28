// Slows down password guessing on /admin (password mode only; Cloudflare Access has its own protections).
// After maxFailures wrong passwords from one client inside windowSeconds, the admin answers 429 until the window ends.
//
// State lives in the same D1 database, in a table the Worker creates on first use, so there is no migration to run.
// The key is a salted hash of the client IP, so addresses themselves are never stored. Every database error fails
// open: a throttling problem must never lock the owner out of their own admin.

export const maxFailures = 5;
export const windowSeconds = 15 * 60;

const ensured = new WeakSet();
const nowSeconds = () => Math.floor(Date.now() / 1000);

async function ensureTable(db) {
  if (ensured.has(db)) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS auth_failures (
    key TEXT PRIMARY KEY NOT NULL,
    failures INTEGER NOT NULL,
    window_start INTEGER NOT NULL
  )`).run();
  ensured.add(db);
}

export async function clientKey(request, salt) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + ip));
  return new Uint8Array(digest).toHex();
}

// Returns how many failures are on record and how many seconds the client must wait (0 = not locked).
export async function failureState(db, key) {
  const open = { wait: 0, failures: 0 };
  try {
    await ensureTable(db);
    const row = await db.prepare('SELECT failures, window_start FROM auth_failures WHERE key = ?').bind(key).first();
    if (!row) return open;
    const age = nowSeconds() - row.window_start;
    if (age >= windowSeconds) return open;
    return { failures: row.failures, wait: row.failures >= maxFailures ? windowSeconds - age : 0 };
  } catch {
    return open;
  }
}

export async function recordFailure(db, key) {
  try {
    await ensureTable(db);
    const now = nowSeconds();
    const expired = now - windowSeconds;
    await db.prepare(`INSERT INTO auth_failures (key, failures, window_start) VALUES (?1, 1, ?2)
      ON CONFLICT(key) DO UPDATE SET
        failures = CASE WHEN window_start <= ?3 THEN 1 ELSE failures + 1 END,
        window_start = CASE WHEN window_start <= ?3 THEN ?2 ELSE window_start END`)
      .bind(key, now, expired).run();
    await db.prepare('DELETE FROM auth_failures WHERE window_start <= ?').bind(expired).run();
  } catch {
    // Fail open.
  }
}

export async function clearFailures(db, key) {
  try {
    await ensureTable(db);
    await db.prepare('DELETE FROM auth_failures WHERE key = ?').bind(key).run();
  } catch {
    // Fail open.
  }
}
