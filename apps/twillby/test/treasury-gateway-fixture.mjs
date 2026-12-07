// Disposable SQL/network fixture only. Never connects to Fiber.
import pg from 'pg';
import {treasuryGateway} from '../build/treasury-gateway.js';
if(process.env.PGDATABASE!=='twillby_integration_test'||process.env.TWILLBY_TEST_DATABASE!=='1')throw Error('Disposable fixture required');
const ledger=new pg.Pool(),registry=new pg.Pool({database:'twillby_integration_provider_test'});
const physicalId=process.env.GATEWAY_FIXTURE_PHYSICAL_ID;
const identity={genesis:'fixture-'+physicalId,publicKey:'02'+'12'.repeat(32),asset:'CKB'};
const base={
 capacity:async()=>({available:'1000',reserved:'0',observedAt:new Date().toISOString()}),
 decodeInvoice:async()=>({paymentHash:'0x'+'00'.repeat(32),destination:identity.publicKey,amount:'60',asset:'CKB',expiresAt:new Date(Date.now()+60000).toISOString()}),
 payAuthorized:async input=>{
  const row=(await ledger.query('UPDATE treasury_gateway_fixture_dispatches SET calls=calls+1 WHERE physical_id=$1 AND payment_hash=$2 RETURNING status',[physicalId,input.paymentHash])).rows[0];
  if(row?.status==='interrupt')return await new Promise(()=>{});
  return {state:'ambiguous',evidence:{paymentHash:input.paymentHash}};
 },
 reconcile:async(_reference,hash)=>{
  const row=(await ledger.query('SELECT status FROM treasury_gateway_fixture_dispatches WHERE physical_id=$1 AND payment_hash=$2',[physicalId,hash])).rows[0];
  return row?.status==='settled'?{state:'settled',fee:'2',evidence:{paymentHash:hash}}:row?.status==='failed'?{state:'failed',evidence:{paymentHash:hash}}:{state:'pending',evidence:{paymentHash:hash}};
 },
};
const observe=async()=>{
 const result=await ledger.query("SELECT COUNT(*)::int AS count FROM treasury_gateway_fixture_dispatches WHERE physical_id=$1 AND status='settled' AND calls>0",[physicalId]);
 return {availableShannons:(1000n-BigInt(result.rows[0].count)*62n).toString(),observedAt:new Date().toISOString()};
};
const server=treasuryGateway({ledger,registry,identity,physicalId,publicKey:process.env.GATEWAY_FIXTURE_PUBLIC_KEY,sponsored:base,observe}).listen(0,'127.0.0.1',()=>process.send?.({port:server.address().port}));
process.on('message',message=>{if(message==='close')server.close(()=>{void Promise.all([ledger.end(),registry.end()]).then(()=>process.exit(0));});});
