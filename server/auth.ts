import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AuthUser, UserRole } from '../shared/types.ts';
import { hasOtpAuthMethod, supabaseAdmin } from './supabase.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  accessToken?: string;
  isPortalSession?: boolean;
}

// Ephemeral HMAC key fallback when SESSION_SECRET is unset (never hardcoded)
const PORTAL_TOKEN_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const PORTAL_TOKEN_PREFIX = 'ssportal.';
const PORTAL_TTL_MS = 12 * 60 * 60 * 1000;

interface PortalTokenPayload {
  kind: 'portal';
  role: 'faculty' | 'student';
  name: string;
  iat: number;
  exp: number;
}

export function createPortalToken(role: 'faculty' | 'student', name: string): string {
  const now = Date.now();
  const payload: PortalTokenPayload = {
    kind: 'portal',
    role,
    name,
    iat: now,
    exp: now + PORTAL_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', PORTAL_TOKEN_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${PORTAL_TOKEN_PREFIX}${encoded}.${sig}`;
}

export function verifyPortalToken(token: string): PortalTokenPayload | null {
  if (!token.startsWith(PORTAL_TOKEN_PREFIX)) return null;
  const rest = token.slice(PORTAL_TOKEN_PREFIX.length);
  const parts = rest.split('.');
  if (parts.length !== 2) return null;

  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', PORTAL_TOKEN_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(providedSig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as PortalTokenPayload;
    if (
      parsed.kind !== 'portal' ||
      (parsed.role !== 'faculty' && parsed.role !== 'student') ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    return token || null;
  }
  return null;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const portalPayload = verifyPortalToken(token);
  if (portalPayload) {
    req.isPortalSession = true;
    req.authUser = {
      id: `portal-${portalPayload.role}`,
      name: portalPayload.name,
      email: '',
      role: portalPayload.role,
    };
    next();
    return;
  }

  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
  if (userErr || !userData?.user) {
    res.status(401).json({ error: 'Invalid or expired session.' });
    return;
  }

  const supaUser = userData.user;
  const { data: profile, error: profErr } = await supabaseAdmin
    .from('profiles')
    .select('id, full_name, email, role')
    .eq('id', supaUser.id)
    .maybeSingle();

  if (profErr) {
    res.status(500).json({ error: 'Failed to load user profile.' });
    return;
  }

  if (!profile) {
    res.status(403).json({
      error: 'Account profile is not initialized. Please complete verification.',
    });
    return;
  }

  req.isPortalSession = false;
  req.accessToken = token;
  req.authUser = {
    id: profile.id,
    name: profile.full_name || supaUser.email || 'SpaceSlot User',
    email: profile.email || supaUser.email || '',
    role: profile.role as UserRole,
  };
  next();
}

export function requireRole(allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({
        error: `Access denied. Requires role: ${allowedRoles.join(' or ')}.`,
      });
      return;
    }
    // Admin routes require a genuine OTP-verified Supabase Admin JWT (never a portal token)
    if (allowedRoles.length === 1 && allowedRoles[0] === 'admin') {
      if (req.isPortalSession || !req.accessToken || !hasOtpAuthMethod(req.accessToken)) {
        res.status(403).json({
          error: 'Admin operations require an OTP-verified Supabase Admin session.',
        });
        return;
      }
    }
    next();
  };
}
