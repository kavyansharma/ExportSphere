import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { config, isGmailConfigured } from '../config.js';
import type { DbClient } from '../db/index.js';
import { sendViaGmail } from './gmail.service.js';
import type {
  AuthUser,
  BuyerProfileRow,
  ExporterProfileRow,
  UserRow,
} from '../types.js';

const SCRYPT_KEYLEN = 64;
const SCRYPT_COST = 16384;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLEL = 1;

function scryptAsync(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      SCRYPT_KEYLEN,
      { N: SCRYPT_COST, r: SCRYPT_BLOCK_SIZE, p: SCRYPT_PARALLEL },
      (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey);
      }
    );
  });
}

// Password hashing uses Node's built-in scrypt algorithm with a unique 16-byte random salt.
// We store "scrypt$<salt>$<hash>" so plain-text passwords never touch the database.
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await scryptAsync(password, salt);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

// Re-hashes the entered password with the saved salt and compares with timingSafeEqual
// so attackers cannot guess hashes by measuring comparison time.
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = String(storedHash || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) return false;
  try {
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    const actual = await scryptAsync(password, salt);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

// The browser receives the raw random token in an HttpOnly cookie.
// The database only stores its SHA-256 hash, so a leaked DB cannot be used to hijack sessions.
export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  const parts = header.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function extractSessionToken(req: Request): string | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  const fromCookie = cookies[config.session.cookieName];
  if (fromCookie && fromCookie.length >= 16) return fromCookie;
  return null;
}

export function setSessionCookie(res: Response, rawToken: string, expiresAt: Date): void {
  const maxAgeSec = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  const parts = [
    `${config.session.cookieName}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
    `Expires=${expiresAt.toUTCString()}`,
  ];
  if (config.session.cookieSecure) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response): void {
  const parts = [
    `${config.session.cookieName}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (config.session.cookieSecure) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function toAuthUser(row: UserRow): AuthUser {
  return {
    id: Number(row.id),
    email: row.email,
    full_name: row.full_name,
    role: row.role,
    is_active: Number(row.is_active) === 1,
    email_verified: Number(row.email_verified ?? 0) === 1,
    email_verified_at: row.email_verified_at ?? null,
    last_login_at: row.last_login_at,
    created_at: row.created_at,
  };
}

export async function createSession(
  db: DbClient,
  userId: number,
  req: Request
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + config.session.ttlHours * 3_600_000);
  const ip = String(req.ip || req.socket.remoteAddress || '').slice(0, 120);
  const ua = String(req.headers['user-agent'] || '').slice(0, 300);

  await db.run(
    `INSERT INTO sessions (user_id, token_hash, expires_at, ip_address, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, tokenHash, expiresAt.toISOString(), ip, ua, now.toISOString()]
  );

  // Opportunistic cleanup of expired sessions
  await db.run('DELETE FROM sessions WHERE expires_at < ?', [now.toISOString()]);

  return { rawToken, expiresAt };
}

export async function findSessionUser(db: DbClient, rawToken: string): Promise<AuthUser | null> {
  const tokenHash = hashSessionToken(rawToken);
  const nowIso = new Date().toISOString();
  const row = await db.get<UserRow & { session_expires_at: string }>(
    `SELECT u.*, s.expires_at AS session_expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [tokenHash]
  );
  if (!row) return null;
  if (row.session_expires_at <= nowIso || Number(row.is_active) !== 1) {
    await db.run('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
    return null;
  }
  return toAuthUser(row);
}

export async function revokeSession(db: DbClient, rawToken: string): Promise<void> {
  const tokenHash = hashSessionToken(rawToken);
  await db.run('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
}

// Deletes EVERY active session for a user (used right after a password reset).
export async function revokeAllUserSessions(db: DbClient, userId: number): Promise<number> {
  const res = await db.run('DELETE FROM sessions WHERE user_id = ?', [userId]);
  return res.changes;
}

const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000; // 30 minutes

// Creates a random single-use email verification token and stores ONLY its SHA-256 hash.
export async function createEmailVerificationToken(
  db: DbClient,
  userId: number
): Promise<{ rawToken: string; expiresAt: string }> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + EMAIL_VERIFY_TTL_MS).toISOString();

  // Invalidate any previous unused verification tokens for this account
  await db.run(
    'UPDATE email_verification_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL',
    [now, userId]
  );
  await db.run(
    `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?)`,
    [userId, tokenHash, expiresAt, now]
  );
  // Best-effort cleanup of old expired tokens
  await db.run('DELETE FROM email_verification_tokens WHERE expires_at < ?', [now]).catch(() => {});

  return { rawToken, expiresAt };
}

export async function consumeEmailVerificationToken(
  db: DbClient,
  rawToken: string
): Promise<{ ok: true; userId: number } | { ok: false; reason: 'invalid' | 'expired' }> {
  const trimmed = String(rawToken || '').trim();
  if (trimmed.length < 16) return { ok: false, reason: 'invalid' };

  const tokenHash = hashSessionToken(trimmed);
  const now = new Date().toISOString();
  const row = await db.get<{
    id: number;
    user_id: number;
    expires_at: string;
    used_at: string | null;
    is_active: number;
  }>(
    `SELECT t.id, t.user_id, t.expires_at, t.used_at, u.is_active
     FROM email_verification_tokens t
     JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = ?`,
    [tokenHash]
  );

  if (!row || row.used_at !== null || Number(row.is_active) !== 1) {
    return { ok: false, reason: 'invalid' };
  }
  if (row.expires_at <= now) {
    return { ok: false, reason: 'expired' };
  }

  await db.run(
    'UPDATE email_verification_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL',
    [now, row.user_id]
  );
  await db.run(
    'UPDATE users SET email_verified = 1, email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?',
    [now, now, row.user_id]
  );

  return { ok: true, userId: Number(row.user_id) };
}

// Creates a random single-use 30-minute password reset token and stores ONLY its SHA-256 hash.
export async function createPasswordResetToken(
  db: DbClient,
  userId: number
): Promise<{ rawToken: string; expiresAt: string }> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS).toISOString();

  await db.run(
    'UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL',
    [now, userId]
  );
  await db.run(
    `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?)`,
    [userId, tokenHash, expiresAt, now]
  );
  await db.run('DELETE FROM password_reset_tokens WHERE expires_at < ?', [now]).catch(() => {});

  return { rawToken, expiresAt };
}

