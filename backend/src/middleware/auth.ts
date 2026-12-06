import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config/env';
import type { DataStore } from '../repositories/interfaces';
import { getFirebaseAdmin } from '../repositories/firestoreClient';
import type { MemberRole } from '../types/domain';
import { AppError } from '../utils/errors';
import { verifyJwt } from '../utils/jwt';

export interface AuthContext {
  userId: string;
  email: string;
  name: string;
  jti?: string;
  exp?: number;
  isService?: boolean;
  isDemo?: boolean;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
    businessRole?: MemberRole;
  }
}

function parseCookieToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === 'bus_session') {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export function extractToken(req: Request): string | null {
  const authHeader = req.header('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return parseCookieToken(req.header('cookie'));
}

function constantTimeMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createRequireAuth(store: DataStore, allowServiceToken = false) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = extractToken(req);
      if (!token) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication required. Please sign in.');
      }

      if (
        allowServiceToken &&
        config.serviceAuthToken &&
        constantTimeMatch(token, config.serviceAuthToken)
      ) {
        req.auth = {
          userId: 'service:n8n',
          email: 'service@businessos.internal',
          name: 'BusinessOS Service',
          isService: true,
        };
        next();
        return;
      }

      if (config.authMode === 'local' || config.authMode === 'hybrid') {
        const jwtPayload = verifyJwt(token);
        if (jwtPayload) {
          const revoked = await store.isTokenRevoked(jwtPayload.jti);
          if (revoked) {
            throw new AppError(401, 'UNAUTHORIZED', 'Session has been signed out. Please sign in again.');
          }
          const user = await store.findUserById(jwtPayload.sub);
          if (!user) {
            throw new AppError(401, 'UNAUTHORIZED', 'User account no longer exists.');
          }
          req.auth = {
            userId: user.id,
            email: user.email,
            name: user.name,
            jti: jwtPayload.jti,
            exp: jwtPayload.exp,
            isDemo: user.isDemo,
          };
          next();
          return;
        }
      }

      if (config.authMode === 'firebase' || config.authMode === 'hybrid') {
        const fbAdmin = getFirebaseAdmin();
        if (fbAdmin) {
          const decoded = await fbAdmin.auth().verifyIdToken(token);
          req.auth = {
            userId: decoded.uid,
            email: decoded.email || `${decoded.uid}@firebase.local`,
            name: decoded.name || 'Business Owner',
          };
          next();
          return;
        }
      }

      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired authentication token.');
    } catch (err) {
      if (err instanceof AppError) {
        next(err);
      } else {
        next(new AppError(401, 'UNAUTHORIZED', 'Authentication verification failed.'));
      }
    }
  };
}

export function createRequireBusinessAccess(
  store: DataStore,
  allowedRoles: MemberRole[] = ['owner', 'manager', 'staff', 'viewer']
) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const businessId = String(req.params.businessId || '');
      if (!businessId) {
        throw new AppError(400, 'VALIDATION_ERROR', 'businessId parameter is required');
      }

      const business = await store.getBusinessById(businessId);
      if (!business) {
        throw new AppError(404, 'NOT_FOUND', 'Business not found');
      }

      if (req.auth?.isService) {
        req.businessRole = 'owner';
        next();
        return;
      }

      if (!req.auth?.userId) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
      }

      const membership = await store.getMembership(businessId, req.auth.userId);
      if (!membership || membership.status !== 'active') {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this business workspace');
      }

      if (!allowedRoles.includes(membership.role)) {
        throw new AppError(403, 'FORBIDDEN', `Role '${membership.role}' is not permitted for this action`);
      }

      req.businessRole = membership.role;
      next();
    } catch (err) {
      next(err);
    }
  };
}
