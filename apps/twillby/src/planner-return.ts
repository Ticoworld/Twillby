import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const opaque = /^[A-Za-z0-9_-]{43}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const hash = /^0x[0-9a-f]{64}$/;
export const plannerChallenge = () => randomBytes(32).toString('base64url');
export const isPlannerChallenge = (value: unknown): value is string => typeof value === 'string' && opaque.test(value);
export type PlannerConfig = { origin: string; offerId: string; resourceId: string; key: Buffer; diagnostics?: boolean };
export type PlannerPurchase = { challenge: string; unitId: string; paymentHash: string; resourceId: string; offerId: string };

export function plannerConfig(input: PlannerConfig): PlannerConfig {
  const origin = new URL(input.origin);
  if (origin.protocol !== 'https:' || origin.origin !== input.origin || !uuid.test(input.offerId) ||
      !uuid.test(input.resourceId) || input.key.length !== 32 ||
      (input.diagnostics!==undefined && typeof input.diagnostics!=='boolean')) throw Error('Invalid planner return configuration');
  return input;
}

function authenticate(config: PlannerConfig, body: string, purpose: 'return' | 'request') {
  return createHmac('sha256', config.key).update('twillby:planner-' + purpose + ':v1\0').update(body).digest();
}

export function plannerRequest(config: PlannerConfig, challenge: string, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({
    challenge, origin: config.origin, offerId: config.offerId, resourceId: config.resourceId,
    expires: now + 15 * 60_000,
  })).toString('base64url');
  return body + '.' + authenticate(config, body, 'request').toString('base64url');
}

export function verifyPlannerRequest(config: PlannerConfig, token: unknown, challenge: unknown, now = Date.now()) {
  const value = verifiedContext(config, token, challenge, 'request', now, 15 * 60_000);
  if (!value) return undefined;
  return { external_app: { name: config.diagnostics ? 'Webhook Delivery Inspector' : 'Workshop Planner', origin: config.origin }, expires_at: new Date(value.expires).toISOString() };
}

export function plannerReturn(config: PlannerConfig, purchase: PlannerPurchase, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ ...purchase, origin: config.origin, expires: now + 90_000 })).toString('base64url');
  return new URL('/#purchase=' + body + '.' + authenticate(config, body, 'return').toString('base64url'), config.origin).href;
}

function verifiedContext(config: PlannerConfig, token: unknown, challenge: unknown, purpose: 'return' | 'request', now: number, lifetime: number) {
  if (typeof token !== 'string' || token.length > 1024 || !isPlannerChallenge(challenge)) return;
  const [body, signature, extra] = token.split('.');
  if (extra !== undefined || !/^[A-Za-z0-9_-]+$/.test(body) || !opaque.test(signature ?? '')) return;
  const proof = Buffer.from(signature, 'base64url');
  if (proof.length !== 32 || !timingSafeEqual(authenticate(config, body, purpose), proof)) return;
  const value = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (value.origin !== config.origin || value.challenge !== challenge || value.offerId !== config.offerId ||
      value.resourceId !== config.resourceId ||
      !Number.isSafeInteger(value.expires) || value.expires <= now || value.expires > now + lifetime) return;
  return value;
}

export function verifyPlannerReturn(config: PlannerConfig, token: unknown, challenge: unknown, now = Date.now()): PlannerPurchase | undefined {
  const value = verifiedContext(config, token, challenge, 'return', now, 90_000);
  if (!value || !uuid.test(value.unitId) || !hash.test(value.paymentHash)) return undefined;
  return value;
}
