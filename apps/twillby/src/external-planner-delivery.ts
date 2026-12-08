import express from 'express';
import { resolve } from 'node:path';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function externalPlanner(options: {
  assets: string;
  resourceId: string;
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
  app.post('/api/redeem', async (req, res) => {
    const match = /^twillby-(.+)\.md$/.exec(String(req.body?.filename ?? ''));
    const id = match?.[1];
    if (!id || !uuid.test(id)) return res.status(400).json({ error: 'Choose your Twillby receipt download.' });
    let receipt: any;
    try { receipt = await options.inspectReceipt(id); }
    catch { return res.status(503).json({ error: 'The provider could not check this payment. Try your original receipt again.' }); }
    if (receipt?.state !== 'Paid' || receipt.destination !== options.destination || receipt.currency !== 'Fibt' ||
        receipt.amount !== options.amount || receipt.delivery?.resourceId !== options.resourceId ||
        receipt.evidence?.pendingCount !== 0 || typeof receipt.delivery?.markdown !== 'string') {
      return res.status(404).json({ error: 'A settled receipt for this planning kit is required.' });
    }
    return res.json({ title: receipt.delivery.title, markdown: receipt.delivery.markdown });
  });
  for (const asset of ['index.html', 'planner.js', 'style.css']) {
    app.get(asset === 'index.html' ? '/' : '/' + asset, (_req, res) => res.sendFile(resolve(options.assets, asset)));
  }
  return app;
}
