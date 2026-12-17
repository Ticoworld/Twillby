import {theatre,theatreCss,pageCss,replaySteps,impact,markSvg} from './theatre.mjs';
import {HOME_LOCS,DEFAULT_POLICY,homeChecks,homeJs,homeCss} from './home.mjs';
import {createServer} from 'node:http';
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {isIP} from 'node:net';
import {closeSync,fsyncSync,openSync,readFileSync,writeFileSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
import {repairEvidence,repairIssue,repairPage,repairStatusBody,startingConfiguration,verifyRepair} from './repair.mjs';

const escape = value => String(value).replace(/[&<>"']/g, character =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const opaque = /^[A-Za-z0-9_-]{24,128}$/;

function reconciledExpenditure(progress) {
  const asset = progress?.settlement_asset;
  const units = progress?.spent_shannons;
  if (!asset || !Number.isInteger(asset.decimals) || asset.decimals < 0 || asset.decimals > 18 ||
      typeof asset.symbol !== 'string' || typeof units !== 'string' || !/^\d+$/.test(units)) return null;
  const scale = 10n ** BigInt(asset.decimals);
  const amount = BigInt(units);
  const fraction = (amount % scale).toString().padStart(asset.decimals, '0').replace(/0+$/, '');
  return `${amount / scale}${fraction ? '.' + fraction : ''} ${asset.symbol}`;
}

function verifiedRepairRecord(evidence) {
  try {
    const record = JSON.parse(evidence);
    if (record.type === 'relay.inventory-repair.v2' && typeof record.configuration === 'string' &&
        record.result?.passed === true && Array.isArray(record.result.checks) &&
        record.result.checks.every(check => typeof check.name === 'string' && check.passed === true))
      return record;
  } catch { /* Older observations recorded a summary. */ }
  return null;
}

function outcomeReceipt(progress, legacyGuide) {
  if (!progress?.accepted || !progress.case_id) return null;
  return {
    caseId: progress.case_id,
    task: 'Make inventory sync reliable',
    network: 'Pudge testnet',
    settlementAsset: progress.settlement_asset?.symbol ?? (legacyGuide ? 'CKB' : null),
    spentShannons: progress.spent_shannons,
    paidAgreements: progress.paid_agreements,
    verifiedAt: progress.verified_at,
    elapsedSeconds: progress.time_to_milestone_seconds,
    costPerVerifiedOutcomeShannons: progress.cost_per_verified_milestone_shannons,
    customerReportedResolution: progress.customer_reported_resolution,
    sponsorConfirmedResolution: progress.confirmed_resolution,
  };
}

const ISSUE = 'Relay webhook processing updates the wrong inventory quantity after retries and out-of-order deliveries. Help me design and validate event deduplication, stale-revision handling, and event filtering before enabling inventory sync.';

const deliveries = [
  {id:'e1',sku:'A',type:'stock.updated',revision:1,quantity:4},
  {id:'e3',sku:'A',type:'stock.updated',revision:3,quantity:9},
  {id:'e2',sku:'A',type:'stock.updated',revision:2,quantity:7},
  {id:'e2',sku:'A',type:'stock.updated',revision:2,quantity:7},
  {id:'e4',sku:'B',type:'stock.updated',revision:1,quantity:3},
  {id:'e5',sku:'A',type:'stock.metadata',revision:4,quantity:50},
  {id:'e3',sku:'A',type:'stock.updated',revision:3,quantity:9},
  {id:'e6',sku:'A',type:'stock.updated',revision:3,quantity:5},
];

export function verifyInventory({deduplicate,ordering,eventFilter}) {
  const ledger = new Map();
  const receipts = new Set();
  let writes=0, duplicates=0, stale=0, ignored=0;
  for (const event of deliveries) {
    if (eventFilter==='updates' && event.type!=='stock.updated') { ignored++; continue; }
    const key = deduplicate==='sku' ? event.sku : event.id;
    if (deduplicate!=='none' && receipts.has(key)) { duplicates++; continue; }
    receipts.add(key);
    if (ordering==='revision' && (ledger.get(event.sku)?.revision ?? 0)>=event.revision) { stale++; continue; }
    ledger.set(event.sku,event);
    writes++;
  }
  const stockA=ledger.get('A')?.quantity,stockB=ledger.get('B')?.quantity;
  return {stockA,stockB,writes,duplicates,stale,ignored,
    passed:stockA===9&&stockB===3&&writes===3&&duplicates===2&&stale===2&&ignored===1};
}

export function referenceApp(config, readiness) {
  const origin = new URL(config.origin).origin;
  const prefix = config.practicePath === true ? '/practice' : '';
  const cookieName = prefix ? '__Host-relay-practice' : '__Host-relay';
  const practiceSite = config.practiceSite ? referenceApp({...config, ...config.practiceSite, practiceSite: undefined, practicePath: true}, readiness) : null;
  const linkLocal = html => prefix ? html.replace(/(action|href)="\/(?![\/])/g, '$1="'+prefix+'/') : html;
  const twillby = new URL(config.twillby).origin;
  if (!origin.startsWith('https://') || !twillby.startsWith('https://') ||
      !opaque.test(config.sponsorSecret) || !opaque.test(config.cookieKey) ||
      (config.legacySponsorSecret && !opaque.test(config.legacySponsorSecret)) ||
      !Array.isArray(config.accessCodes) || !config.accessCodes.length ||
      config.accessCodes.some(code => !opaque.test(code))) throw Error('Invalid reference app configuration');
  const mac = value => createHmac('sha256', config.cookieKey).update(value).digest('base64url');
  const cases = new Map(config.accessCodes.map(code => [mac('access:'+code), mac('case:'+code)]));
  const judge = config.judge;
  if (judge && (!opaque.test(judge.secret) || !Array.isArray(judge.codes) ||
      judge.codes.some(code => !opaque.test(code) || config.accessCodes.includes(code)) ||
      !Number.isFinite(Date.parse(judge.endsAt)))) throw Error('Invalid judge configuration');
  const judgeKeys = new Set();
  for (const code of judge?.codes ?? []) {
    const key = mac('judge:'+code);
    cases.set(mac('access:'+code), key);
    judgeKeys.add(key);
  }
  const qualification=config.qualification;
  const repairEnabled=qualification?.repair===true && !prefix;
  if(repairEnabled && config.sponsoredSessions!==true)throw Error('The inventory repair requires scoped sponsored sessions');
  const qualificationCodes = qualification?.codes ?? (qualification ? [qualification.code] : []);
  if (qualification && (!Array.isArray(qualificationCodes) || qualificationCodes.length < 1 ||
      qualificationCodes.length > 20 || new Set(qualificationCodes).size !== qualificationCodes.length ||
      !opaque.test(qualification.secret) || qualificationCodes.some(code => !opaque.test(code) || cases.has(mac('access:'+code)))))
    throw Error('Invalid qualification configuration');
  const qualificationKeys = new Set();
  for (const code of qualificationCodes) {
    const key = mac((repairEnabled?'repair-qualification:':'qualification:')+code);
    cases.set(mac('access:'+code),key);
    qualificationKeys.add(key);
  }
  // A public trial can offer the product-verified review instead of the guide. It keeps the trial's own key, places and caps.
  const trialRepair = config.publicTrial?.repair === true && !prefix;
  if(trialRepair && config.sponsoredSessions!==true)throw Error('The inventory repair requires scoped sponsored sessions');
  const isRepair = key => Boolean(key) && ((repairEnabled && qualificationKeys.has(key)) || (trialRepair && isTrial(key) && !isPractice(key)));
  const repairReplay=new Map(),repairIssues=new Map();
  const repairIssueFor=key=>{
    if(!repairIssues.has(key)){
      const last=repairReplay.get(key);
      repairIssues.set(key,last?repairIssue+'\n\nMy current consumer configuration:\n'+last.input+'\n\nRelay replay result:\n'+last.lines:repairIssue+'\n\nMy current consumer configuration:\n'+startingConfiguration());
    }
    return repairIssues.get(key);
  };
  const benefit = config.incentive;
  const benefitKey = benefit ? mac('incentive:' + benefit.code) : undefined;
  if (benefit && (!opaque.test(benefit.code) || !opaque.test(benefit.secret) ||
      !/^[0-9a-f-]{36}$/i.test(benefit.cycleId) || cases.has(mac('access:' + benefit.code)))) throw Error('Invalid benefit configuration');
  if (benefitKey) cases.set(mac('access:' + benefit.code), benefitKey);
  const allowed = new Set(cases.values());
  const trial = config.publicTrial;
  // Optional: an invitation-only Relay can point visitors to another Relay's open trial.
  const elsewhere = config.publicTrialLink;
  if (elsewhere && !/^https:\/\/[a-z0-9.-]+\/$/i.test(elsewhere)) throw Error('Invalid public trial link');
  const practice = config.practiceCampaign;
  if (practice && (!trial || !/^[0-9a-f-]{36}$/i.test(practice.cycleId))) {
    throw Error('A practice campaign requires its own bounded trial configuration');
  }
  const slotsPerAddress = trial?.slotsPerAddress ?? 1;
  const shannons = /^[1-9][0-9]{0,18}$/;
  if (trial && (!/^[A-Za-z0-9_-]{43}$/.test(trial.secret) || !isAbsolute(trial.directory) ||
      !Number.isInteger(trial.slots) || trial.slots < 1 || trial.slots > 100 ||
      !Number.isInteger(slotsPerAddress) || slotsPerAddress < 1 || slotsPerAddress > 3 ||
      typeof trial.caseCapShannons !== 'string' || !shannons.test(trial.caseCapShannons) ||
      typeof trial.aggregateCapShannons !== 'string' || !shannons.test(trial.aggregateCapShannons) ||
      BigInt(trial.slots) * BigInt(trial.caseCapShannons) > BigInt(trial.aggregateCapShannons) ||
      !Number.isFinite(Date.parse(trial.endsAt)))) throw Error('Invalid public trial configuration');
  const trialClaims = () => {
    const rows = [];
    for (let slot = 0; slot < (trial?.slots ?? 0); slot++) {
      try {
        const claim = JSON.parse(readFileSync(join(trial.directory, String(slot)), 'utf8'));
        rows.push(claim);
      } catch (error) {
        // An interrupted claim permanently consumes the slot, even without a usable cookie.
        if (error.code !== 'ENOENT') rows.push(null);
      }
    }
    return rows;
  };
  const isTrial = key => trialClaims().some(claim => claim?.key === key);
  const claimTrial = client => {
    const address = mac('trial-ip:' + client);
    if (trialClaims().filter(claim => claim?.address === address).length >= slotsPerAddress) return {full: false};
    for (let slot = 0; slot < trial.slots; slot++) {
      let fd;
      try { fd = openSync(join(trial.directory, String(slot)), 'wx', 0o600); }
      catch (error) { if (error.code === 'EEXIST') continue; throw error; }
      try {
        const key = randomBytes(32).toString('base64url');
        writeFileSync(fd, JSON.stringify({key, address}));
        fsyncSync(fd);
        if (process.platform !== 'win32') {
          const directory = openSync(trial.directory, 'r');
          try { fsyncSync(directory); } finally { closeSync(directory); }
        }
        return {key};
      } finally { closeSync(fd); }
    }
    return {full: true};
  };
  // The newest trial already started from this connection, so a returning visitor can carry on instead of being refused.
  const ownTrial = client => {
    const address = mac('trial-ip:' + client);
    return trialClaims().filter(claim => claim?.address === address).at(-1)?.key;
  };
  const page = (status, title, message, action = '') => ({status, html: `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | Relay</title><style>${pageCss}.rl-note{max-width:560px;margin:8vh auto 0}.rl-note h1{font-size:clamp(28px,4vw,40px);max-width:none;color:var(--ink)}.rl-note p{margin:12px 0 0;color:#2d3646;font-size:17px}.rl-note form{margin:22px 0 0}.rl-note .rl-back{display:inline-block;margin-top:18px;color:var(--mute);font-weight:700}.rl-note .rl-free{margin-top:16px;font-size:14px;color:var(--mute)}</style><body><div class="rl"><div class="rl-top"><span class="rl-mark">${markSvg}Relay</span></div><main class="rl-card rl-note"><h1>${title}</h1><p>${message}</p>${action}<p class="rl-free">Nothing was charged.</p><a class="rl-back" href="/">Back to the Relay sandbox</a></main></div></body></html>`});
  const equal = (left,right) => left.length===right.length && timingSafeEqual(Buffer.from(left),Buffer.from(right));
  async function sponsor(path,body,credential=config.sponsorSecret) {
    const endpoint=path.startsWith('/incentives/')?path.slice(1):path==='/session'?'session':'handoff'+path;
    const response = await fetch(twillby+'/api/sponsor-integrations/'+endpoint,{
      method:'POST', redirect:'error', signal:AbortSignal.timeout(9000),
      headers:{authorization:'Bearer '+credential,'content-type':'application/json'},
      body:JSON.stringify(body),
    });
    if(path==='/status' && response.status===404)return null;
    if(path==='/milestone' && body.purpose==='product_review' && response.status===409){
      const conflict=await response.json().catch(()=>null);
      if(conflict?.error==='Product review is awaiting delivery')return null;
    }
    if(!response.ok)throw Error('Sponsored help is temporarily unavailable');
    return response.json();
  }

  const isPractice = key => Boolean(practice && key && isTrial(key));
  const incentive = (action, key, event) => {
    const campaign = isPractice(key) ? practice : benefit;
    const subject = isPractice(key) ? 'practice-subject:' : 'benefit-subject:';
    return sponsor('/incentives/'+action, {cycleId:campaign.cycleId,subject:mac(subject+key),...event},
      isPractice(key) ? trial.secret : campaign.secret);
  };

  async function supportStatus(requestKey) {
    const body={requestKey};
    if(isTrial(requestKey))return {progress:await sponsor('/status',body,trial.secret),credential:trial.secret};
    if(qualificationKeys.has(requestKey))return {progress:await sponsor('/status',body,qualification.secret),credential:qualification.secret};
    if (judgeKeys.has(requestKey)) {
      return {progress:await sponsor('/status',body,judge.secret),credential:judge.secret};
    }
    const current=await sponsor('/status',body);
    if(current)return {progress:current,credential:config.sponsorSecret};
    const legacy=config.legacySponsorSecret?await sponsor('/status',body,config.legacySponsorSecret):null;
    return {progress:legacy,credential:legacy?config.legacySponsorSecret:config.sponsorSecret};
  }

  const attempts=new Map();
  const allowedAttempt=(address,limit)=>{
    const window=Math.floor(Date.now()/60000);
    for(const [key,entry] of attempts)if(entry.window!==window)attempts.delete(key);
    const existing=attempts.get(address);
    if(existing){
      if(existing.count>=limit)return false;
      existing.count++;
      return true;
    }
    if(attempts.size>=4096)return false;
    attempts.set(address,{window,count:1});
    return true;
  };
  return createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','same-origin');
    res.setHeader('Content-Security-Policy',`default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${twillby}; frame-ancestors 'none'; base-uri 'none'`);
    res.setHeader('X-Content-Type-Options','nosniff');
    const requestedPath = new URL(req.url,origin).pathname;
    if(practiceSite && (requestedPath==='/practice'||requestedPath.startsWith('/practice/'))){
      practiceSite.emit('request',req,res);
      return;
    }
    if(prefix && requestedPath!==prefix && !requestedPath.startsWith(prefix+'/')){res.writeHead(404);return res.end();}
    const path = requestedPath.slice(prefix.length)||'/';
    if (req.method === 'GET' && path === '/health') {
      const ready = readiness ? await readiness().catch(() => false) : true;
      res.writeHead(ready ? 200 : 503);
      return res.end(ready ? 'ok' : 'unavailable');
    }
    const cookie = req.headers.cookie?.match(new RegExp('(?:^|;\\s*)'+cookieName+'=([A-Za-z0-9_-]{43})\\.([A-Za-z0-9_-]{43})(?:;|$)'));
    let key = cookie && equal(cookie[2],mac('cookie:'+cookie[1])) && (allowed.has(cookie[1]) || isTrial(cookie[1])) ? cookie[1] : undefined;
    let notice = '', result = null, progress = null, benefitProgress = null;
    let policy = null, repairInput;
    if((path==='/repair'||path==='/repair/status') && !isRepair(key)){res.writeHead(404);return res.end();}
    const repairNonce=randomBytes(16).toString('base64url');
    res.setHeader('Content-Security-Policy',`default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${repairNonce}'; connect-src 'self'; form-action 'self' ${twillby}; frame-ancestors 'none'; base-uri 'none'`);
    if(path==='/repair/status' && req.method==='GET'){
      try{
        const {progress:current}=await supportStatus(key);
        res.writeHead(200,{'Content-Type':'application/json'});
        return res.end(JSON.stringify({...repairStatusBody(!!current?.verified_at,current?.product_review_status),expenditure:reconciledExpenditure(current)}));
      }catch{res.writeHead(503);return res.end('{}');}
    }
    if(req.method==='GET' && (path==='/resume' || path==='/' && trialRepair) && isRepair(key)){
      res.writeHead(303,{Location:'/repair'});
      return res.end();
    }
    const practiceVisitor = isPractice(key);
    const publicTrial = Boolean(key && isTrial(key) && !practiceVisitor);
    const guideJudge = judgeKeys.has(key);
    const receiptAllowed = publicTrial || guideJudge || isRepair(key);
    const receiptProgress = current => guideJudge && current && !current.settlement_asset
      ? {...current, settlement_asset: {symbol:'CKB', decimals:8}} : current;
    if (req.method === 'GET' && path === '/receipt') {
      res.setHeader('Cache-Control','private, no-store');
      if (!receiptAllowed) { res.writeHead(404); return res.end(); }
      try {
        const {progress} = await supportStatus(key);
        const receipt = outcomeReceipt(receiptProgress(progress), publicTrial);
        if (!receipt) { res.writeHead(404); return res.end(); }
        res.writeHead(200, {'Content-Type':'application/json; charset=utf-8',
          'Content-Disposition':'attachment; filename="relay-outcome-receipt.json"'});
        return res.end(JSON.stringify(receipt, null, 2));
      } catch {
        res.writeHead(503);
        return res.end('Receipt temporarily unavailable. Try again.');
      }
    }
    try {
      if (req.method === 'POST') {
        if (req.headers.origin !== origin) {res.writeHead(403);return res.end();}
        const remote=req.socket.remoteAddress??'';
        const forwarded=req.headers['cf-connecting-ip'];
        const client=remote==='127.0.0.1'&&typeof forwarded==='string'&&isIP(forwarded)?forwarded:remote;
        const limited=path==='/trial'?!allowedAttempt('trial:'+client,3):path==='/access'?!allowedAttempt('access:'+client,10)
          :path==='/help'&&key?!allowedAttempt('help:'+key,8)
          :path==='/repair'?!allowedAttempt('repair:'+key,20):false;
        if(limited){res.writeHead(429,{'Retry-After':'60'});return res.end('Wait a minute before trying again.');}
        let body='';
        for await (const chunk of req) {
          body+=chunk;
          if(body.length>2048){res.writeHead(413);return res.end();}
        }
        const fields=new URLSearchParams(body);
        if(path==='/trial' && trial){
          if(Date.now()>=Date.parse(trial.endsAt)){const d=page(410,'The public trial has ended','The free sponsored trial is closed. You can still configure and replay the webhook consumer here. If you were given a private tester pass, open the sandbox and enter it under sponsored help.');res.writeHead(d.status,{'Content-Type':'text/html; charset=utf-8'});return res.end(linkLocal(d.html));}
          const had=key;
          if(!key && fields.get('continue')==='1')key=ownTrial(client);
          else if(!key){
            const claimed=claimTrial(client);
            key=claimed.key;
            if(!key){
              const d=claimed.full
                ?page(409,'All trial places are taken','Every free trial place has been used. If you were given a private tester pass, enter it under sponsored help on the sandbox page.')
                :page(409,'You already have a trial','A free trial was already started from this internet connection. Continue it here.','<form action="/trial" method="post"><input type="hidden" name="continue" value="1"><button class="hot">Continue your trial</button></form>');
              res.writeHead(d.status,{'Content-Type':'text/html; charset=utf-8'});return res.end(d.html);
            }
          }
          if(!key){const d=page(409,'No trial found','There is no trial to continue from this connection. Start one from the sandbox page.');res.writeHead(d.status,{'Content-Type':'text/html; charset=utf-8'});return res.end(d.html);}
          if(key!==had)
            res.setHeader('Set-Cookie',cookieName+'='+key+'.'+mac('cookie:'+key)+'; Secure; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800');
          res.writeHead(303,{Location:prefix+'/resume'});
          return res.end();
        }else if(path==='/access'){
          key=cases.get(mac('access:'+fields.get('code')));
          if(key)res.setHeader('Set-Cookie',cookieName+'='+key+'.'+mac('cookie:'+key)+'; Secure; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800');
          if(isRepair(key)){
            res.writeHead(303,{Location:'/repair'});
            return res.end();
          }
          notice=key?'Your sponsored test access is ready.':'This tester code is unavailable.';
        }else if(path==='/help' && key){
          if (key===benefitKey || practiceVisitor) {
            const current=await incentive('status',key);
            if(current.state!=='unlocked'){res.writeHead(409);return res.end('This benefit is not available to redeem.');}
            const handoff=await incentive('handoff',key);
            const target=new URL(handoff.url);
            if(target.origin!==twillby || target.pathname!=='/app/sponsored' || !/^#handoff=[A-Za-z0-9_-]{43}$/.test(target.hash))
              throw Error('Unexpected benefit handoff URL');
            res.writeHead(303,{Location:target.href});
            return res.end();
          }
          const {progress:prior,credential}=await supportStatus(key);
          const isJudge=judgeKeys.has(key);
          if (isJudge && !prior && Date.now() >= Date.parse(judge.endsAt)) {
            res.writeHead(410);
            return res.end('Judge access has ended');
          }
          if(isTrial(key)&&!prior&&Date.now()>=Date.parse(trial.endsAt)){const d=page(410,'The public trial has ended','The free sponsored trial closed before help was opened, so nothing was charged. You can still replay the webhook deliveries on the sandbox page.');res.writeHead(d.status,{'Content-Type':'text/html; charset=utf-8'});return res.end(linkLocal(d.html));}
          const scoped=isRepair(key)||isTrial(key)||prior?.sponsored_session===true||(!prior&&config.sponsoredSessions===true);
          const handoff=scoped?await sponsor('/session',{requestKey:key,subject:mac('subject:'+key),issue:prior?.session_issue ?? (isRepair(key)?repairIssueFor(key):ISSUE)},credential)
            :await sponsor('',prior&&!prior.case_id?{requestKey:key}:{requestKey:key,issue:ISSUE,
              ...(isJudge?{inviteThrough:judge.endsAt}:{})},credential);
          const target=new URL(handoff.url);
          const valid=scoped?target.pathname==='/app/sponsored'&&/^#handoff=[A-Za-z0-9_-]{43}$/.test(target.hash)
            :/^\/app\/join\/[A-Za-z0-9_-]{43}$/.test(target.pathname);
          if(target.origin!==twillby||!valid)throw Error('Unexpected handoff URL');
          res.writeHead(303,{Location:target.href});
          return res.end();
        }else if(path==='/repair'){
          repairInput=fields.get('configuration')??'';
          try { result=verifyRepair(repairInput); }
          catch (error) {
            res.writeHead(400,{'Content-Type':'text/html; charset=utf-8'});
            return res.end(repairPage({raw:repairInput,notice:error.message,nonce:repairNonce}));
          }
          repairReplay.set(key,{input:repairInput.slice(0,1200),lines:'North '+(result.north??'missing')+', South '+(result.south??'missing')+'\n'+result.checks.map(check=>(check.passed?'Pass':'Fail')+': '+check.name).join('\n')});
          if(result.passed){
            const support=await supportStatus(key);
            if(support.progress?.accepted && support.progress.case_id){
              const observation=support.progress.verified_at || await sponsor('/milestone',{
                purpose:'product_review',
                requestKey:key,
                caseId:support.progress.case_id,
                eventId:mac('inventory-repair-v2:'+key),
                evidence:JSON.stringify({type:'relay.inventory-repair.v2',summary:repairEvidence,configuration:repairInput,result}),
              },support.credential);
              notice=observation
                ? 'All replay checks passed and Relay reported the result to Twillby.'
                : 'All replay checks passed. Wait for the expert’s delivery, then replay again to report the result.';
            }else{
              notice='All replay checks passed. Open the sponsored case in Twillby before reporting the result.';
            }
          }else{
            notice='Some replay checks failed. Review the delivery trace and try again.';
          }
        }else if(path==='/verify'){
          if(isRepair(key)){res.writeHead(303,{Location:'/repair'});return res.end();}
          policy=Object.fromEntries(['deduplicate','ordering','eventFilter'].map(name=>[name,fields.get(name)]));
          if (!['none','sku','event'].includes(policy.deduplicate) ||
              !['arrival','revision'].includes(policy.ordering) || !['all','updates'].includes(policy.eventFilter)) {
            res.writeHead(400);return res.end('Invalid policy');
          }
          result=verifyInventory(policy);
          notice='';
          if (result.passed && key && (key===benefitKey || practiceVisitor)) {
            benefitProgress=await incentive('events',key,{activity:'inventory.replay.verified',eventId:mac((practiceVisitor?'practice-inventory-v1:':'inventory-sync-v1:')+key),
              ...(practiceVisitor?{confirmOutcome:true,outcomeEvidence:'Relay inventory replay v1. A=9, B=3, writes=3, duplicates=2, stale=2, ignored=1.'}:{})});
          }else if (result.passed && key) {
            const {progress:prior,credential}=await supportStatus(key);
            progress=prior;
            if (progress?.accepted && progress.case_id) {
              await sponsor('/milestone',{requestKey:key,caseId:progress.case_id,eventId:mac('inventory-sync-v1:'+key),
                evidence:'Relay inventory replay v1. A=9, B=3, writes=3, duplicates=2, stale=2, ignored=1.'},credential);
              progress=await sponsor('/status',{requestKey:key},credential);
            }
          }
        }else{res.writeHead(404);return res.end();}
      }else if(req.method!=='GET'|| !['/','/resume','/repair'].includes(path)){res.writeHead(404);return res.end();}
    }catch{notice='Twillby is temporarily unavailable. Retry this action to recover the same request.';}
    if(path==='/repair'){
      try { ({progress}=await supportStatus(key)); }
      catch { notice=notice ? notice+' Review status is temporarily unavailable.' : 'Review status is temporarily unavailable.'; }
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      const restored = !repairInput && verifiedRepairRecord(progress?.verification_evidence);
      return res.end(repairPage({raw:restored ? restored.configuration : repairInput,
        result:restored ? restored.result : result,notice,progress,nonce:repairNonce,
        expenditure:reconciledExpenditure(progress),receipt:!!outcomeReceipt(progress, false),restored:!!restored}));
    }
    if(key && (key===benefitKey || practiceVisitor) && !benefitProgress){
      try{benefitProgress=await incentive('status',key);}catch{notice='Benefit progress is temporarily unavailable.';}
    }else if(key && req.method==='GET') {
      try{({progress}=await supportStatus(key));}
      catch{notice='Support status is temporarily unavailable. You can still run the inventory replay.';}
    }
    const receipt = receiptAllowed ? outcomeReceipt(receiptProgress(progress), publicTrial) : null;
    const selected = (field, value) => policy?.[field] === value ? ' selected' : '';
    const homeSteps=replaySteps(deliveries,policy??DEFAULT_POLICY);
    const status=progress?(progress.accepted?'Sponsored access accepted':progress.closed?'Invitation closed':'Invitation issued'):'';
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    res.end(linkLocal(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Relay | Inventory sync sandbox</title>
<style>${pageCss}${theatreCss}${homeCss}.rl-invite{margin:16px 0 22px;border:2px solid var(--ink)}.rl-invite label{display:block;font-size:19px;font-weight:800}.rl-invite p{margin:4px 0 12px;color:var(--mute)}.rl-invite div{display:flex;gap:10px;flex-wrap:wrap}.rl-invite input{flex:1;min-width:220px;padding:14px 16px;font:inherit;border:1.5px solid #c9c2b0;border-radius:14px;background:#fff}.rl-invite button{width:auto;min-width:140px}@media (max-width:560px){.rl-invite button{width:100%}}</style>
<body><div class="rl"><div class="rl-top"><span class="rl-mark">${markSvg}Relay</span><span class="rl-store">Northwind Goods</span><span class="rl-pill ${result?.passed===true?'good':'bad'}">${result?.passed===true?'Ready to go live':'Stock counts are wrong'}</span></div>
<p class="rl-kick">Stock sync</p><h1>Make inventory sync reliable</h1><p class="rl-impact" data-live>${escape(impact(HOME_LOCS,homeSteps[homeSteps.length-1].shelf,'units'))}</p>
${practiceSite?'<p><a href="/practice/">Try the Relay Practice Store</a></p>':''}
${notice?`<p class="notice" role="status">${escape(notice)}</p>`:''}
${!key && !trial && !practice ? '<form class="rl-card rl-invite" action="/access" method="post"><label for="code">Have an invitation code?</label><p>Paste it here to get a review that Relay pays for.</p><div><input id="code" name="code" type="password" required maxlength="128" autocomplete="off" placeholder="Invitation code"><button class="hot">Start</button></div></form>' : ''}
${!practice && !key && trial && Date.now()<Date.parse(trial.endsAt) ? '<p><a href="#sponsored-help">Start the free sponsored trial</a></p>' : ''}
${practice ? `<section aria-label="Practice business"><h2>Relay Practice Store</h2><p>Fix the store’s inventory replay. Relay checks all six results and records one qualifying activity for this browser. Return here to use your benefit when it unlocks. Services settle in test funds over Fiber.</p>${!key && Date.now()<Date.parse(trial.endsAt) ? '<form action="/trial" method="post"><button>Join the practice business</button></form>' : ''}</section>` : ''}
${publicTrial ? `<section aria-label="Your sponsored task"><h2>Your sponsored task</h2><ol class="steps"><li>${receipt?.paidAgreements ? 'Recovery guide received.' : 'Open the recovery guide in Twillby.'}</li><li><a href="#replay">Apply the guide and replay deliveries</a>.</li><li><a href="#outcome-receipt">Review your expenditure and outcome receipt</a>.</li></ol>${!receipt?.paidAgreements ? '<form action="/help" method="post"><button>Open sponsored guide in Twillby</button></form>' : ''}</section>` : ''}
${theatre({locs:HOME_LOCS,steps:homeSteps,rows:deliveries,unit:'units',nonce:repairNonce,kind:'replay',policyJs:homeJs})}
<div class="rl-lane home" id="replay"><div><form class="rl-card" action="/verify" method="post"><h2><span class="rl-n">1</span>Fix it yourself</h2><p class="rl-sub">Change how deliveries are handled. The storefront above changes as you choose.</p>
<label class="rl-field">Deduplication key<select name="deduplicate"><option value="none">No deduplication</option><option value="sku"${selected('deduplicate','sku')}>Inventory SKU</option><option value="event"${selected('deduplicate','event')}>Delivery event ID</option></select></label>
<label class="rl-field">Apply inventory updates by<select name="ordering"><option value="arrival">Delivery arrival order</option><option value="revision"${selected('ordering','revision')}>Increasing revision per SKU</option></select></label>
<label class="rl-field">Process event types<select name="eventFilter"><option value="all">Every event type</option><option value="updates"${selected('eventFilter','updates')}>Stock updates only</option></select></label>
<button class="rl-go">Replay deliveries</button></form></div>
<div><section id="sponsored-help" class="rl-card"><h2><span class="rl-n">2</span>Stuck? Get expert help, paid for by Relay</h2><p>${(key ? judgeKeys.has(key) || isTrial(key) && !trialRepair : trial && !trialRepair) ? 'Relay sponsors your copy of the recovery guide.' : 'Relay sponsors an expert review of your policy.'} You pay nothing and need no wallet. Relay checks the fix itself.</p>${status?`<p class="state">${escape(status)}</p>`:''}
${progress?.case_id&&!publicTrial?`<ul><li>Customer reported resolution: ${progress.customer_reported_resolution?'yes':'no'}</li><li>Sponsor confirmed resolution: ${progress.confirmed_resolution?'yes':'no'}</li><li>Relay verified inventory sync: ${progress.verified_at?'yes · '+Number(progress.time_to_milestone_seconds)+' seconds from invitation issuance':'pending'}</li><li>Reconciled sponsor expenditure: ${escape(reconciledExpenditure(receiptProgress(progress)) ?? 'Unavailable')}</li></ul>`:''}
${!key ? ``:''}
${!practice && !key && trial && Date.now()<Date.parse(trial.endsAt) ? (()=>{const left=Math.max(0,trial.slots-trialClaims().length);return left>0?`<form action="/trial" method="post"><button>Start the free sponsored trial</button><p><small>${left} of ${trial.slots} places left. This is a test network: the test CKB Relay spends has no monetary value, and nothing real is charged to anyone.</small></p></form>`:'<p class="state" role="status"><b>All public places are taken.</b> You can still configure and replay the webhook consumer above. A private tester pass, if you have one, works below.</p>';})() : !key && trial && Date.now()>=Date.parse(trial.endsAt) ? '<p class="state" role="status"><b>The public trial has ended.</b> You can still configure and replay the webhook consumer above.</p>' : !key && practice ? '<p>Join the practice business above, then fix the replay. Passing it counts as one verified visit towards a benefit that Relay funds. Expert help is not needed to start.</p>' : !key && !trial && elsewhere ? `<p class="state">No invitation? <a href="${escape(elsewhere)}">Try the free public trial</a>. No sign-up or wallet.</p>` : ''}
${key?`${!publicTrial || receipt?.paidAgreements ? `<form action="/help" method="post"><button>${progress?'Reopen Twillby':'Request sponsored help'}</button></form>` : ''}<p><small>Your place is saved in this browser for 7 days. Come back with the same browser to continue where you left off.</small></p>`:
!trial && !practice ? '' : '<details class="pass"><summary>Were you given an invitation code?</summary><form action="/access" method="post"><label for="code">Invitation code</label><input id="code" name="code" type="password" required maxlength="128" autocomplete="off"><button>Use invitation</button></form></details>'}
${key && (judgeKeys.has(key) || isTrial(key))?'<p>Your pass covers the Inventory Webhook Recovery Guide. Open it in Twillby, then apply its recovery steps here.</p>':''}
<p><small>Return here from Twillby to replay the webhook deliveries. Sponsored charges are paid in Pudge test funds, which have no monetary value. <a href="${twillby}/?evidence">See what Twillby has actually settled, and what is still unvalidated.</a></small></p></section>
<section class="rl-card"><h2><span class="rl-n">3</span>What Relay checks</h2>${homeChecks(result)}</section></div></div>
<details class="rl-doc"><summary>Delivery log and acceptance checks</summary><p>The final inventory must be A=9 and B=3, with exactly three writes, two duplicate deliveries, two stale revisions and one unrelated event.</p><pre>${deliveries.map(event=>escape(JSON.stringify(event))).join(String.fromCharCode(10))}</pre></details>
${publicTrial || guideJudge && receipt ? `<section id="outcome-receipt"><h2>Outcome receipt</h2>${receipt ? `<dl><dt>Relay inventory verification</dt><dd>${receipt.verifiedAt ? 'Verified by Relay at '+escape(receipt.verifiedAt)+(Number.isFinite(receipt.elapsedSeconds) ? ' · '+receipt.elapsedSeconds+' seconds from invitation issuance' : '') : 'Awaiting a passing replay'}</dd><dt>Settled sponsor expenditure</dt><dd>${escape(receipt.spentShannons)} shannons on Pudge</dd><dt>Paid services</dt><dd>${escape(receipt.paidAgreements)}</dd>${receipt.costPerVerifiedOutcomeShannons != null ? `<dt>Cost per verified outcome</dt><dd>${escape(receipt.costPerVerifiedOutcomeShannons)} shannons</dd>` : ''}</dl><p><a href="/receipt" download>Download outcome receipt (JSON)</a></p>` : '<p>Open the sponsored guide first to start this case.</p>'}</section>` : ''}
${key && (key===benefitKey || practiceVisitor) ? `<section><h2>Your benefit progress</h2>${benefitProgress ? `<p>${benefitProgress.progress} of ${benefitProgress.threshold} activities verified.</p><progress aria-label="Verified activities" value="${benefitProgress.progress}" max="${benefitProgress.threshold}"></progress>${benefitProgress.state==='unlocked' ? '<p>Your funded benefit is available. After redeeming it, return here and replay the deliveries again to verify the outcome.</p><form action="/help" method="post"><button>Use benefit in Twillby</button></form>' : benefitProgress.state==='expired' ? '<p>This benefit has expired.</p>' : benefitProgress.state==='capacity_exhausted' ? '<p>All funded benefits have been allocated.</p>' : '<p>Relay counts a successful verification once.</p>'}` : '<p>Progress is temporarily unavailable.</p>'}</section>` : ''}</div></body></html>`));
  });
}

if (process.argv[2]) {
  const config = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const readiness = async () => {
    const response = await fetch('http://127.0.0.1:18934/api/public-readiness', {signal: AbortSignal.timeout(4000)});
    return response.ok && (await response.json()).runtimeVerified === true;
  };
  referenceApp(config, readiness).listen(config.port ?? 18964,'127.0.0.1',()=>console.log('Relay sandbox listening'));
}
