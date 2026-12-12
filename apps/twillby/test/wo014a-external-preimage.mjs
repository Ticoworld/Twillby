import assert from 'node:assert/strict';
import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {NativeFiberTreasury} from '../build/native-treasury.js';

if(process.env.TWILLBY_WO014A_NATIVE!=='1'||!process.argv.includes('--external-preimage'))
 throw Error('Explicit isolated WO-014A qualification required');

const rpc=port=>async(method,params)=>{
 const res=await fetch('http://127.0.0.1:'+port,{method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(10000)});
 const body=await res.json();
 if(!res.ok||body.error)throw Error(method+' failed on the isolated node');
 return body.result;
};
const chain=rpc(19441), payer=rpc(19443), provider=rpc(19444);
const genesis=await chain('get_block_hash',['0x0']);
assert.equal(genesis,'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19');
const channelId='0xb785449b7fea02c23653a39f41aa24ba16c511c0b3e99f9a0e99e64bfa7e2f38';
const {channels}=await payer('list_channels',[{only_pending:false}]);
assert.equal(channels.length,1);
assert.equal(channels[0].channel_id,channelId);
const destination=channels[0].pubkey.replace(/^0x/,'');
const treasury=new NativeFiberTreasury(payer,channelId,destination,async()=>'0','Fibd');
await treasury.capacity();

const secret=randomBytes(32);
const hash='0x'+createHash('sha256').update(secret).digest('hex');
const reference=randomUUID();
const invoiceStatus=async()=> (await provider('get_invoice',[{payment_hash:hash}])).status;
async function wait(read,predicate){
 for(let i=0;i<60;i++){
  const value=await read();
  if(predicate(value))return value;
  await delay(200);
 }
 throw Error('Original payment remains unresolved: '+hash);
}
try{
 const invoice=await provider('new_invoice',[{amount:'0x186a0',currency:'Fibd',description:'WO-014A external preimage '+reference,
  hash_algorithm:'sha256',payment_hash:hash,expiry:'0x258',final_expiry_delta:'0x927c0'}]);
 const terms=await treasury.decodeInvoice(invoice.invoice_address);
 assert.equal(terms.paymentHash,hash);
 assert.equal(terms.destination,destination);
 assert.equal(terms.amount,'100000');
 console.log(JSON.stringify({phase:'invoice',hash,genesis,channelId}));
 const sent=await treasury.payAuthorized({invoice:invoice.invoice_address,paymentHash:hash,reference,destination,asset:'CKB',
  amount:terms.amount,maxFee:'0',expiresAt:terms.expiresAt});
 assert.notEqual(sent.state,'failed');
 await wait(invoiceStatus,state=>state==='Received');
 await delay(900);
 assert.equal(await invoiceStatus(),'Received');
 const senderBefore=await payer('get_payment',[{payment_hash:hash}]);
 assert.equal(senderBefore.status,'Inflight');
 await provider('settle_invoice',[{payment_hash:hash,payment_preimage:'0x'+secret.toString('hex')}]);
 const reconciled=await wait(()=>treasury.reconcile(reference,hash),result=>result.state==='settled');
 assert.equal(await invoiceStatus(),'Paid');
 assert.equal(reconciled.fee,'0');
 console.log(JSON.stringify({phase:'settled',hash,genesis,channelId,principal:'100000',fee:reconciled.fee,
  before:{payer:'Inflight',provider:'Received'},after:{payer:'Success',provider:'Paid'}}));
}finally{
 secret.fill(0);
 if(await invoiceStatus().catch(()=>null)==='Received')await provider('cancel_invoice',[{payment_hash:hash}]);
}
