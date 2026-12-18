import { Router } from 'express';
import { z } from 'zod';
import { isGeminiConfigured, isGmailConfigured } from '../config.js';
import { getDb } from '../db/index.js';
import { authRateLimit, combinedRateLimit, requireAuth } from '../middleware/auth.middleware.js';
import {
  clearSessionCookie,
  consumeEmailVerificationToken,
  consumePasswordResetToken,
  createEmailVerificationToken,
  createPasswordResetToken,
  createSession,
  extractSessionToken,
  getProfileForUser,
  hashPassword,
  revokeSession,
  sendAccountVerificationEmail,
  sendPasswordResetEmail,
  setSessionCookie,
  toAuthUser,
  verifyPassword,
} from '../services/auth.service.js';
import { BUYER_TYPES, USER_ROLES, type UserRow } from '../types.js';

const router = Router();

// Dummy scrypt hash used solely to equalize login timing when an email does not exist
const DUMMY_PASSWORD_HASH =
  'scrypt$00000000000000000000000000000000$' + '0'.repeat(128);

const optionalHttpUrl = z
  .string()
  .trim()
  .max(300)
  .refine((v) => v === '' || /^https?:\/\/.+/i.test(v), {
    message: 'Website must start with http:// or https://',
  })
  .optional()
  .default('');

const registerSchema = z.object({
  role: z.enum(USER_ROLES),
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(150),
  email: z.string().trim().email('Enter a valid email address.').max(200),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.'),
  company_name: z.string().trim().min(2, 'Company name is required.').max(200),
  country: z.string().trim().min(2, 'Country is required.').max(100),
  state: z.string().trim().max(100).optional().default(''),
  city: z.string().trim().max(100).optional().default(''),
  phone: z.string().trim().max(60).optional().default(''),
  website: optionalHttpUrl,
  // Exporter-specific
  iec_code: z.string().trim().max(100).optional().default(''),
  gst_number: z.string().trim().max(100).optional().default(''),
  product_categories: z.string().trim().max(500).optional().default(''),
  export_bio: z.string().trim().max(2000).optional().default(''),
  // Buyer-specific
  buyer_type: z.enum(BUYER_TYPES).optional().default('Retailer'),
  interested_categories: z.string().trim().max(500).optional().default(''),
  sourcing_notes: z.string().trim().max(2000).optional().default(''),
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(200),
  password: z.string().min(1, 'Password is required.').max(128),
  expectedRole: z.enum(USER_ROLES).optional(),
});

