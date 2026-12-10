import { readFileSync } from 'node:fs';
import { externalPlanner } from './external-planner-delivery.js';
import pg from 'pg';
import { fiberRpc } from './native-treasury.js';
import { isUnresolvedFiberTlc } from './fiber-tlc-state.js';
import { plannerConfig } from './planner-return.js';

const configPath = process.env.TWILLBY_EXTERNAL_PLANNER_CONFIG;
if (!configPath) throw Error('Explicit external planner configuration required');
const config = JSON.parse(readFileSync(configPath, 'utf8'));
const planner = plannerConfig({ origin: config.origin, offerId: config.offerId, resourceId: config.resourceId, diagnostics: config.diagnostics,
  key: Buffer.from(readFileSync(config.keyFile, 'utf8').trim(), 'base64') });
const checkout = new URL(config.checkout);
if (checkout.origin !== 'https://twillby.getmatterkeep.com' || !checkout.pathname.endsWith('/services/' + planner.offerId) ||
    checkout.search || checkout.hash) throw Error('Invalid Twillby checkout destination');
if (config.rpc !== 'http://127.0.0.1:18515' || config.port !== 18948) {
  throw Error('Expected the private Pudge provider and dedicated planner port');
}
const pool = new pg.Pool({ host: '127.0.0.1', port: 55433, database: 'twillby_pudge_provider_test',
  user: 'twillby_planner_reader', password: readFileSync(config.databasePasswordFile, 'utf8').trim() });
const rpc = fiberRpc(config.rpc, readFileSync(config.observerFile, 'utf8').trim());
const node = await rpc('node_info', []);
if (node.chain_hash !== '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606' ||
    node.pubkey.replace(/^0x/, '') !== config.destination) throw Error('Wrong provider settlement identity');
externalPlanner({
  planner, checkout, assets: config.assets, destination: config.destination, amount: config.amount,
  async inspectReceipt(id) {
    const { rows: [unit] } = await pool.query(
      'SELECT * FROM external_planner_receipts WHERE id=$1 AND resource_id=$2', [id, config.resourceId],
    );
    if (!unit) return undefined;
    const native = await rpc('get_invoice', [{ payment_hash: unit.payment_hash }]);
    const invoice = native?.invoice;
    if (invoice?.data?.payment_hash !== unit.payment_hash || String(BigInt(invoice.amount)) !== unit.amount ||
        invoice.currency !== 'Fibt' || !invoice.signature) throw Error('Provider invoice mismatch');
    const channels: { channels: { pending_tlcs?: { payment_hash: string; status: unknown }[] }[] } =
      await rpc('list_channels', [{ only_pending: false }]);
    const pendingCount = channels.channels.flatMap(channel => channel.pending_tlcs ?? [])
      .filter(tlc => tlc.payment_hash === unit.payment_hash && isUnresolvedFiberTlc(tlc)).length;
    return { state: native.status, paymentHash: unit.payment_hash, destination: config.destination, currency: invoice.currency,
      amount: unit.amount, delivery: unit.delivery, evidence: { pendingCount } };
  },
}).listen(config.port, '127.0.0.1', () => console.log('External workshop planner listening'));
