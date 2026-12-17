import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { betterAuth } from 'better-auth';
import type { Pool } from 'pg';

const SCRYPT_COST = 1 << 15;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLELISM = 1;
const SCRYPT_KEY_BYTES = 64;
const SCRYPT_MAX_MEMORY = 128 * 1024 * 1024;

function deriveKey(password: string, salt: Buffer, keyBytes: number, cost: number, blockSize: number, parallelism: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyBytes, { N: cost, r: blockSize, p: parallelism, maxmem: SCRYPT_MAX_MEMORY }, (error, key) => {
      if (error) reject(error);
      else resolve(key as Buffer);
    });
  });
}

function decodeHash(value: string): { salt: Buffer; digest: Buffer; cost: number; blockSize: number; parallelism: number; keyBytes: number } | null {
  const parts = value.split('$');
  if (parts.length === 8 && parts[1] === 'v1') {
    const [, , cost, blockSize, parallelism, keyBytes, saltHex, digestHex] = parts;
    if (![cost, blockSize, parallelism, keyBytes].every((part) => /^\d+$/.test(part))) return null;
    const salt = Buffer.from(saltHex, 'hex');
    const digest = Buffer.from(digestHex, 'hex');
    const parsed = { cost: Number(cost), blockSize: Number(blockSize), parallelism: Number(parallelism), keyBytes: Number(keyBytes), salt, digest };
    if (!salt.length || digest.length !== parsed.keyBytes || parsed.cost < 1 << 14 || parsed.cost > 1 << 18 || parsed.blockSize < 1 || parsed.blockSize > 16 || parsed.parallelism < 1 || parsed.parallelism > 4 || parsed.keyBytes !== SCRYPT_KEY_BYTES) return null;
    return parsed;
  }

  // Credentials created by the initial local application used Node's default scrypt parameters.
  if (parts.length === 1 && value.includes(':')) {
    const [saltHex, digestHex, ...rest] = value.split(':');
    if (rest.length || !/^[0-9a-f]{32}$/i.test(saltHex) || !/^[0-9a-f]{128}$/i.test(digestHex)) return null;
    return { salt: Buffer.from(saltHex, 'hex'), digest: Buffer.from(digestHex, 'hex'), cost: 1 << 14, blockSize: 8, parallelism: 1, keyBytes: SCRYPT_KEY_BYTES };
  }
  return null;
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const digest = await deriveKey(password, salt, SCRYPT_KEY_BYTES, SCRYPT_COST, SCRYPT_BLOCK_SIZE, SCRYPT_PARALLELISM);
  return `$v1$${SCRYPT_COST}$${SCRYPT_BLOCK_SIZE}$${SCRYPT_PARALLELISM}$${SCRYPT_KEY_BYTES}$${salt.toString('hex')}$${digest.toString('hex')}`;
}

async function verifyPassword({ password, hash }: { password: string; hash: string }): Promise<boolean> {
  const decoded = decodeHash(hash);
  if (!decoded) return false;
  try {
    const actual = await deriveKey(password, decoded.salt, decoded.keyBytes, decoded.cost, decoded.blockSize, decoded.parallelism);
    return actual.length === decoded.digest.length && timingSafeEqual(actual, decoded.digest);
  } catch {
    return false;
  }
}

export function createAuth(pool: Pool) {
  const baseURL = process.env.BETTER_AUTH_URL || process.env.TWILLBY_ORIGIN;
  const secret = process.env.BETTER_AUTH_SECRET;
  const disableRateLimitForRepeatedLocalTests = process.env.NODE_ENV === 'test' && process.env.TWILLBY_TEST_DATABASE === '1' && process.env.TWILLBY_TEST_DISABLE_AUTH_RATE_LIMIT === '1';
  if (!baseURL) throw new Error('BETTER_AUTH_URL or TWILLBY_ORIGIN is required');
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error('BETTER_AUTH_SECRET must contain at least 32 bytes');
  const origin = new URL(baseURL).origin;

  return betterAuth({
    appName: 'Twillby',
    baseURL: origin,
    basePath: '/api/auth',
    secret,
    database: pool,
    trustedOrigins: [origin],
    advanced: {
      crossSubDomainCookies: { enabled: false },
      database: { generateId: () => randomUUID() },
      ipAddress: { ipAddressHeaders: process.env.TWILLBY_PUBLIC_ACCESS==='explicit-testnet-only'?['x-twillby-client-ip']:[] },
    },
    user: {
      modelName: 'users',
      fields: {
        name: 'display_name',
        emailVerified: 'email_verified',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
      },
    },
    session: {
      modelName: 'auth_sessions',
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      fields: {
        userId: 'user_id',
        expiresAt: 'expires_at',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        ipAddress: 'ip_address',
        userAgent: 'user_agent',
      },
    },
    account: {
      modelName: 'auth_accounts',
      fields: {
        accountId: 'account_id',
        providerId: 'provider_id',
        userId: 'user_id',
        accessToken: 'access_token',
        refreshToken: 'refresh_token',
        idToken: 'id_token',
        accessTokenExpiresAt: 'access_token_expires_at',
        refreshTokenExpiresAt: 'refresh_token_expires_at',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
      },
    },
    verification: {
      modelName: 'auth_verifications',
      fields: {
        expiresAt: 'expires_at',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
      },
    },
    rateLimit: {
      enabled: !disableRateLimitForRepeatedLocalTests,
      storage: 'database',
      modelName: 'auth_rate_limits',
      fields: { lastRequest: 'last_request' },
      window: 60,
      max: 120,
      customRules: {
        '/sign-up/email': { window: 60 * 60, max: 10 },
        '/sign-in/email': { window: 60, max: 5 },
        '/request-password-reset': { window: 60 * 60, max: 3 },
        '/reset-password': { window: 60, max: 5 },
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      maxPasswordLength: 200,
      requireEmailVerification: false,
      // No email is sent. The request is stored by Better Auth and the operator console shows a one-time link to hand over.
      sendResetPassword: async () => {},
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      password: { hash: hashPassword, verify: verifyPassword },
    },
  });
}
