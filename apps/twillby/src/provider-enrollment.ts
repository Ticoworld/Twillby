import {randomUUID,createHash} from 'node:crypto';
import type {Pool} from 'pg';
import type {CommercialProviderClient} from './commerce-provider-client.js';
import type {TreasuryAdapter} from './treasury.js';
export type ApprovedProviderTransport={id:string;endpoint:string;destination:string;network:string;client:CommercialProviderClient;proof?:{asset:string;decoder:Pick<TreasuryAdapter,'decodeInvoice'>}};
export async function enrollCommerceProvider(pool:Pool,user:string,transport:ApprovedProviderTransport,accountId:string,name:string,decoder:TreasuryAdapter){
 if(!name||name.length>120)throw Error('Invalid provider name');
 // Authenticated transport is operator-pinned; callers cannot supply an arbitrary URL.
 const profile=await transport.client.request('/profile');
 const expectedAsset=transport.proof?.asset??'CKB';
 if(profile.destination!==transport.destination||profile.network!==transport.network||
    (transport.proof!==undefined&&(profile.settlementAssetId??'CKB')!==expectedAsset))throw Error('Provider transport identity mismatch');
 const nonce=randomUUID(),description='Twillby provider enrollment '+user+' '+nonce;
 const proof=await transport.client.request('/enrollment-proof',{description,...(transport.proof&&{settlementAssetId:expectedAsset})});
 const invoice=await (transport.proof?.decoder??decoder).decodeInvoice(proof.invoice);
 if(invoice.destination!==transport.destination||invoice.amount!=='1'||invoice.asset!==expectedAsset||invoice.description!==description||!invoice.createdAt||Date.parse(invoice.createdAt)<Date.now()-60000||Date.parse(invoice.createdAt)>Date.now()+2000)throw Error('Provider destination proof rejected');
 const client=await pool.connect();try{
  await client.query('BEGIN');
  const account=(await client.query("SELECT id FROM member_payment_accounts WHERE id=$1 AND member_id=$2 AND fiber_public_key=$3 AND network=$4 AND control_verified_at IS NOT NULL AND state IN ('ready','provisioning') AND superseded_at IS NULL FOR UPDATE",[accountId,user,transport.destination,transport.network])).rows[0];
  if(!account)throw Error('Verified provider account required');
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['provider-enrollment:'+transport.endpoint]);
  const approveResourceAsset=(profileId:string)=>client.query(`INSERT INTO commerce_provider_settlement_assets(profile_id,asset_id)
   VALUES($1,$2) ON CONFLICT(profile_id,asset_id) DO NOTHING`,[profileId,expectedAsset]);
  const old=(await client.query('SELECT p.*,e.owner_id,e.account_id FROM commerce_provider_profiles p LEFT JOIN commerce_provider_enrollments e ON e.profile_id=p.id WHERE p.endpoint=$1',[transport.endpoint])).rows[0];
  if(old){
   if(old.destination!==transport.destination||old.network!==transport.network||old.owner_id&&old.owner_id!==user||old.account_id&&old.account_id!==accountId)throw Error('Provider profile already assigned');
   // Legacy operator profiles may be claimed only by a control-verified destination owner.
   if(!old.owner_id)await client.query('INSERT INTO commerce_provider_enrollments(profile_id,owner_id,account_id,verification_hash) VALUES($1,$2,$3,$4)',[old.id,user,accountId,createHash('sha256').update(proof.invoice).digest('hex')]);
   if(transport.proof&&expectedAsset!=='CKB')await approveResourceAsset(old.id);
   await client.query('COMMIT');return old;
  }
  const provider=randomUUID(),id=randomUUID();
  await client.query('INSERT INTO providers(id,name,settlement_endpoint) VALUES($1,$2,$3)',[provider,name,transport.endpoint]);
  const result=(await client.query('INSERT INTO commerce_provider_profiles(id,provider_id,endpoint,destination,network,enabled) VALUES($1,$2,$3,$4,$5,true) RETURNING *',[id,provider,transport.endpoint,transport.destination,transport.network])).rows[0];
  await client.query('INSERT INTO commerce_provider_enrollments(profile_id,owner_id,account_id,verification_hash) VALUES($1,$2,$3,$4)',[id,user,accountId,createHash('sha256').update(proof.invoice).digest('hex')]);
  if(transport.proof&&expectedAsset!=='CKB')await approveResourceAsset(id);
  await client.query('COMMIT');return result;
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
