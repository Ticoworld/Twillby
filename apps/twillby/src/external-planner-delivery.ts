import express from 'express';
import { resolve } from 'node:path';
import { plannerChallenge, plannerRequest, verifyPlannerReturn, type PlannerConfig } from './planner-return.js';

export function externalPlanner(options: {
  assets: string;
  checkout: URL;
  planner: PlannerConfig;
  destination: string;
  amount: string;
  inspectReceipt: (id: string) => Promise<unknown>;
}) {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({
      'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    next();
  });
  app.use(express.json({ limit: '1kb' }));
  app.get('/checkout', (req, res) => {
    const challenge = plannerChallenge();
    res.cookie('__Host-planner', challenge, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 3_600_000 });
    const destination = new URL(options.checkout);
    if(req.query.mode==='sponsored'){
      destination.pathname='/app/sponsored';
      destination.searchParams.set('offerId',options.planner.offerId);
    }
    destination.searchParams.set('planner', challenge);
    destination.searchParams.set('planner_request', plannerRequest(options.planner, challenge));
    return res.redirect(303, destination.href);
  });
  app.post('/api/redeem', async (req, res) => {
    if (req.get('origin') !== options.planner.origin) return res.sendStatus(403);
    const challenge = req.get('cookie')?.split(';').map(cookie => cookie.trim())
      .find(cookie => cookie.startsWith('__Host-planner='))?.slice('__Host-planner='.length);
    const purchase = verifyPlannerReturn(options.planner, req.body?.purchase, challenge);
    if (!purchase) return res.status(403).json({ error: 'Return from your settled Twillby purchase.' });
    let receipt: any;
    try { receipt = await options.inspectReceipt(purchase.unitId); }
    catch { return res.status(503).json({ error: 'The provider could not check this payment. Try your original receipt again.' }); }
    if (receipt?.state !== 'Paid' || receipt.paymentHash !== purchase.paymentHash || receipt.destination !== options.destination || receipt.currency !== 'Fibt' ||
        receipt.amount !== options.amount || receipt.delivery?.resourceId !== options.planner.resourceId ||
        receipt.evidence?.pendingCount !== 0 || typeof receipt.delivery?.markdown !== 'string') {
      return res.status(404).json({ error: 'A settled receipt for this resource is required.' });
    }
    return res.json({ title: receipt.delivery.title, markdown: receipt.delivery.markdown });
  });
  for (const asset of ['index.html', 'planner.js', 'style.css']) {
    app.get(asset === 'index.html' ? '/' : '/' + asset, (_req, res) => res.sendFile(resolve(options.assets, asset)));
  }
  return app;
}
