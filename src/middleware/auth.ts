import { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { DecodedIdToken } from 'firebase-admin/auth';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  effectiveUserId?: string;
}

const SAFE_GUEST_SCOPES = new Set(['current_farmer', 'guest_demo', 'local_user']);

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing Firebase ID token' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length > 8192) {
    return res.status(401).json({ error: 'Unauthorized: Malformed token' });
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    if (!decodedToken?.uid) {
      return res.status(401).json({ error: 'Unauthorized: Invalid token claims' });
    }
    req.user = decodedToken;
    req.effectiveUserId = decodedToken.uid;
    next();
  } catch (error) {
    console.warn('Error verifying Firebase ID token:', (error as Error)?.message || error);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired Firebase token' });
  }
};

/**
 * Resolves the caller's scoped Care Planner identity securely:
 * - If Authorization Bearer token is present, strictly verifies it with Firebase Admin SDK and binds to decoded.uid.
 * - Without a Bearer token, only permits isolated guest demo workspaces ('current_farmer' / 'guest_demo' / 'local_user')
 *   and rejects attempts to spoof another user's Firebase UID via headers/query/body.
 */
export const resolveCareScope = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    try {
      const decodedToken = await adminAuth.verifyIdToken(token);
      if (!decodedToken?.uid) {
        return res.status(401).json({ error: 'Unauthorized: Invalid token claims' });
      }
      req.user = decodedToken;
      req.effectiveUserId = decodedToken.uid;
      return next();
    } catch {
      return res.status(401).json({ error: 'Unauthorized: Invalid or expired Firebase token' });
    }
  }

  const requestedScope =
    (typeof req.headers['x-user-id'] === 'string' && req.headers['x-user-id'].trim()) ||
    (typeof req.query.userId === 'string' && req.query.userId.trim()) ||
    (typeof req.body?.userId === 'string' && req.body.userId.trim()) ||
    'current_farmer';

  if (!SAFE_GUEST_SCOPES.has(requestedScope)) {
    return res.status(401).json({
      error: 'Authentication required to access personal care planner records.',
    });
  }

  req.effectiveUserId = requestedScope;
  return next();
};
