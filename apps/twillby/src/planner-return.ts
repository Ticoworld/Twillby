import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const opaque = /^[A-Za-z0-9_-]{43}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const hash = /^0x[0-9a-f]{64}$/;
export const plannerChallenge = () => randomBytes(32).toString('base64url');
export const isPlannerChallenge = (value: unknown): value is string => typeof value === 'string' && opaque.test(value);
export type PlannerConfig = { origin: string; offerId: string; resourceId: string; key: Buffer };
export type PlannerPurchase = { challenge: string; unitId: string; paymentHash: string; resourceId: string; offerId: string };

export function plannerConfig(input: { origin: string; offerId: string; resourceId: string; key: Buffer }): PlannerConfig {
  const origin = new URL(input.origin);
  if (origin.protocol !== 'https:' || origin.origin !== input.origin || !uuid.test(input.offerId) ||
      !uuid.test(input.resourceId) || input.key.length !== 32) throw Error('Invalid planner return configuration');
  return input;
}

function authenticate(config: PlannerConfig, body: string) {
  return createHmac('sha256', config.key).update('twillby:planner-return:v1\0').update(body).digest();
}

export function plannerReturn(config: PlannerConfig, purchase: PlannerPurchase, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ ...purchase, origin: config.origin, expires: now + 90_000 })).toString('base64url');
  return new URL('/#purchase=' + body + '.' + authenticate(config, body).toString('base64url'), config.origin).href;
}

export function verifyPlannerReturn(config: PlannerConfig, token: unknown, challenge: unknown, now = Date.now()): PlannerPurchase | undefined {
  if (typeof token !== 'string' || token.length > 1024 || !isPlannerChallenge(challenge)) return;
  const [body, signature, extra] = token.split('.');
  if (extra !== undefined || !/^[A-Za-z0-9_-]+$/.test(body) || !opaque.test(signature ?? '')) return;
  const proof = Buffer.from(signature, 'base64url');
  if (!timingSafeEqual(authenticate(config, body), proof)) return;
  const value = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (value.origin !== config.origin || value.challenge !== challenge || value.offerId !== config.offerId ||
      value.resourceId !== config.resourceId || !uuid.test(value.unitId) || !hash.test(value.paymentHash) ||
      !Number.isSafeInteger(value.expires) || value.expires <= now || value.expires > now + 90_000) return;
  return value;
}
