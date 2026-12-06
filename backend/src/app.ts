import fs from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config/env';
import { requestIdMiddleware } from './middleware/requestId';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import type { DataStore } from './repositories/interfaces';
import { createAuthRouter } from './routes/authRoutes';
import { createBusinessRouter } from './routes/businessRoutes';
import { createInventoryRouter } from './routes/inventoryRoutes';
import { createOrderRouter } from './routes/orderRoutes';
import { createOperationsRouter } from './routes/operationsRoutes';
import { createGymRouter } from './routes/gymRoutes';
import { createAiRouter } from './routes/aiRoutes';
import { createWebhookAndConversationRouter } from './routes/webhookRoutes';

export function createApp(store: DataStore): Express {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (config.corsOrigins.includes('*') || config.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '5mb' }));
  app.use(requestIdMiddleware);

  // Health check
  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      version: '0.1.0',
      store: config.dataStore,
      authMode: config.authMode,
    });
  });

  // API info
  app.get('/api', (_req, res) => {
    res.json({
      success: true,
      message: 'BusinessOS API is running',
      data: {
        name: 'BusinessOS API',
        version: '0.1.0',
        modules: ['dukaan', 'stationery', 'clothing', 'gym'],
      },
    });
  });

  // Mount API routes
  app.use('/api', createAuthRouter(store));
  app.use('/api', createBusinessRouter(store));
  app.use('/api', createWebhookAndConversationRouter(store));
  app.use('/api/businesses/:businessId', createInventoryRouter(store));
  app.use('/api/businesses/:businessId', createOrderRouter(store));
  app.use('/api/businesses/:businessId', createOperationsRouter(store));
  app.use('/api/businesses/:businessId', createGymRouter(store));
  app.use('/api/businesses/:businessId', createAiRouter(store));

  // Optional static frontend serving in production (Cloud Run single-service deployment)
  if (config.serveFrontendDist && fs.existsSync(config.frontendDistDir)) {
    app.use(express.static(config.frontendDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path === '/health') {
        next();
        return;
      }
      res.sendFile(path.join(config.frontendDistDir, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
