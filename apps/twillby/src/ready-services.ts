import {randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';

/** Guides only: they need nobody online, so a listing cannot promise attention the expert did not agree to give. */
const listed=`SELECT o.id,o.title,o.brief,o.rate_shannons,o.programme_id,o.profile_id,o.host_id,o.host_account_id,
   o.unit_seconds,o.review_seconds,o.outcome_authority,o.requirements,o.resource_id,u.display_name AS host,p.settlement_asset_id
 FROM commerce_ready_services r
 JOIN commerce_offers o ON o.id=r.offer_id AND o.host_id=r.host_id AND o.kind='resource' AND o.state='published'
 JOIN programmes p ON p.id=o.programme_id
 JOIN users u ON u.id=o.host_id
 JOIN commerce_provider_profiles pr ON pr.id=o.profile_id AND pr.enabled
 JOIN member_payment_accounts a ON a.id=o.host_account_id AND a.member_id=o.host_id AND a.network=pr.network
  AND a.fiber_public_key=pr.destination AND a.control_verified_at IS NOT NULL AND a.state<>'closed'`;
/** Same asset rule as publishing: CKB, or an asset the payout account is approved to receive for guides. */
const payable=`($2='CKB' OR EXISTS(SELECT 1 FROM commerce_provider_profiles x JOIN commerce_provider_settlement_assets s ON s.profile_id=x.id
   JOIN settlement_assets asset ON asset.id=s.asset_id AND asset.enabled WHERE x.id=o.profile_id AND x.network='pudge-testnet' AND s.asset_id=$2))`;

async function campaign(client:Pick<Pool,'query'>,user:string,programme:string){
 const row=(await client.query(`SELECT p.community_id,p.settlement_asset_id,p.status FROM programmes p
  JOIN memberships m ON m.community_id=p.community_id AND m.user_id=$2 AND m.role='organizer' WHERE p.id=$1`,[programme,user])).rows[0];
 if(!row)throw Error('Organizer access required');
 return row as {community_id:string;settlement_asset_id:string;status:string};
}

export async function setReadyService(pool:Pool,user:string,offer:string,ready:boolean){
 const own=(await pool.query("SELECT kind,state FROM commerce_offers WHERE id=$1 AND host_id=$2",[offer,user])).rows[0];
 if(!own)throw Error('Commercial offer not found');
 if(!ready){await pool.query('DELETE FROM commerce_ready_services WHERE offer_id=$1 AND host_id=$2',[offer,user]);return {ready:false};}
 if(own.kind!=='resource'||own.state!=='published')throw Error('Only a published guide can be offered to new businesses');
 await pool.query('INSERT INTO commerce_ready_services(offer_id,host_id) VALUES($1,$2) ON CONFLICT(offer_id) DO NOTHING',[offer,user]);
 return {ready:true};
}

export async function myReadyServices(pool:Pool,user:string){
 return (await pool.query('SELECT offer_id FROM commerce_ready_services WHERE host_id=$1',[user])).rows.map(row=>row.offer_id as string);
}

export async function listReadyServices(pool:Pool,user:string,programme:string){
 const target=await campaign(pool,user,programme);
 const rows=(await pool.query(`${listed} WHERE p.settlement_asset_id=$2 AND ${payable} AND o.programme_id<>$1 AND o.host_id<>$3
   AND NOT EXISTS(SELECT 1 FROM commerce_offers mine WHERE mine.programme_id=$1 AND mine.resource_id=o.resource_id AND mine.state<>'closed')
  ORDER BY r.listed_at,o.id`,[programme,target.settlement_asset_id,user])).rows;
 // One entry per guide, however many campaigns it is already listed from. No payout or account details leave the server.
 return rows.filter((row,i)=>rows.findIndex(other=>other.resource_id===row.resource_id)===i)
  .map(row=>({id:row.id as string,title:row.title as string,brief:row.brief as string,host:row.host as string,rate:String(row.rate_shannons),settlementAssetId:row.settlement_asset_id as string}));
}

export async function addReadyService(pool:Pool,user:string,programme:string,offer:string){
 const client:PoolClient=await pool.connect();
 try{
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['ready-service:'+programme]);
  const target=await campaign(client,user,programme);
  if(target.status!=='published')throw Error('Open the campaign before adding a service');
  // The consent row is locked so a withdrawal cannot slip between the check and the copy.
  const source=(await client.query(`${listed} WHERE o.id=$1 AND p.settlement_asset_id=$2 AND ${payable} FOR SHARE OF r`,[offer,target.settlement_asset_id])).rows[0];
  if(!source||source.host_id===user)throw Error('That service is no longer available');
  const existing=(await client.query("SELECT * FROM commerce_offers WHERE programme_id=$1 AND resource_id=$2 AND state<>'closed'",[programme,source.resource_id])).rows[0];
  if(existing){await client.query('COMMIT');return existing;}
  await client.query("INSERT INTO memberships(community_id,user_id,role) VALUES($1,$2,'member') ON CONFLICT DO NOTHING",[target.community_id,source.host_id]);
  const id=randomUUID();
  await client.query(`INSERT INTO commerce_offers(id,programme_id,profile_id,host_id,host_account_id,kind,title,brief,rate_shannons,unit_seconds,max_units,review_seconds,outcome_authority,requirements,resource_id)
   VALUES($1,$2,$3,$4,$5,'resource',$6,$7,$8,$9,1,$10,$11,$12,$13)`,
   [id,programme,source.profile_id,source.host_id,source.host_account_id,source.title,source.brief,source.rate_shannons,source.unit_seconds,source.review_seconds,source.outcome_authority,JSON.stringify(source.requirements),source.resource_id]);
  const added=(await client.query("UPDATE commerce_offers SET state='published' WHERE id=$1 RETURNING *",[id])).rows[0];
  await client.query('COMMIT');return added;
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
