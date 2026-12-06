/** Separate, constrained devnet wallet connector, operated by the external
 * account owner. Its access token is entered in the browser, never sent to the
 * Twillby backend. This is native operator custody, not a browser-held signer.
 */
import express from 'express';
import pg from 'pg';
import {readFileSync} from 'node:fs';
import {timingSafeEqual} from 'node:crypto';
import {fiberRpc,NativeFiberTreasury} from './native-treasury.js';

if(process.env.TWILLBY_EXTERNAL_WALLET_MODE!=='isolated-devnet-only'||process.env.NODE_ENV==='production'||process.env.PGDATABASE!=='twillby_economy_member_test')throw Error('External wallet connector requires its isolated devnet database');
const origin=process.env.TWILLBY_EXTERNAL_WALLET_ORIGIN;
if(origin!=='http://127.0.0.1:18884')throw Error('Exact isolated application origin required');
const secret=readFileSync(process.env.TWILLBY_EXTERNAL_WALLET_TOKEN_FILE!,'utf8').trim();
if(secret.length<32)throw Error('External wallet authorization missing');
const rpc=fiberRpc('http://127.0.0.1:18414','isolated-devnet-loopback');
const providerKey=process.env.TWILLBY_EXTERNAL_WALLET_PROVIDER_KEY!;
const channel=process.env.TWILLBY_EXTERNAL_WALLET_PROVIDER_CHANNEL!;
if(!/^(02|03)[0-9a-f]{64}$/i.test(providerKey)||!/^0x[0-9a-f]{64}$/i.test(channel))throw Error('Pinned external wallet route required');
const treasuryChannel=process.env.TWILLBY_EXTERNAL_WALLET_TREASURY_CHANNEL!;
const wallet=new NativeFiberTreasury(rpc,channel,providerKey,async()=> '0','Fibd');
const db=new pg.Pool();const app=express();app.disable('x-powered-by');
app.use((req,res,next)=>{
 if(req.get('origin')!==origin)return res.status(403).json({error:'External wallet origin rejected'});
 res.set('Access-Control-Allow-Origin',origin);res.set('Vary','Origin');res.set('Cache-Control','no-store');
 if(req.method==='OPTIONS'){res.set('Access-Control-Allow-Methods','POST');res.set('Access-Control-Allow-Headers','authorization,content-type');return res.sendStatus(204);}
 const supplied=Buffer.from(req.get('authorization')?.replace(/^Bearer /,'')||''),expected=Buffer.from(secret);
 if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return res.status(401).json({error:'External wallet authorization required'});
 next();
});
app.use(express.json({limit:'16kb'}));
app.use(async(_req,_res,next)=>{try{if((await rpc('node_info',[]))?.chain_hash!=='0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19')throw Error('Wrong external wallet network');next();}catch(error){next(error);}});
app.post('/account',async(_req,res,next)=>{try{const info=await rpc('node_info',[]);res.json({publicKey:info.pubkey,custody:'External native wallet operator controls signing, recovery and withdrawal. Not a browser-held signer.'});}catch(error){next(error);}});
app.post('/invoice',async(req,res,next)=>{try{
 const amount=String(req.body.amountShannons),description=String(req.body.description);
 if(!/^[1-9]\d*$/.test(amount)||BigInt(amount)>200000000n||description.length>639||!description.startsWith('Twillby '))return res.status(400).json({error:'Invoice is outside the receiving policy'});
 const result=await rpc('new_invoice',[{amount:'0x'+BigInt(amount).toString(16),description,currency:'Fibd',expiry:'0xe10',hash_algorithm:'sha256',allow_mpp:false}]);
 res.json({invoice:result.invoice_address,paymentHash:result.invoice.data.payment_hash});
}catch(error){next(error);}});
app.post('/pay',async(req,res,next)=>{try{
 if(req.body.confirm!==true)return res.status(400).json({error:'Explicit purchase confirmation required'});
 const encoded=String(req.body.invoice||''),invoice=await wallet.decodeInvoice(encoded);
 if(invoice.destination!==providerKey||invoice.amount!=='100000000')return res.status(400).json({error:'Only the approved 1 CKB community service is authorized'});
 const client=await db.connect();let claimed=false;
 try{
  await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(171969992,4)');
  const old=await client.query('SELECT invoice,state FROM external_wallet_payments WHERE payment_hash=$1',[invoice.paymentHash]);
  if(old.rowCount){if(old.rows[0].invoice!==encoded)throw Error('Payment hash is already bound');}
  else{
   const total=await client.query("SELECT COALESCE(SUM(amount_shannons),0)::text AS total FROM external_wallet_payments WHERE state<>'failed'");
   if(BigInt(total.rows[0].total)+BigInt(invoice.amount)>100000000n)throw Error('External wallet session cap reached');
   await client.query("INSERT INTO external_wallet_payments(payment_hash,invoice,amount_shannons,state) VALUES($1,$2,$3,'dispatching')",[invoice.paymentHash,encoded,invoice.amount]);claimed=true;
  }
  await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 if(claimed){
  let result;try{result=await wallet.payAuthorized({invoice:encoded,paymentHash:invoice.paymentHash,reference:'external-purchase:'+invoice.paymentHash,destination:providerKey,asset:'CKB',amount:invoice.amount,maxFee:'0',expiresAt:invoice.expiresAt});}catch{result={state:'ambiguous' as const};}
  const noDispatch=result.state==='failed'&&(result.evidence as {notDispatched?:boolean})?.notDispatched===true;
  await db.query('UPDATE external_wallet_payments SET state=$2 WHERE payment_hash=$1',[invoice.paymentHash,noDispatch?'failed':'ambiguous']);
 }
 res.status(202).json({paymentHash:invoice.paymentHash,dispatchClaimed:claimed,state:'checking'});
}catch(error){next(error);}});
app.post('/status',async(req,res,next)=>{try{
 const hash=String(req.body.paymentHash||'');const stored=await db.query('SELECT state FROM external_wallet_payments WHERE payment_hash=$1',[hash]);
 if(!stored.rowCount)return res.status(404).json({error:'External wallet payment not found'});
 const result=await wallet.reconcile('external-purchase:'+hash,hash);
 if(['settled','failed'].includes(result.state))await db.query('UPDATE external_wallet_payments SET state=$2,fee_shannons=$3 WHERE payment_hash=$1',[hash,result.state,result.fee??null]);
 res.json({state:result.state,feeShannons:result.fee??null,paymentHash:hash});
}catch(error){next(error);}});
app.post('/channels',async(_req,res,next)=>{try{
 const result=await rpc('list_channels',[{include_closed:true}]);
 res.json({channels:result.channels.filter((item:any)=>[channel,treasuryChannel].includes(item.channel_id)).map((item:any)=>({id:item.channel_id,state:item.state?.state_name,localShannons:BigInt(item.local_balance).toString(),pendingCount:(item.pending_tlcs||[]).length,closeTransactionHash:item.shutdown_transaction_hash||null}))});
}catch(error){next(error);}});
app.post('/close',async(req,res,next)=>{try{
 if(req.body.confirm!==true)return res.status(400).json({error:'Explicit channel closure confirmation required'});
 const id=String(req.body.channelId||'');if(![channel,treasuryChannel].includes(id))return res.status(400).json({error:'Channel is outside this account session'});
 const selected=(await rpc('list_channels',[{include_closed:true}])).channels.find((item:any)=>item.channel_id===id);
 if(!selected||selected.state?.state_name!=='ChannelReady'||selected.pending_tlcs?.length)return res.status(409).json({error:'Channel must be ready with no unresolved payment'});
 const claim=await db.query("INSERT INTO external_wallet_closures(channel_id,state) VALUES($1,'claimed') ON CONFLICT DO NOTHING RETURNING channel_id",[id]);
 if(!claim.rowCount)return res.status(202).json({state:'closure-already-requested',channelId:id});
 const info=await rpc('node_info',[]);
 // The external native node signs only its own configured funding-key exit.
 try{await rpc('shutdown_channel',[{channel_id:id,close_script:info.default_funding_lock_script,fee_rate:'0x3e8',force:false}]);await db.query("UPDATE external_wallet_closures SET state='acknowledged' WHERE channel_id=$1",[id]);}catch{await db.query("UPDATE external_wallet_closures SET state='ambiguous' WHERE channel_id=$1",[id]);}
 res.status(202).json({state:'closure-requested',channelId:id,destination:info.default_funding_lock_script});
}catch(error){next(error);}});
app.use((error:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{if(error instanceof Error&&error.message==='External wallet session cap reached')return res.status(409).json({error:'External wallet session cap reached; no payment was dispatched'});return res.status(503).json({error:'External wallet request unresolved; inspect original status before retrying'});});
app.listen(18416,'127.0.0.1',()=>console.info('Constrained external wallet connector listening on loopback'));