router.post('/register', authRateLimit(30, 15 * 60 * 1000), async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Registration validation failed.',
        issues: parsed.error.issues,
      });
      return;
    }

    const d = parsed.data;
    const email = d.email.toLowerCase();
    const db = getDb();

    const existing = await db.get<{ id: number }>(
      'SELECT id FROM users WHERE LOWER(email) = ?',
      [email]
    );
    if (existing) {
      res.status(409).json({
        code: 'EMAIL_EXISTS',
        error: 'An account with this email already exists. Please sign in instead.',
      });
      return;
    }

    const passwordHash = await hashPassword(d.password);
    const now = new Date().toISOString();

    const userInsert = await db.run(
      `INSERT INTO users (email, password_hash, full_name, role, is_active, last_login_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
      [email, passwordHash, d.full_name, d.role, now, now, now]
    );
    const userId = userInsert.lastInsertRowid;
    if (!userId) {
      throw new Error('Failed to create user record.');
    }

    try {
      if (d.role === 'EXPORTER') {
        await db.run(
          `INSERT INTO exporter_profiles (
            user_id, company_name, country, state, city, phone, website,
            iec_code, gst_number, product_categories, export_bio, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            userId,
            d.company_name,
            d.country,
            d.state,
            d.city,
            d.phone,
            d.website,
            d.iec_code,
            d.gst_number,
            d.product_categories,
            d.export_bio,
            now,
            now,
          ]
        );
      } else {
        await db.run(
          `INSERT INTO buyer_profiles (
            user_id, company_name, buyer_type, country, state, city, phone, website,
            interested_categories, sourcing_notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            userId,
            d.company_name,
            d.buyer_type,
            d.country,
            d.state,
            d.city,
            d.phone,
            d.website,
            d.interested_categories,
            d.sourcing_notes,
            now,
            now,
          ]
        );
      }
    } catch (profileErr) {
      // Roll back user if profile creation failed so no orphan account remains
      await db.run('DELETE FROM users WHERE id = ?', [userId]);
      throw profileErr;
    }

    const userRow = await db.get<UserRow>('SELECT * FROM users WHERE id = ?', [userId]);
    if (!userRow) throw new Error('Unable to load created user.');

    const authUser = toAuthUser(userRow);
    const profile = await getProfileForUser(db, authUser);
    const { rawToken, expiresAt } = await createSession(db, authUser.id, req);
    setSessionCookie(res, rawToken, expiresAt);

    // Create hashed email verification token and attempt delivery if Gmail is configured.
    // Raw token is NEVER returned in the HTTP response or logged.
    let verification = {
      emailSent: false,
      message:
        'Verification email delivery is currently unavailable because Gmail API credentials are not configured on the server.',
    };
    try {
      const verToken = await createEmailVerificationToken(db, authUser.id);
      const sent = await sendAccountVerificationEmail(
        authUser.email,
        authUser.full_name,
        verToken.rawToken
      );
      verification = { emailSent: sent.sent, message: sent.message };
    } catch {
      // Do not fail registration if verification email creation/send throws
    }

    res.status(201).json({
      user: authUser,
      profile,
      verification,
      integrations:
        authUser.role === 'EXPORTER'
          ? {
              geminiConfigured: isGeminiConfigured(),
              gmailConfigured: isGmailConfigured(),
            }
          : undefined,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authRateLimit(40, 15 * 60 * 1000), async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid login request.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const { password, expectedRole } = parsed.data;
    const db = getDb();

    const userRow = await db.get<UserRow>('SELECT * FROM users WHERE LOWER(email) = ?', [email]);
    const valid = userRow
      ? await verifyPassword(password, userRow.password_hash)
      : await verifyPassword(password, DUMMY_PASSWORD_HASH).then(() => false);

    if (!userRow || !valid) {
      res.status(401).json({
        code: 'INVALID_CREDENTIALS',
        error: 'Invalid email or password.',
      });
      return;
    }

    if (Number(userRow.is_active) !== 1) {
      res.status(403).json({
        code: 'ACCOUNT_DISABLED',
        error: 'This account has been disabled.',
      });
      return;
    }

    if (expectedRole && userRow.role !== expectedRole) {
      const actualLabel = userRow.role === 'EXPORTER' ? 'Exporter' : 'Buyer';
      const targetPath = userRow.role === 'EXPORTER' ? '/login/exporter' : '/login/buyer';
      res.status(403).json({
        code: 'WRONG_ROLE_PORTAL',
        error: `This account is registered as a ${actualLabel}. Please sign in through the ${actualLabel} login page.`,
        actualRole: userRow.role,
        loginPath: targetPath,
      });
      return;
    }

    const now = new Date().toISOString();
    await db.run('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?', [
      now,
      now,
      userRow.id,
    ]);
    userRow.last_login_at = now;

    // Revoke any existing session cookie on this browser before issuing a fresh one
    const prevToken = extractSessionToken(req);
    if (prevToken) {
      await revokeSession(db, prevToken);
    }

    const authUser = toAuthUser(userRow);
    const profile = await getProfileForUser(db, authUser);
    const { rawToken, expiresAt } = await createSession(db, authUser.id, req);
    setSessionCookie(res, rawToken, expiresAt);

    res.json({
      user: authUser,
      profile,
      integrations:
        authUser.role === 'EXPORTER'
          ? {
              geminiConfigured: isGeminiConfigured(),
              gmailConfigured: isGmailConfigured(),
            }
          : undefined,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    const token = extractSessionToken(req);
    if (token) {
      const db = getDb();
      await revokeSession(db, token);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/me', async (req, res, next) => {
  try {
    if (!req.user) {
      res.status(401).json({ code: 'UNAUTHENTICATED', error: 'Not signed in.' });
      return;
    }
    const db = getDb();
    const profile = await getProfileForUser(db, req.user);
    res.json({
      user: req.user,
      profile,
      integrations:
        req.user.role === 'EXPORTER'
          ? {
              geminiConfigured: isGeminiConfigured(),
              gmailConfigured: isGmailConfigured(),
            }
          : undefined,
    });
  } catch (err) {
    next(err);
  }
});

const verifyTokenSchema = z.object({
  token: z.string().trim().min(16, 'Invalid verification token.').max(200),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(200),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, 'Invalid reset token.').max(200),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.'),
});

// Verify a user's email address using the single-use token from their inbox link
router.post('/verify-email', authRateLimit(20, 15 * 60 * 1000), async (req, res, next) => {
  try {
    const parsed = verifyTokenSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ code: 'TOKEN_INVALID', error: 'Invalid verification token.' });
      return;
    }
    const db = getDb();
    const result = await consumeEmailVerificationToken(db, parsed.data.token);
    if (!result.ok) {
      res.status(400).json({
        code: result.reason === 'expired' ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID',
        error:
          result.reason === 'expired'
            ? 'This verification link has expired. Please request a new one.'
            : 'This verification link is invalid or has already been used.',
      });
      return;
    }
    res.json({ verified: true, message: 'Your email address has been verified.' });
  } catch (err) {
    next(err);
  }
});

// Resend a verification email to the currently signed-in user
router.post(
  '/verify-email/resend',
  requireAuth,
  combinedRateLimit('verify_email_resend', { userMax: 5, ipMax: 15, windowMs: 60 * 60 * 1000 }),
  async (req, res, next) => {
    try {
      const user = req.user!;
      if (user.email_verified) {
        res.json({ alreadyVerified: true, message: 'Your email address is already verified.' });
        return;
      }
      if (!isGmailConfigured()) {
        res.status(412).json({
          code: 'EMAIL_DELIVERY_NOT_CONFIGURED',
          error:
            'Verification email delivery is unavailable because Gmail API credentials are not configured on the server.',
        });
        return;
      }
      const db = getDb();
      const { rawToken } = await createEmailVerificationToken(db, user.id);
      const result = await sendAccountVerificationEmail(user.email, user.full_name, rawToken);
      if (!result.sent) {
        res.status(502).json({ code: 'EMAIL_SEND_FAILED', error: result.message });
        return;
      }
      res.json({ sent: true, message: result.message });
    } catch (err) {
      next(err);
    }
  }
);

// Request a password reset link. Always returns a generic response to prevent account enumeration.
router.post('/forgot-password', authRateLimit(10, 15 * 60 * 1000), async (req, res, next) => {
  try {
    const parsed = forgotPasswordSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid email address.' });
      return;
    }

    // If no email provider is configured, be honest without ever revealing whether the email exists.
    if (!isGmailConfigured()) {
      res.json({
        ok: true,
        emailSent: false,
        message:
          'Password reset email delivery is currently unavailable because no email provider is configured on the server. Please contact the administrator.',
      });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const db = getDb();
    const userRow = await db.get<UserRow>(
      'SELECT id, email, full_name, is_active FROM users WHERE LOWER(email) = ?',
      [email]
    );
    if (userRow && Number(userRow.is_active) === 1) {
      const { rawToken } = await createPasswordResetToken(db, Number(userRow.id));
      await sendPasswordResetEmail(userRow.email, userRow.full_name, rawToken);
    }

    res.json({
      ok: true,
      emailSent: true,
      message: 'If an account exists for that email address, a password reset link has been sent.',
    });
  } catch (err) {
    next(err);
  }
});

// Complete password reset using a single-use token and revoke all existing sessions
router.post('/reset-password', authRateLimit(10, 15 * 60 * 1000), async (req, res, next) => {
  try {
    const parsed = resetPasswordSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset request.' });
      return;
    }
    const db = getDb();
    const result = await consumePasswordResetToken(db, parsed.data.token, parsed.data.password);
    if (!result.ok) {
      res.status(400).json({
        code: result.reason === 'expired' ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID',
        error:
          result.reason === 'expired'
            ? 'This password reset link has expired. Please request a new one.'
            : 'This password reset link is invalid or has already been used.',
      });
      return;
    }
    clearSessionCookie(res);
    res.json({
      ok: true,
      message:
        'Your password has been updated and all existing sessions have been signed out. Please sign in with your new password.',
    });
  } catch (err) {
    next(err);
  }
});

export default router;
