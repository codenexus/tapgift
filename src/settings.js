// Settings an admin can change in the browser (currently the accent color). They live in the same D1 database,
// in a table the Worker creates on first use, so there is no migration to run. A saved value wins over the
// ACCENT_COLOR variable. Reads fail open: if the database is unavailable the pages simply use the default look.

const ensured = new WeakSet();

async function ensureTable(db) {
  if (ensured.has(db)) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)').run();
  ensured.add(db);
}

export async function loadSettings(db) {
  try {
    await ensureTable(db);
    // Per-card occasion themes are stored here too (keys start with "theme:"); they are not site-wide settings.
    const { results } = await db.prepare("SELECT key, value FROM settings WHERE key NOT LIKE 'theme:%'").all();
    return Object.fromEntries(results.map(row => [row.key, row.value]));
  } catch {
    return {};
  }
}

export async function saveSetting(db, key, value) {
  await ensureTable(db);
  await db.prepare(
    'INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).bind(key, value).run();
}

export async function deleteSetting(db, key) {
  await ensureTable(db);
  await db.prepare('DELETE FROM settings WHERE key = ?').bind(key).run();
}

// The occasion theme chosen for one physical card ('' when none). Stored unencrypted on purpose: it is not secret,
// and the recipient page needs it before the gift is revealed.
export async function loadCardOccasion(db, cardId) {
  try {
    await ensureTable(db);
    const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind('theme:' + cardId).first();
    return row?.value ?? '';
  } catch {
    return '';
  }
}

export async function saveCardOccasion(db, cardId, occasion) {
  if (occasion) await saveSetting(db, 'theme:' + cardId, occasion);
  else await deleteSetting(db, 'theme:' + cardId);
}
