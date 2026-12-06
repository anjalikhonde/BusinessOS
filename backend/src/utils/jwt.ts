import crypto from 'node:crypto';
import { config } from '../config/env';

export interface JwtPayload {
  sub: string;
  email: string;
  name: string;
  jti: string;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const pad = input.length % 4 === 0 ? '' : '='.repeat(4 - (input.length % 4));
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/') + pad;
  return Buffer.from(b64, 'base64').toString('utf8');
}

export function signJwt(claims: { sub: string; email: string; name: string }): {
  token: string;
  payload: JwtPayload;
} {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: JwtPayload = {
    sub: claims.sub,
    email: claims.email,
    name: claims.name,
    jti: crypto.randomUUID(),
    iat: nowSec,
    exp: nowSec + config.jwtExpiresInSeconds,
  };

  const headerEncoded = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadEncoded = base64UrlEncode(JSON.stringify(payload));
  const data = `${headerEncoded}.${payloadEncoded}`;
  const sig = crypto
    .createHmac('sha256', config.jwtSecret)
    .update(data)
    .digest();
  const sigEncoded = base64UrlEncode(sig);

  return {
    token: `${data}.${sigEncoded}`,
    payload,
  };
}

export function verifyJwt(token: string): JwtPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerEncoded, payloadEncoded, sigEncoded] = parts;
  const data = `${headerEncoded}.${payloadEncoded}`;

  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', config.jwtSecret).update(data).digest()
  );

  const a = Buffer.from(sigEncoded);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(payloadEncoded)) as JwtPayload;
    if (!payload.sub || !payload.jti || typeof payload.exp !== 'number') {
      return null;
    }
    if (payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
