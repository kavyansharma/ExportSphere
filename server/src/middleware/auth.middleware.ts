import type { NextFunction, Request, Response } from 'express';
import { getDb } from '../db/index.js';
import { extractSessionToken, findSessionUser } from '../services/auth.service.js';
import type { AuthUser, UserRole } from '../types.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

// Reads the session cookie on every incoming request.
// If the cookie matches a valid, active session in the database, req.user is populated.
export async function attachUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractSessionToken(req);
    if (token) {
      const db = getDb();
      const user = await findSessionUser(db, token);
      if (user) {
        req.user = user;
      }
    }
    next();
  } catch (err) {
    next(err);
  }
}

// Blocks unauthenticated visitors with HTTP 401.
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({
      code: 'UNAUTHENTICATED',
      error: 'Authentication required. Please sign in to continue.',
    });
    return;
  }
  next();
}

// Blocks visitors who are not logged in (401) or whose role is not allowed (403).
// Example: requireRole('EXPORTER') keeps Buyer accounts out of exporter-only CRM routes.
export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        code: 'UNAUTHENTICATED',
        error: 'Authentication required. Please sign in to continue.',
      });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        code: 'FORBIDDEN_ROLE',
        error: `Access denied. This resource requires ${roles.join(' or ')} role.`,
        requiredRoles: roles,
        currentRole: req.user.role,
      });
      return;
    }
    next();
  };
}

// Lightweight in-memory rate-limit buckets (for multi-instance production, back with Redis/DB)
const buckets = new Map<string, { count: number; resetAt: number }>();

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of buckets.entries()) {
    if (v.resetAt <= now) buckets.delete(k);
  }
}, 10 * 60 * 1000);
cleanupTimer.unref();

export function resetRateLimitBuckets(): void {
  buckets.clear();
}

function consumeBucket(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; retrySec: number } {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: Math.max(0, maxRequests - 1), retrySec: 0 };
  }
  if (entry.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retrySec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  entry.count += 1;
  return { allowed: true, remaining: Math.max(0, maxRequests - entry.count), retrySec: 0 };
}

function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function authRateLimit(maxRequests = 40, windowMs = 15 * 60 * 1000) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const check = consumeBucket(`ip:auth:${req.path}:${getClientIp(req)}`, maxRequests, windowMs);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(check.remaining));
    if (!check.allowed) {
      res.setHeader('Retry-After', String(check.retrySec));
      res.status(429).json({
        code: 'RATE_LIMITED',
        error: 'Too many authentication attempts. Please wait a few minutes and try again.',
      });
      return;
    }
    next();
  };
}

/**
 * Enforces BOTH per-user and per-IP rate limits on sensitive or paid external endpoints.
 */
export function combinedRateLimit(
  bucketName: string,
  opts: { userMax: number; ipMax: number; windowMs: number }
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    const ipCheck = consumeBucket(`ip:${bucketName}:${ip}`, opts.ipMax, opts.windowMs);
    if (!ipCheck.allowed) {
      res.setHeader('X-RateLimit-Limit', String(opts.ipMax));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('Retry-After', String(ipCheck.retrySec));
      res.status(429).json({
        code: 'RATE_LIMITED',
        scope: 'ip',
        error: `IP rate limit reached for ${bucketName}. Please retry in ${Math.ceil(ipCheck.retrySec / 60)} minute(s).`,
      });
      return;
    }

    const uid = req.user?.id ?? ip;
    const userCheck = consumeBucket(`u:${bucketName}:${uid}`, opts.userMax, opts.windowMs);
    res.setHeader('X-RateLimit-Limit', String(opts.userMax));
    res.setHeader('X-RateLimit-Remaining', String(userCheck.remaining));
    if (!userCheck.allowed) {
      res.setHeader('Retry-After', String(userCheck.retrySec));
      res.status(429).json({
        code: 'RATE_LIMITED',
        scope: 'user',
        error: `Account rate limit reached for ${bucketName}. Please retry in ${Math.ceil(userCheck.retrySec / 60)} minute(s).`,
      });
      return;
    }

    next();
  };
}
