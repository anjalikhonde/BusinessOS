import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { config } from '../config/env';
import { DEMO_USER_EMAIL } from '../db/seed';
import { createRequireAuth, extractToken } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import { validateBody } from '../middleware/validate';
import type { DataStore } from '../repositories/interfaces';
import type { SafeUser, UserRecord } from '../types/domain';
import { AppError } from '../utils/errors';
import { signJwt, verifyJwt } from '../utils/jwt';
import { hashPassword, verifyPassword } from '../utils/password';

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Valid email address is required'),
  phone: z.string().trim().max(25).optional().default(''),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(1, 'Password is required'),
});

function toSafeUser(user: UserRecord): SafeUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    isDemo: user.isDemo,
    createdAt: user.createdAt,
  };
}

function setSessionCookie(res: Response, token: string): void {
  res.cookie('bus_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.nodeEnv === 'production',
    maxAge: config.jwtExpiresInSeconds * 1000,
    path: '/',
  });
}

export function createAuthRouter(store: DataStore): Router {
  const router = Router();
  const requireAuth = createRequireAuth(store, false);
  const authLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });

  router.post(
    '/auth/register',
    authLimiter,
    validateBody(registerSchema),
    async (req: Request, res: Response, next) => {
      try {
        const { name, email, phone, password } = req.body as z.infer<typeof registerSchema>;
        const existing = await store.findUserByEmail(email);
        if (existing) {
          throw new AppError(409, 'CONFLICT', 'An account with this email already exists');
        }

        const user = await store.createUser({
          id: `usr-${crypto.randomUUID().slice(0, 12)}`,
          email: email.toLowerCase(),
          name,
          phone,
          passwordHash: hashPassword(password),
          isDemo: false,
        });

        const { token } = signJwt({ sub: user.id, email: user.email, name: user.name });
        setSessionCookie(res, token);

        res.status(201).json({
          success: true,
          message: 'Account registered successfully',
          data: {
            token,
            user: toSafeUser(user),
            businesses: [],
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/auth/login',
    authLimiter,
    validateBody(loginSchema),
    async (req: Request, res: Response, next) => {
      try {
        const { email, password } = req.body as z.infer<typeof loginSchema>;
        const user = await store.findUserByEmail(email);
        if (!user || !verifyPassword(password, user.passwordHash)) {
          throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password');
        }

        const { token } = signJwt({ sub: user.id, email: user.email, name: user.name });
        setSessionCookie(res, token);
        const businesses = await store.listBusinessesForUser(user.id);

        res.json({
          success: true,
          message: 'Signed in successfully',
          data: {
            token,
            user: toSafeUser(user),
            businesses: businesses.map((b) => ({ ...b.business, role: b.role })),
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/auth/demo', authLimiter, async (_req: Request, res: Response, next) => {
    try {
      const demoUser = await store.findUserByEmail(DEMO_USER_EMAIL);
      if (!demoUser) {
        throw new AppError(500, 'INTERNAL_ERROR', 'Demo workspace account is not initialized');
      }

      const { token } = signJwt({
        sub: demoUser.id,
        email: demoUser.email,
        name: demoUser.name,
      });
      setSessionCookie(res, token);
      const businesses = await store.listBusinessesForUser(demoUser.id);

      res.json({
        success: true,
        message: 'Signed in to BusinessOS Demo Workspace',
        data: {
          token,
          user: toSafeUser(demoUser),
          businesses: businesses.map((b) => ({ ...b.business, role: b.role })),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/logout', async (req: Request, res: Response, next) => {
    try {
      const token = extractToken(req);
      if (token) {
        const payload = verifyJwt(token);
        if (payload) {
          await store.revokeToken(
            payload.jti,
            new Date(payload.exp * 1000).toISOString()
          );
        }
      }
      res.clearCookie('bus_session', { path: '/' });
      res.json({
        success: true,
        message: 'Signed out successfully',
        data: {},
      });
    } catch (err) {
      next(err);
    }
  });

  const handleMe = async (req: Request, res: Response, next: (err?: unknown) => void) => {
    try {
      const userId = req.auth?.userId;
      if (!userId) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
      }
      const user = await store.findUserById(userId);
      const businesses = await store.listBusinessesForUser(userId);
      res.json({
        success: true,
        message: 'Current user fetched',
        data: {
          user: user
            ? toSafeUser(user)
            : {
                id: userId,
                email: req.auth?.email || '',
                name: req.auth?.name || 'Owner',
                phone: '',
                isDemo: false,
                createdAt: new Date().toISOString(),
              },
          businesses: businesses.map((b) => ({ ...b.business, role: b.role })),
        },
      });
    } catch (err) {
      next(err);
    }
  };

  router.get('/auth/me', requireAuth, handleMe);
  router.get('/me', requireAuth, handleMe);

  return router;
}