export async function consumePasswordResetToken(
  db: DbClient,
  rawToken: string,
  newPassword: string
): Promise<{ ok: true; userId: number } | { ok: false; reason: 'invalid' | 'expired' }> {
  const trimmed = String(rawToken || '').trim();
  if (trimmed.length < 16) return { ok: false, reason: 'invalid' };

  const tokenHash = hashSessionToken(trimmed);
  const now = new Date().toISOString();
  const row = await db.get<{
    id: number;
    user_id: number;
    expires_at: string;
    used_at: string | null;
    is_active: number;
  }>(
    `SELECT t.id, t.user_id, t.expires_at, t.used_at, u.is_active
     FROM password_reset_tokens t
     JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = ?`,
    [tokenHash]
  );

  if (!row || row.used_at !== null || Number(row.is_active) !== 1) {
    return { ok: false, reason: 'invalid' };
  }
  if (row.expires_at <= now) {
    return { ok: false, reason: 'expired' };
  }

  const newHash = await hashPassword(newPassword);
  await db.run(
    'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?',
    [newHash, now, row.user_id]
  );
  await db.run(
    'UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL',
    [now, row.user_id]
  );
  // Revoke all existing sessions so stolen cookies stop working immediately
  await revokeAllUserSessions(db, Number(row.user_id));

  return { ok: true, userId: Number(row.user_id) };
}

export async function sendAccountVerificationEmail(
  toEmail: string,
  fullName: string,
  rawToken: string
): Promise<{ sent: boolean; message: string }> {
  if (!isGmailConfigured()) {
    return {
      sent: false,
      message:
        'Verification email delivery is currently unavailable because Gmail API credentials are not configured on the server.',
    };
  }
  const link = `${config.appBaseUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
  try {
    await sendViaGmail({
      to: toEmail,
      subject: 'Verify your ExportSphere email address',
      body: [
        `Hi ${fullName || 'there'},`,
        '',
        'Please verify your ExportSphere email address by opening the link below (valid for 24 hours):',
        link,
        '',
        'If you did not create an ExportSphere account, you can safely ignore this email.',
      ].join('\n'),
    });
    return {
      sent: true,
      message: 'Verification email sent. Please check your inbox and open the link to verify your account.',
    };
  } catch {
    return {
      sent: false,
      message: 'Unable to send verification email right now. Please try again later.',
    };
  }
}

export async function sendPasswordResetEmail(
  toEmail: string,
  fullName: string,
  rawToken: string
): Promise<boolean> {
  if (!isGmailConfigured()) return false;
  const link = `${config.appBaseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
  try {
    await sendViaGmail({
      to: toEmail,
      subject: 'Reset your ExportSphere password',
      body: [
        `Hi ${fullName || 'there'},`,
        '',
        'We received a request to reset your ExportSphere password. Open the link below (valid for 30 minutes, single use):',
        link,
        '',
        'If you did not request a password reset, you can safely ignore this email.',
      ].join('\n'),
    });
    return true;
  } catch {
    return false;
  }
}

export async function getProfileForUser(
  db: DbClient,
  user: AuthUser
): Promise<ExporterProfileRow | BuyerProfileRow | null> {
  if (user.role === 'EXPORTER') {
    return (
      (await db.get<ExporterProfileRow>(
        'SELECT * FROM exporter_profiles WHERE user_id = ?',
        [user.id]
      )) || null
    );
  }
  return (
    (await db.get<BuyerProfileRow>(
      'SELECT * FROM buyer_profiles WHERE user_id = ?',
      [user.id]
    )) || null
  );
}
