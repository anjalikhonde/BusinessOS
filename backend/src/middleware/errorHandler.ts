import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/errors';
import { config } from '../config/env';

export function notFoundHandler(req: Request, res: Response): void {
  const requestId = req.requestId || 'unknown';
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.originalUrl} not found`,
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found`,
      requestId,
    },
  });
}

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = req.requestId || 'unknown';

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      error: {
        code: err.code,
        message: err.message,
        requestId,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  console.error(
    JSON.stringify({
      level: 'error',
      requestId,
      message: err.message,
      stack: config.nodeEnv === 'production' ? undefined : err.stack,
    })
  );

  const safeMessage =
    config.nodeEnv === 'production'
      ? 'An internal server error occurred'
      : err.message || 'Internal server error';

  res.status(500).json({
    success: false,
    message: safeMessage,
    error: {
      code: 'INTERNAL_ERROR',
      message: safeMessage,
      requestId,
    },
  });
}
