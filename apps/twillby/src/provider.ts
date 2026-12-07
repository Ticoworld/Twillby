import {providerConsole} from './provider-console.js';
/** Independent testnet provider. Its database and Fiber node are separate from Twillby. */
import express, {type Request,type Response,type NextFunction} from 'express';
import pg from 'pg';
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';
const {Pool}=pg; const db=new Pool(); const app=express(); app.disable('x-powered-by'); app.use(express.json({limit:'16kb'}));
const url=process.env.PROVIDER_FIBER_RPC; const tokenPath=process.env.PROVIDER_FIBER_TOKEN_FILE; const apiKeyPath=process.env.PROVIDER_API_KEY_FILE;
if(!url||!tokenPath||!apiKeyPath) throw new Error('Provider configuration missing');
const parsed=new URL(url); if(parsed.protocol!=='http:' || !['127.0.0.1','localhost','[::1]'].includes(parsed.hostname)) throw new Error('Fiber RPC must be loopback');
const rpcToken=readFileSync(tokenPath,'utf8').trim(), apiKey=readFileSync(apiKeyPath,'utf8').trim(); if(!rpcToken||apiKey.length<32)throw new Error('Provider credentials invalid');
const network=process.env.PROVIDER_NETWORK; if(!['explicit-pudge-only','explicit-devnet-only'].includes(network||''))throw new Error('Explicit test network required');
const currency=network==='explicit-devnet-only'?'Fibd':'Fibt'; const chain=network==='explicit-devnet-only'?'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19':'0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606';
const resource=process.env.PROVIDER_RESOURCE||'debugging';
if(!['debugging','community-lab'].includes(resource))throw Error('Unknown provider resource');
const resourceTitle=resource==='community-lab'?'Community experiment planning kit':'The debugging field guide';
const resourceContent=resource==='community-lab'?['Write one falsifiable learning goal and name its audience.','Design a 30-minute exercise with a concrete output members can review.','State the expected result, the observation method and one failure condition.','Pair contributors for independent reproduction before organizer review.','Publish the result, limitations and a repeatable checklist for the next cohort.']:['Reproduce the smallest failing request and record its exact inputs.','Check the service boundary: DNS, connection, authentication, then response status.','Compare timestamps and correlation IDs across client and server logs.','Test one hypothesis at a time; preserve evidence before changing state.','After a fix, repeat the original scenario and one failure-path check.'];
const price=100000000n; // One test-network CKB; no mainnet mode.
async function rpc(method:string,params:unknown[]){const response=await fetch(url!,{method:'POST',headers:{'content-type':'application/json','authorization':`Bearer ${rpcToken}`},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(15000)}); if(!response.ok)throw new Error('Fiber RPC unavailable'); const json=await response.json() as {result?:any,error?:unknown};if(json.error)throw new Error('Fiber RPC rejected request');return json.result;}
app.get('/',(_req,res)=>res.type('html').send(providerConsole));
app.use((req,res,next)=>{const raw=req.get('authorization')||'';const supplied=Buffer.from(raw.startsWith('Bearer ')?raw.slice(7):'');const expected=Buffer.from(apiKey);if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return res.status(401).json({error:'Unauthorized'});next();});
const wrap=(fn:(req:Request,res:Response)=>Promise<unknown>)=>(req:Request,res:Response,next:NextFunction)=>{fn(req,res).catch(next);};
const validId=(x:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x);
app.get('/profile',wrap(async(_req,res)=>{const info=await rpc('node_info',[]);if(info.chain_hash!==chain)throw Error('Wrong provider chain');res.json({title:resourceTitle,network:network==='explicit-devnet-only'?'Isolated devnet':'Pudge testnet',destination:info.pubkey,priceShannons:price.toString()});}));
app.get('/receipts',wrap(async(_req,res)=>res.json((await db.query('SELECT order_id,payment_hash,amount::text,state,created_at,fulfilled_at FROM provider_orders ORDER BY created_at DESC LIMIT 100')).rows)));
app.post('/orders/:id/invoice',wrap(async(req,res)=>{
 if((await rpc('node_info',[]))?.chain_hash!==chain)throw Error('Wrong provider chain');
 const id=String(req.params.id);if(!validId(id))return res.status(400).json({error:'Invalid order'});
 // Record the hash before dispatch. Never generate a second invoice for this order
 // when the first call or its acknowledgement is ambiguous.
 const secret=randomBytes(32); const hash='0x'+createHash('sha256').update(secret).digest('hex');
 const inserted=await db.query("INSERT INTO provider_orders(order_id,payment_hash,amount,state) VALUES($1,$2,$3,'creating') ON CONFLICT DO NOTHING RETURNING *",[id,hash,price.toString()]);
 if(inserted.rowCount){
  try{const result=await rpc('new_invoice',[{amount:'0x'+price.toString(16),currency,description:resourceTitle,payment_preimage:'0x'+secret.toString('hex'),hash_algorithm:'sha256',expiry:'0xe10',allow_mpp:false,allow_trampoline_routing:true}]);
   if(result?.invoice?.data?.payment_hash!==hash || BigInt(result?.invoice?.amount||0)!==price || result?.invoice?.currency!==currency || !result.invoice_address) throw new Error('Invoice mismatch');
   await db.query("UPDATE provider_orders SET state='open',invoice=$2 WHERE order_id=$1 AND state='creating'",[id,result.invoice_address]);
  }catch{secret.fill(0);return res.status(202).json({state:'ambiguous',paymentHash:hash});}finally{secret.fill(0);}
 }
 const row=(await db.query('SELECT * FROM provider_orders WHERE order_id=$1',[id])).rows[0];
 if(row.state==='creating'){
   try{const found=await rpc('get_invoice',[{payment_hash:row.payment_hash}]); if(found?.invoice_address && found?.invoice?.data?.payment_hash===row.payment_hash && BigInt(found.invoice.amount||0)===price && found.invoice.currency===currency){await db.query("UPDATE provider_orders SET state='open',invoice=$2 WHERE order_id=$1 AND state='creating'",[id,found.invoice_address]);row.invoice=found.invoice_address;row.state='open';}}catch{/* Still ambiguous; never create another invoice. */}
 }
 if(!row.invoice)return res.status(202).json({state:'ambiguous',paymentHash:row.payment_hash});
 return res.json({state:row.state,paymentHash:row.payment_hash,amount:row.amount,currency,invoice:row.invoice});
}));
app.get('/orders/:id/delivery',wrap(async(req,res)=>{
 const id=String(req.params.id);if(!validId(id))return res.status(400).json({error:'Invalid order'});
 const row=(await db.query('SELECT * FROM provider_orders WHERE order_id=$1',[id])).rows[0];if(!row)return res.status(404).json({error:'Order not found'});
 if((await rpc('node_info',[]))?.chain_hash!==chain)throw Error('Wrong provider chain');
 const actual=await rpc('get_invoice',[{payment_hash:row.payment_hash}]);
 if(actual?.status!=='Paid' || actual.invoice?.data?.payment_hash!==row.payment_hash || BigInt(actual.invoice?.amount||0)!==price || actual.invoice.currency!==currency)return res.status(409).json({state:'not-settled'});
 await db.query("UPDATE provider_orders SET state='paid',fulfilled_at=COALESCE(fulfilled_at,now()) WHERE order_id=$1",[id]);
 return res.json({state:'delivered',paymentHash:row.payment_hash,providerVerification:'Fiber get_invoice: Paid',title:resourceTitle,content:resourceContent});
}));
app.use((_err:unknown,_req:Request,res:Response,_next:NextFunction)=>res.status(503).json({error:'Provider temporarily unavailable; reconcile before retry'}));
app.listen(Number(process.env.PROVIDER_PORT||8781),'127.0.0.1',()=>console.log('Reference provider listening on loopback'));
