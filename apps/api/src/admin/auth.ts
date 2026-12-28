import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { log } from '../common/log';
import { Problem } from '../common/problem';
import type { DbService } from '../db/db.service';

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number, options: object) => Promise<Buffer>;
const SCRYPT = { N: 16384, r: 8, p: 1 };
const KEY_LEN = 32;
export const SESSION_HOURS = 12;
export const MIN_PASSWORD = 10;

/* ---------- passwords: scrypt$N$salt$hash ---------- */

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LEN, SCRYPT);
  return `scrypt$${SCRYPT.N}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [kind, n, salt, hash] = stored.split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = await scrypt(password, Buffer.from(salt, 'base64'), expected.length, { ...SCRYPT, N: Number(n) });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Burn the same time as a real check, so unknown usernames can't be told apart by timing. */
const DUMMY_HASH = hashPassword(randomBytes(16).toString('hex'));
export async function dummyVerify(password: string): Promise<void> {
  await verifyPassword(password, await DUMMY_HASH);
}

/* ---------- sessions: base64url(payload).hmac, signed with ADMIN_TOKEN ---------- */

interface Session { sub: number; u: string; pv: string; exp: number }

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const secret = () => {
  const key = process.env.ADMIN_TOKEN ?? '';
  if ([...key].length < 32) throw new Problem('Admin sign-in is not configured.', 503);
  return key;
};
const sign = (body: string) => createHmac('sha256', secret()).update(body).digest('base64url');
/** Changes whenever the password does, which signs every old session out. */
export const passwordVersion = (passwordHash: string) => createHmac('sha256', secret()).update(passwordHash).digest('base64url').slice(0, 12);

export function issueSession(admin: { id: number; username: string; password_hash: string }): { token: string; expires_at: number } {
  const exp = Math.floor(Date.now() / 1000) + SESSION_HOURS * 3600;
  const body = b64url(JSON.stringify({ sub: admin.id, u: admin.username, pv: passwordVersion(admin.password_hash), exp } satisfies Session));
  return { token: `${body}.${sign(body)}`, expires_at: exp };
}

/** Checks signature and expiry only; the caller confirms the admin still exists with the same password. */
export function readSession(token: string): Session | null {
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Session;
    return typeof s.sub === 'number' && typeof s.exp === 'number' && s.exp > Date.now() / 1000 ? s : null;
  } catch {
    return null;
  }
}

/* ---------- brute-force guard: 5 failures per 15 minutes per IP + username ---------- */

const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 5;
const failures = new Map<string, { count: number; first: number }>();

export function checkLoginAllowed(key: string): void {
  const entry = failures.get(key);
  if (entry && Date.now() - entry.first < WINDOW_MS && entry.count >= MAX_FAILURES) {
    throw new Problem('Too many attempts. Please wait 15 minutes and try again.', 429);
  }
}
export function recordFailure(key: string): void {
  const now = Date.now();
  const entry = failures.get(key);
  if (!entry || now - entry.first >= WINDOW_MS) failures.set(key, { count: 1, first: now });
  else entry.count++;
  if (failures.size > 5000) failures.clear(); // never grow without bound
}
export const clearFailures = (key: string) => failures.delete(key);

/* ---------- seeding ---------- */

/** Create the admin, or reset their password if it changed. */
export async function upsertAdmin(db: DbService, username: string, password: string): Promise<'created' | 'updated' | 'unchanged'> {
  const name = username.trim().toLowerCase();
  if (!/^[a-z0-9._@+-]{3,80}$/.test(name)) throw new Error('Admin username must be an email address, or 3–80 letters, numbers, dots, dashes or underscores.');
  if ([...password].length < MIN_PASSWORD) throw new Error(`Admin password must be at least ${MIN_PASSWORD} characters.`);
  const [existing] = await db.query<{ password_hash: string }>('SELECT password_hash FROM admins WHERE username = $1', [name]);
  if (existing && (await verifyPassword(password, existing.password_hash))) return 'unchanged';
  const hash = await hashPassword(password);
  await db.query(
    'INSERT INTO admins (username, password_hash) VALUES ($1, $2) ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash',
    [name, hash],
  );
  return existing ? 'updated' : 'created';
}

/** ADMIN_USERNAME + ADMIN_PASSWORD on the service seed (or reset) the dashboard login at startup. */
export async function seedAdminFromEnv(db: DbService): Promise<void> {
  const { ADMIN_USERNAME: user, ADMIN_PASSWORD: pass } = process.env;
  if (!user || !pass) return;
  try {
    const result = await upsertAdmin(db, user, pass);
    log(`admin: ${result === 'unchanged' ? 'login ready' : `login ${result}`}`);
  } catch (error) {
    log(`admin: not seeded (${(error as Error).message})`);
  }
}
