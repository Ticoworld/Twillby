import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {readFileSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:https';
import {resolve} from 'node:path';
import {test} from 'node:test';
import express from 'express';
import {chromium} from 'playwright-core';
import {referenceApp} from '../../../examples/sponsor-relay/server.mjs';
import {defineMilestone, activationMetrics} from '../build/activation-outcomes.js';
import {commerceRoutes} from '../build/commerce-routes.js';
import {startCommerceWorker,tickCommerce} from '../build/commerce-worker.js';
import {createSponsorIntegration, issueSponsoredSession, recordSponsorMilestone, sponsorHandoff} from '../build/customer-activation.js';
import {NativeFiberTreasury} from '../build/native-treasury.js';
import {udtSettlementAsset} from '../build/settlement-assets.js';
import {sponsoredSessionRoutes} from '../build/sponsored-session-routes.js';
import {commerceFixture} from './commerce-fixture.mjs';

const enabled = process.env.TWILLBY_WO014A_BROWSER === '1';
const loopback = '127.0.0.1';
const devnetGenesis = '0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19';
const devnetChannelId = '0xb785449b7fea02c23653a39f41aa24ba16c511c0b3e99f9a0e99e64bfa7e2f38';
const pudge = process.env.TWILLBY_WO014A_BROWSER_NETWORK === 'pudge-testnet';
const cancellationOnly = process.env.TWILLBY_WO014A_BROWSER_CANCELLATION_ONLY === '1';
const settlementOnly = process.env.TWILLBY_WO014A_BROWSER_SETTLEMENT_ONLY === '1';
assert.ok(!(cancellationOnly&&settlementOnly),'Choose one qualification branch');
const rate = pudge ? '1000000' : '100000';
const network = pudge ? 'pudge-testnet' : 'isolated-devnet';
const pudgeGenesis = '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606';
const pudgeChannelId = '0x9ad48a9f1c4ba15b8ee88777878b7b81fcbe7f8462a798de435047f6d20149c8';
const pudgePayer = '02b15b93d9ec285570b44d7e6bcbc14ffddd2c031a338e2c3b1b4702c0f426e309';
const pudgeReceiver = '03b05203079ae59e8ae8ca40132fc82bccc1a9a0ba19d5e78da2bb28bc38d146b7';
const susd = 'udt:e4dde18b9750f39605ec090305755de1ed087bec62c746c1277f573a83e545c0';
const accessCode = () => randomBytes(32).toString('base64url');
const patch = JSON.stringify({
  inventoryKey: ['shop', 'warehouse', 'sku'],
  receiptKey: ['shop', 'warehouse', 'id'],
  eventTypes: ['inventory.snapshot'],
  revision: 'increasing',
});
const delivery = {
  acceptsOutcomeTerms: true,
  summary: 'Delivery IDs and stock records were combined across warehouses. Catalog messages also overwrote inventory.',
  strengths: 'The incident trace includes concrete event identifiers and stock revisions.',
  actions: 'Apply this consumer configuration. Replay with older revisions, repeated receipts, and the same delivery ID at another warehouse.\n\n' + patch,
  criteria: [
    {requirement: 'Actionable steps', met: true, note: 'Apply the warehouse-aware configuration.'},
    {requirement: 'Verification plan', met: true, note: 'Replay the baseline, reordered events and retries.'},
  ],
};

const rpc = (port, credential) => async (method, params) => {
  const reply = await fetch('http://' + loopback + ':' + port, {
    method: 'POST',
    headers: {'content-type': 'application/json', ...(credential ? {authorization:'Bearer '+credential} : {})},
    body: JSON.stringify({jsonrpc: '2.0', id: 1, method, params}),
    signal: AbortSignal.timeout(10000),
  });
  const value = await reply.json();
  assert.ok(reply.ok && !value.error, value.error?.message ?? method);
  return value.result;
};

async function nativeRoute() {
  assert.equal(process.env.TWILLBY_TEST_DATABASE, '1');
  assert.equal(process.env.PGHOST, loopback);
  assert.equal(process.env.PGPORT, '55449');
  assert.equal(process.env.PGDATABASE, pudge ? 'twillby_cutover_review_test' : 'twillby_activation_test');
  const genesis = pudge ? pudgeGenesis : devnetGenesis;
  const channelId = pudge ? pudgeChannelId : devnetChannelId;
  if (!pudge) assert.equal(await rpc(19441)('get_block_hash', ['0x0']), genesis);
  const credential = role => { const file = process.env['TWILLBY_WO014A_PUDGE_'+role+'_CREDENTIAL_FILE']; return file && readFileSync(file,'utf8').trim(); };
  const payerRpc = pudge ? rpc(19594,credential('PAYER')) : rpc(19443);
  const providerRpc = pudge ? rpc(19595,credential('PROVIDER')) : rpc(19444);
  const [{channels}, peer, payer] = await Promise.all([
    payerRpc('list_channels', [{only_pending:false}]),
    providerRpc('node_info', []),
    payerRpc('node_info', []),
  ]);
  const channel = channels.find(item => item.channel_id === channelId);
  assert.ok(channel,'Pinned isolated qualification channel is unavailable');
  const destination = channel.pubkey.replace(/^0x/, '');
  if (peer.node_id) assert.equal(peer.node_id.replace(/^0x/, ''), destination);
  const payerKey = (payer.node_id ?? payer.pubkey)?.replace(/^0x/,'');
  if (pudge) {
    assert.equal(payerKey,pudgePayer);
    assert.equal(destination,pudgeReceiver);
    assert.equal(channel.channel_outpoint,'0x71a548e705d626980fda545d9ace8445f15975b1cab156b66114d0215a43034d00000000');
  }
  const asset = pudge ? udtSettlementAsset(genesis,channel.funding_udt_type_script) : undefined;
  if (pudge) assert.equal(asset.id,susd);
  const treasury = new NativeFiberTreasury(payerRpc, channelId, destination, async () => '0', pudge ? 'Fibt' : 'Fibd',asset);
  assert.ok(BigInt((await treasury.capacity()).available)>=BigInt(rate)*2n);
  return {destination, treasury, payerRpc, providerRpc, genesis, channelId, asset, payerKey};
}

async function localHttps(tls, handler) {
  const server = createServer(tls, handler).listen(0, loopback);
  await once(server,'listening');
  return {server, origin:'https://' + loopback + ':' + server.address().port};
}
async function closeServer(server) {
  server?.closeAllConnections();
  if (server?.listening) await new Promise(resolveClose => server.close(resolveClose));
}
async function getJson(context, url) {
  const reply = await context.request.get(url);
  assert.ok(reply.ok(), url + ' returned ' + reply.status());
  return reply.json();
}

test('Chromium warehouse cutover settles or cancels native Fiber holds with receipt recovery', {skip:!enabled, timeout:180000}, async () => {
  const native = await nativeRoute();
  const tls = {
    cert:readFileSync(process.env.TWILLBY_WO014A_TEST_CERT),
    key:readFileSync(process.env.TWILLBY_WO014A_TEST_KEY),
  };
  const f = await commerceFixture('review',network,{
    authority:'product_verifier', nativeRoute:native, rate, capacity:(BigInt(rate)*20n).toString(), reviewSeconds:300,
  });
  const hostToken = accessCode(), sponsorToken = accessCode();
  const permitted = new Set(), milestoneReplies = [];
  const staticDirectory = resolve('dist');
  let settlementAcknowledgementLost = false, loseNextAcknowledgement = false;
  let interruptedBeforeRelease=false, pauseBeforeRelease=false;
  const provider = {
    ...f.provider,
    async decide(id, decision, authority, externalPreimage) {
      if(decision==='settle'&&pauseBeforeRelease){
        pauseBeforeRelease=false;
        interruptedBeforeRelease=true;
        throw Error('Qualification interrupted before verifier release');
      }
      await f.provider.decide(id, decision, authority, externalPreimage);
      if (decision === 'settle' && loseNextAcknowledgement) {
        loseNextAcknowledgement = false;
        settlementAcknowledgementLost = true;
        throw Error('Qualification interrupted after native acknowledgement');
      }
    },
    async request(path, body) {
      if (path === '/profile') return {destination:native.destination, network, settlementAssetId:native.asset?.id??'CKB', supportedModes:['review']};
      const unit = /^\/units\/([0-9a-f-]+)\/delivery$/.exec(path);
      if (unit) return f.service.deliver(unit[1], body.host, body.delivery);
      throw Error('Unexpected qualification provider request');
    },
  };
  const app = express();
  let product, relay, browser, restartedWorker;
  let stage = 'fixture setup';
  const previousOrigin = process.env.TWILLBY_ORIGIN;
  process.env.TWILLBY_HANDOFF_SIGNING_KEY ??= accessCode();
  const liabilities = () => f.pool.query(`SELECT a.id,a.state,a.spent_shannons,a.reserved_shannons,
    u.id AS unit_id,u.state AS unit_state,u.payment_hash,u.decision,u.delivery
    FROM commerce_agreements a LEFT JOIN commerce_units u ON u.agreement_id=a.id
    WHERE a.programme_id=$1 ORDER BY a.created_at DESC`,[f.programme]).then(r => r.rows);
  const pump = async (agreementId, expect) => {
    for (let attempts = 0; attempts < 40; attempts++) {
      await tickCommerce(f.pool,agreementId,{verifierKey:f.verifierKey,treasury:f.treasury,provider:() => provider},f.queue);
      const row = (await liabilities()).find(a => a.id === agreementId);
      if (expect(row)) return row;
      await new Promise(resolveTick => setTimeout(resolveTick, 200));
    }
    throw Error('Native review is still pending, preserving its original hash');
  };
  try {
    product = await localHttps(tls,app);
    process.env.TWILLBY_ORIGIN = product.origin;
    relay = await localHttps(tls);
    await defineMilestone(f.pool,f.organizer,f.programme,
      'Verify source isolation, increasing revisions, snapshot-only writes and full replay idempotence.');
    const integrations = [];
    for (const name of ['Relay warehouse success','Relay warehouse cancellation']) {
      const entry = await createSponsorIntegration(f.pool,f.organizer,f.programme,
        {name, spendingLimit:(BigInt(rate)*3n).toString(), offers:[{offerId:f.offer}], returnUrl:relay.origin+'/resume'});
      integrations.push(entry);
      permitted.add(entry.secret);
    }
    let handler;
    relay.server.on('request',(req,res) => handler(req,res));
    const selectCase = integration => {
      const code = accessCode();
      handler = referenceApp({
        origin:relay.origin, twillby:product.origin, sponsorSecret:integration.secret,
        cookieKey:accessCode(), accessCodes:[accessCode()], sponsoredSessions:true,
        qualification:{repair:true,code,secret:integration.secret},
      }).listeners('request')[0];
      return code;
    };
    app.use(express.json());
    app.post('/api/sponsor-integrations/:kind{/:action}',async(req,res) => {
      const bearer = req.get('authorization')?.slice('Bearer '.length);
      if (!permitted.has(bearer) || req.get('origin') || req.get('cookie')) return res.sendStatus(401);
      const {kind,action} = req.params;
      try {
        if (kind === 'session' && !action) {
          const record = await issueSponsoredSession(f.pool,bearer,req.body);
          return res.json({url:product.origin + '/app/sponsored#handoff=' + record.code});
        }
        if (action === 'status' && kind === 'handoff')
          return res.json(await sponsorHandoff(f.pool,bearer,req.body.requestKey,true));
        if (action === 'milestone' && kind === 'handoff') {
          const observation = await recordSponsorMilestone(f.pool,bearer,req.body,f.queue);
          milestoneReplies.push(observation);
          return res.json(observation);
        }
      } catch (error) {
        const status = /unavailable/.test(error.message) ? 404 : 409;
        return res.status(status).json({error:error.message});
      }
      return res.sendStatus(404);
    });
    app.get('/api/settlement-assets',async (_req,res) => {
      const {rows} = await f.pool.query('SELECT id, symbol, name, decimals, kind, true AS testnet FROM settlement_assets WHERE enabled');
      res.json(rows);
    });
    const routes = commerceRoutes(f.pool,{verificationReviewEnabled:true,fee:'0',queue:() => f.queue,capacity:() => f.treasury.capacity(),provider:() => provider});
    app.use('/api/sponsored',sponsoredSessionRoutes(f.pool,routes,routes.programmeOffers));
    app.use('/api/commerce',(req,_res,next) => {
      const auth = req.get('authorization');
      if (auth === 'Bearer '+hostToken) req.userId=f.host;
      if (auth === 'Bearer '+sponsorToken) req.userId=f.organizer;
      next();
    },routes);
    app.use('/api', async (req, res, next) => {
      if (req.get('authorization') !== 'Bearer '+hostToken) return next();
      if (req.path === '/me') return res.json({id:f.host, display_name:'Warehouse expert'});
      if (req.path === '/commerce-status') return res.json({enabled:true, personalFundingReady:false, maxFeeShannons:'0'});
      if (req.path === '/communities') {
        const {rows} = await f.pool.query('SELECT id,name FROM communities WHERE id=$1',[f.community]);
        return res.json(rows);
      }
      if (req.path === '/communities/'+f.community+'/programmes') {
        const {rows} = await f.pool.query('SELECT id,name,status,settlement_asset_id AS "settlementAssetId" FROM programmes WHERE id=$1',[f.programme]);
        return res.json(rows);
      }
      if (req.path === '/programmes/'+f.programme+'/tasks') return res.json([]);
      next();
    });
    app.use(express.static(staticDirectory,{dotfiles:"allow"}));
    app.get(['/app/sponsored','/app/provider','/app/communities/{*path}'],(_req,res) => res.sendFile('index.html',{root:staticDirectory,dotfiles:'allow'}));
    browser = await chromium.launch({executablePath:process.env.TWILLBY_CHROMIUM_EXECUTABLE});
    const openRepair = async(integration,viewport) => {
      const context = await browser.newContext({ignoreHTTPSErrors:true, viewport});
      const page = await context.newPage();
      const code = selectCase(integration);
      await page.goto(relay.origin);
      await page.getByText('Were you given an invitation code?',{exact:true}).click();
      await page.getByLabel('Invitation code').fill(code);
      await page.getByRole('button',{name:'Use invitation'}).click();
      await page.getByRole('heading',{name:'Repair a multi-warehouse inventory cutover'}).waitFor();
      return {context,page};
    };
    const host = await browser.newContext({ignoreHTTPSErrors:true,extraHTTPHeaders:{authorization:'Bearer '+hostToken}});
    const sponsor = await browser.newContext({ignoreHTTPSErrors:true,extraHTTPHeaders:{authorization:'Bearer '+sponsorToken}});
    const evidence = [];
    for (const [index, outcome] of ['settle','cancel'].entries()) {
      if ((cancellationOnly && outcome==='settle')||(settlementOnly&&outcome==='cancel')) continue;
      stage = outcome + ' guest handoff';
      const {context,page} = await openRepair(integrations[index], index ? {width:390,height:844} : {width:1360,height:900});
      const initial = await page.getByLabel('Consumer configuration (JSON)').inputValue();
      await page.getByRole('button',{name:'Replay and verify'}).click();
      await page.getByText(/Some replay checks failed/).waitFor();
      await page.getByRole('button',{name:'Open sponsored expert help in Twillby'}).click();
      try { await page.getByRole('button',{name:'Request',exact:true}).click({timeout:8000}); } catch (error) { console.error((await page.locator('body').innerText()).slice(0,2500)); throw error; }
      try { await page.getByLabel(/Paste the code, config or logs/).fill(initial,{timeout:8000}); } catch(error) { console.error((await page.locator('body').innerText()).slice(0,2500)); throw error; }
      await page.getByRole('button',{name:'Send to the expert'}).click();
      const [agreement] = await liabilities();
      stage = outcome + ' held invoice';
      const held = await pump(agreement.id,a => a?.unit_state==='held');
      const before = await native.providerRpc('get_invoice',[{payment_hash:held.payment_hash}]);
      assert.equal(before.status,'Received');
      const custody=await f.providerDb.query('SELECT payment_hash,encrypted_preimage FROM provider_commerce_units WHERE id=$1',[held.unit_id]);
      assert.deepEqual(custody.rows,[{payment_hash:held.payment_hash,encrypted_preimage:null}]);
      assert.equal((await liabilities())[0].decision,null);
      stage = outcome + ' provider delivery';
      const expert = await host.newPage();
      await expert.goto(product.origin+'/app/provider');
      await expert.getByText('Open and deliver').first().click({timeout:15000});
      await expert.getByLabel('Main findings').fill(delivery.summary);
      await expert.getByLabel('What works well').fill(delivery.strengths);
      await expert.getByLabel(/The fix to apply|Next steps and verification/).fill(delivery.actions);
      for (const [i, criterion] of delivery.criteria.entries()) {
        await expert.getByLabel('Supporting explanation').nth(i).fill(criterion.note);
        await expert.getByLabel('Requirement addressed').nth(i).check();
      }
      const publish = expert.getByRole('button',{name:'Publish delivery'});
      await publish.click();
      assert.equal((await liabilities())[0].delivery,null);
      await expert.getByLabel(/I accept/).check();
      const response = expert.waitForResponse(reply => reply.request().method()==='POST' && reply.url().endsWith('/delivery'));
      await publish.click();
      const delivered = await response;
      assert.ok(delivered.ok(),await delivered.text());
      await expert.close();
      await pump(agreement.id,a => a?.delivery);
      const receiptUrl = product.origin+'/api/sponsored/receipt';
      stage = outcome + ' decision';
      if (outcome === 'settle') {
        await page.getByRole('link',{name:'Return to verify the result'}).click();
        await page.getByRole('heading',{name:'Repair a multi-warehouse inventory cutover'}).waitFor();
        await page.getByLabel('Consumer configuration (JSON)').fill(patch);
        await page.getByRole('button',{name:'Replay and verify'}).click();
        await page.getByText(/Relay verified the repair and Twillby recorded the outcome/).first().waitFor();
        await page.getByRole('button',{name:'Replay and verify'}).click();
        assert.equal(milestoneReplies.length,2);
        assert.deepEqual(milestoneReplies[0],milestoneReplies[1]);
        pauseBeforeRelease=true;
        await assert.rejects(tickCommerce(f.pool,agreement.id,{verifierKey:f.verifierKey,treasury:f.treasury,provider:()=>provider},f.queue),/interrupted before verifier release/);
        assert.equal((await native.providerRpc('get_invoice',[{payment_hash:held.payment_hash}])).status,'Received');
        assert.equal((await liabilities())[0].reserved_shannons,rate);
        loseNextAcknowledgement = true;
        await assert.rejects(tickCommerce(f.pool,agreement.id,{verifierKey:f.verifierKey,treasury:f.treasury,provider:() => provider},f.queue),
          /interrupted after native acknowledgement/);
        assert.equal(settlementAcknowledgementLost,true);
        assert.equal((await liabilities())[0].decision,'settle');
        assert.equal((await liabilities())[0].reserved_shannons,rate);
        const pending = await getJson(context,receiptUrl);
        assert.equal(pending.productOutcome.status,'verified');
        assert.equal(pending.payoutStatus,'pending');
      } else {
        await page.getByRole('button',{name:'Cancel the review',exact:true}).click();
        await page.getByText(/Cancellation requested/).waitFor();
      }
      stage = outcome + ' receipt recovery';
      await page.close();
      const recovered = await context.newPage();
      let final;
      if(outcome==='settle'){
        restartedWorker=await startCommerceWorker(f.pool,{verifierKey:Buffer.from(f.verifierKey),treasury:f.treasury,provider:()=>provider});
        try{
          for(let attempt=0;attempt<80&&!final;attempt++){
            const record=(await liabilities()).find(a=>a.id===agreement.id);
            if(record?.unit_state==='settled')final=record;
            else await new Promise(resolveTick=>setTimeout(resolveTick,250));
          }
          assert.ok(final,'Restarted worker did not reconcile the original hash');
        }finally{await restartedWorker.stop();restartedWorker=undefined;}
      }else final=await pump(agreement.id,a=>a?.unit_state==='failed');
      await recovered.goto(product.origin+'/app/sponsored');
      await recovered.getByRole('heading',{name:/Resolved\. Here is what happened|What happened so far/i}).first().waitFor();
      const receipt = await getJson(context,receiptUrl);
      await recovered.reload();
      assert.deepEqual(await getJson(context,receiptUrl),receipt);
      assert.equal(receipt.caseId.length,36);
      assert.equal(receipt.sponsorExpenditureUnits,outcome==='settle'?rate:'0');
      assert.equal(receipt.providerPrincipalUnits,outcome==='settle'?rate:'0');
      assert.equal(receipt.routingFeeUnits,'0');
      assert.equal(receipt.productOutcome.status,outcome==='settle'?'verified':'pending');
      assert.equal(final.reserved_shannons,'0');
      assert.equal(final.decision,outcome);
      const payment = {payment_hash:held.payment_hash};
      const [payer, receiver] = await Promise.all([
        native.payerRpc('get_payment',[payment]), native.providerRpc('get_invoice',[payment]),
      ]);
      assert.equal(payer.status,outcome==='settle'?'Success':'Failed');
      assert.equal(receiver.status,outcome==='settle'?'Paid':'Cancelled');
      const claims = await f.pool.query('SELECT state FROM treasury_dispatch_claims WHERE payment_hash=$1',[held.payment_hash]);
      assert.deepEqual(claims.rows,[{state:outcome==='settle'?'settled':'failed'}]);
      evidence.push({outcome,caseId:receipt.caseId,agreementId:agreement.id,hash:held.payment_hash,
        payer:payer.status,receiver:receiver.status,reserved:final.reserved_shannons,receipt});
      stage = outcome + ' Relay outcome status';
      if (outcome==='settle') {
        await recovered.goto(relay.origin+'/repair');
        await recovered.getByText('Twillby reports a settled payment for this case.').waitFor();
      }
      await context.close();
    }
    stage = 'campaign and provider reconciliation';
    const earnings = await getJson(host,product.origin+'/api/commerce/provider-earnings');
    assert.equal(earnings.length,cancellationOnly?0:1);
    const [providerEarnings] = earnings;
    const expectedSpend = cancellationOnly ? '0' : rate;
    assert.equal(providerEarnings?.provider_principal_units??'0',expectedSpend);
    assert.equal(providerEarnings?.sponsor_debit_units??'0',expectedSpend);
    assert.equal(providerEarnings?.settled_units??0,cancellationOnly?0:1);
    const campaign = await activationMetrics(f.pool,f.organizer,f.programme);
    assert.equal(campaign.verified_milestones,cancellationOnly?'0':'1');
    assert.equal(campaign.verified_milestone_spend_shannons,expectedSpend);
    const budget = await getJson(sponsor,product.origin+'/api/commerce/programmes/'+f.programme+'/budget');
    assert.equal(budget.spent,expectedSpend);
    assert.equal(budget.reserved,'0');
    const record = {network,genesis:native.genesis,channelId:native.channelId,outcomes:evidence,
      duplicateReports:milestoneReplies.length,interruptedBeforeRelease,settlementAcknowledgementLost,workerRestartRecovery:!cancellationOnly,
      providerPrincipal:providerEarnings?.provider_principal_units??'0',campaignSpent:budget.spent,campaignReserved:budget.reserved};
    if (process.env.TWILLBY_WO014A_BROWSER_EVIDENCE) {
      writeFileSync(process.env.TWILLBY_WO014A_BROWSER_EVIDENCE,JSON.stringify(record,null,2)+'\n',{flag:'wx'});
    }
    console.log(JSON.stringify(record));
  } catch (error) {
    const states = (await liabilities()).map(({id,state,payment_hash,decision,unit_state}) => ({id,state,payment_hash,decision,unit_state}));
    console.error(JSON.stringify({stage,states}));
    throw error;
  } finally {
    await restartedWorker?.stop();
    await browser?.close();
    await closeServer(relay?.server);
    await closeServer(product?.server);
    if (previousOrigin === undefined) delete process.env.TWILLBY_ORIGIN;
    else process.env.TWILLBY_ORIGIN = previousOrigin;
    const unfinished = (await liabilities()).some(a => !['finished','failed'].includes(a.state));
    if (!unfinished) {
      await f.pool.query('DELETE FROM product_verified_reviews WHERE agreement_id IN (SELECT id FROM commerce_agreements WHERE programme_id=$1)',[f.programme]);
      await f.cleanup();
    } else {
      for (const agreement of await liabilities()) console.error(JSON.stringify({preserved:agreement.id,paymentHash:agreement.payment_hash,state:agreement.state,decision:agreement.decision}));
      f.registry.release();
      await f.pool.end();
      await f.providerDb.end();
    }
  }
});
