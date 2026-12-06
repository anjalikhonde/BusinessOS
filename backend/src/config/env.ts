import dotenv from 'dotenv';
import path from 'node:path';
import crypto from 'node:crypto';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });

const generatedDevSecret = crypto.randomBytes(32).toString('hex');

export interface AppConfig {
  nodeEnv: string;
  port: number;
  corsOrigins: string[];
  dataStore: 'sqlite' | 'firestore';
  authMode: 'local' | 'firebase' | 'hybrid';
  sqlitePath: string;
  jwtSecret: string;
  jwtExpiresInSeconds: number;
  firebaseProjectId: string;
  geminiApiKey: string;
  geminiModel: string;
  serviceAuthToken: string;
  whatsappVerifyToken: string;
  whatsappAppSecret: string;
  serveFrontendDist: boolean;
  frontendDistDir: string;
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const port = Number(process.env.PORT || 3001);
  const corsRaw = process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000';
  const corsOrigins = corsRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const firebaseProjectId = process.env.FIREBASE_PROJECT_ID || '';
  const dataStoreEnv = process.env.DATA_STORE?.toLowerCase();
  const dataStore: 'sqlite' | 'firestore' =
    dataStoreEnv === 'firestore' && firebaseProjectId ? 'firestore' : 'sqlite';

  const authModeEnv = process.env.AUTH_MODE?.toLowerCase();
  const authMode: 'local' | 'firebase' | 'hybrid' =
    authModeEnv === 'firebase'
      ? 'firebase'
      : authModeEnv === 'hybrid'
      ? 'hybrid'
      : firebaseProjectId
      ? 'hybrid'
      : 'local';

  const jwtSecret = process.env.JWT_SECRET || (nodeEnv === 'production' ? '' : generatedDevSecret);
  if (nodeEnv === 'production' && !jwtSecret) {
    throw new Error('JWT_SECRET must be set in production');
  }

  return {
    nodeEnv,
    port,
    corsOrigins,
    dataStore,
    authMode,
    sqlitePath:
      process.env.SQLITE_DB_PATH ||
      path.resolve(process.cwd(), 'data', 'businessos.db'),
    jwtSecret,
    jwtExpiresInSeconds: Number(process.env.JWT_EXPIRES_IN_SECONDS || 60 * 60 * 24 * 7),
    firebaseProjectId,
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    serviceAuthToken: process.env.BUSINESSOS_SERVICE_AUTH || '',
    whatsappVerifyToken: process.env.WHATSAPP_VERIFY_TOKEN || '',
    whatsappAppSecret: process.env.META_APP_SECRET || '',
    serveFrontendDist: process.env.SERVE_FRONTEND_DIST === 'true',
    frontendDistDir:
      process.env.FRONTEND_DIST_DIR || path.resolve(process.cwd(), '../../dist'),
  };
}

export const config = loadConfig();
