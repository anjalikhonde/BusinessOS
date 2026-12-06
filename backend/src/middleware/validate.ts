import type { NextFunction, Request, Response } from 'express';
import { ZodSchema } from 'zod';
import { AppError } from '../utils/errors';

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      }));
      next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          issues[0]?.message || 'Invalid request payload',
          issues
        )
      );
      return;
    }
    req.body = parsed.data;
    next();
  };
}
