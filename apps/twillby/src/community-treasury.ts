import {createHash,timingSafeEqual,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import type {Pool} from 'pg';
import {RemoteTreasury} from './remote-treasury.js';
import {activationTransaction} from './customer-activation.js';
import {testNetwork} from './test-network.js';
import type {TreasuryAdapter} from './treasury.js';
export type EnrolledRoute={id:string;physicalId:string;genesis:string;publicKey:string;gateway:string;observerFile:string;payerFile:string;enrollmentHash:string;ownerEmail:string;ownerUserId?:string;claimByVerifiedSigner?:boolean;custody:string;sharedWithEmails?:string[];rewardOnly?:boolean;assetId?:string;pudgeDepositAddress?:string};
const grantOption = 'twillby-pudge-commerce';
const grantCustody = 'Shared operator-held Pudge test CKB. This grant authorizes sponsored commerce for one campaign.';
type GrantPolicy = {routeId:string;provider:string;perFounder:bigint;total:bigint;custody:string};
export class DedicatedFundingUnavailable extends Error {}

export class CommunityTreasuries{
 private rewards=new Map<string,TreasuryAdapter>();
 private adapters=new Map<string,RemoteTreasury>();
 constructor(private pool:Pool,private routes:EnrolledRoute[]){
  if(new Set(routes.map(r=>r.id)).size!==routes.length)throw Error('Duplicate treasury route');
  for(const r of routes){
   if(!/^[a-z0-9-]{3,80}$/.test(r.id)||!/^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(r.gateway)||!/^[a-f0-9]{64}$/.test(r.enrollmentHash)||!r.ownerEmail||!r.custody||!r.physicalId||!/^(02|03)[a-f0-9]{64}$/.test(r.publicKey))throw Error('Invalid admitted treasury route');
   if(r.pudgeDepositAddress&&(!/^ckt1[023456789acdefghjklmnpqrstuvwxyz]{40,120}$/.test(r.pudgeDepositAddress)||r.rewardOnly||r.sharedWithEmails?.length))
    throw Error('Invalid dedicated Pudge deposit configuration');
   if(r.ownerUserId&&(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(r.ownerUserId)||
    !r.pudgeDepositAddress||r.sharedWithEmails?.length))throw Error('Invalid assigned treasury owner');
   if(r.claimByVerifiedSigner&&(r.ownerUserId||!r.pudgeDepositAddress||r.rewardOnly||
    r.sharedWithEmails?.length||r.genesis!==testNetwork('explicit-pudge-only').genesis||
    routes.some(other=>other!==r&&other.physicalId===r.physicalId)))
    throw Error('Invalid signer-claimable treasury configuration');
   this.rewards.set(r.id,new RemoteTreasury(r.gateway,readFileSync(r.observerFile,'utf8').trim(),readFileSync(r.payerFile,'utf8').trim(),'reward'));
   this.adapters.set(r.id,new RemoteTreasury(r.gateway,readFileSync(r.observerFile,'utf8').trim(),readFileSync(r.payerFile,'utf8').trim(),'sponsored_order'));
  }
 }
 proofDecoder(routeId:string){
  const route=this.routes.find(item=>item.id===routeId&&!item.rewardOnly);
  if(!route)throw Error('Provider enrollment proof treasury unavailable');
  return {asset:route.assetId??'CKB',genesis:route.genesis,decoder:this.adapters.get(route.id)!};
 }

 private async organizerIdentity(db:Pick<Pool,'query'>,user:string,community:string,lock=false){
  return (await db.query(`SELECT u.email FROM users u JOIN memberships m ON m.user_id=u.id
   WHERE u.id=$1 AND m.community_id=$2 AND m.role='organizer'${lock?' FOR SHARE OF m,u':''}`,[user,community])).rows[0];
 }

 private async verifiedPudgeSigner(db:Pick<Pool,'query'>,user:string,lock=false){
  const account=(await db.query(`SELECT lower(fiber_public_key) AS signer FROM member_payment_accounts
   WHERE member_id=$1 AND network='pudge-testnet' AND account_kind='external_fiber'
   AND superseded_at IS NULL AND control_verified_at IS NOT NULL AND state IN ('ready','provisioning')
   ${lock?'FOR SHARE':''}`,[user])).rows[0];
  return account?.signer as string|undefined;
 }

 private grantPolicy():GrantPolicy|undefined{
  const routeId=process.env.TWILLBY_TESTNET_GRANT_ROUTE;
  if(!routeId||process.env.TWILLBY_ENABLE_COMMERCIAL_SERVICES!=='explicit-pudge-only')return undefined;
  const provider=process.env.TWILLBY_TESTNET_GRANT_PROVIDER??'';
  if(!/^(02|03)[a-f0-9]{64}$/.test(provider)||
    !this.routes.some(r=>r.id===routeId&&!r.rewardOnly&&!r.claimByVerifiedSigner&&(r.assetId??'CKB')==='CKB'))throw Error('Invalid testnet funding configuration');
  const legacyReviewDatabase = process.env.PGPORT === '55440' &&
    ['twillby_product_review_test', 'twillby_frontend_review_test'].includes(process.env.PGDATABASE ?? '');
  const portableReviewDatabase = process.env.PGPORT === '55446' &&
    process.env.PGDATABASE === 'twillby_submission_review_test' && process.env.TWILLBY_PORTABLE_REVIEW === '1';
  const simulated = process.env.NODE_ENV === 'test' && process.env.TWILLBY_TEST_DATABASE === '1' &&
    process.env.PGHOST === '127.0.0.1' && process.env.TWILLBY_LOCAL_PRODUCT_FIXTURE === '1' &&
    (legacyReviewDatabase || portableReviewDatabase);
  if(simulated)return {routeId,provider,perFounder:100_000_000_000n,total:2_000_000_000_000n,
   custody:'Shared simulated test funds for one local campaign.'};
  return {routeId,provider,perFounder:500000n,total:10000000n,custody:grantCustody};
 }

 async fundingOptions(user:string,community:string){
  const allowed=await this.pool.query(`SELECT 1 FROM memberships
   WHERE user_id=$1 AND community_id=$2 AND role='organizer'`,[user,community]);
  if(!allowed.rowCount)throw Error('Organizer access required');
  const policy=this.grantPolicy();
  const operator={id:'operator_code',kind:'operator_code',label:'Connect an admitted treasury',
   description:'Use the enrollment code issued for your treasury.',max_allocation_shannons:null,already_used:false};
  if(!policy)return {options:[operator]};
  const route=this.routes.find(item=>item.id===policy.routeId)!;
  const usage=(await this.pool.query(`SELECT COALESCE(sum(allocation),0)::text AS total,
   COALESCE(bool_or(organizer_id=$1 OR community_id=$2),false) AS used
   FROM testnet_funding_grants WHERE physical_account_id=$3`,[user,community,route.physicalId])).rows[0];
  const remaining=policy.total-BigInt(usage.total);
  const cap=remaining<=0n?0n:remaining<policy.perFounder?remaining:policy.perFounder;
  return {options:[{id:grantOption,kind:'testnet_grant',label:'Use Twillby testnet funding',
   description:policy.custody,max_allocation_shannons:cap.toString(),already_used:usage.used},operator]};
 }

 async claimFunding(user:string,community:string,input:{optionId:unknown;allocation:unknown;key:unknown}){
  const {optionId,allocation,key}=input;
  const policy=this.grantPolicy();
  if(!policy||optionId!==grantOption)throw Error('Testnet funding unavailable');
  if(typeof allocation!=='string'||!/^[1-9][0-9]{0,18}$/.test(allocation)||
    typeof key!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(key))throw Error('Invalid activation input');
  const amount=BigInt(allocation);
  if(amount>policy.perFounder)throw Error('Testnet funding limit exceeded');
  const route=this.routes.find(item=>item.id===policy.routeId)!;
  await this.fundingOptions(user,community);
  const receipt=`SELECT g.*,t.custody_description,a.node_public_key,a.network_genesis
   FROM testnet_funding_grants g JOIN treasury_accounts t ON t.id=g.treasury_id
   JOIN physical_treasury_accounts a ON a.id=g.physical_account_id
   WHERE g.organizer_id=$1 OR g.community_id=$2`;
  const existingResult=(rows:any[])=>{
   const existing=rows[0];
   if(!existing)return;
   if(rows.length!==1||existing.organizer_id!==user||existing.community_id!==community||
     existing.request_key!==key||existing.allocation!==allocation)throw Error('Testnet funding already claimed');
   return {treasury_id:existing.treasury_id,custody_description:existing.custody_description,
    node_public_key:existing.node_public_key,network_genesis:existing.network_genesis};
  };
  const replay=existingResult((await this.pool.query(receipt,[user,community])).rows);
  if(replay)return replay;

  const capacity=await this.adapters.get(route.id)!.capacity(policy.provider) as any;
  if(capacity.physicalId!==route.physicalId||capacity.identity?.genesis!==route.genesis||
     capacity.identity?.publicKey!==route.publicKey||capacity.identity?.asset!==(route.assetId??'CKB'))
    throw Error('Testnet funding unavailable');
  return activationTransaction(this.pool,async client=>{
   await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['treasury-enrollment:'+route.physicalId]);
   const prior=existingResult((await client.query(receipt,[user,community])).rows);
   if(prior)return prior;
   const membership=await client.query(`SELECT 1 FROM memberships
    WHERE user_id=$1 AND community_id=$2 AND role='organizer' FOR SHARE`,[user,community]);
   if(!membership.rowCount)throw Error('Organizer access required');
   const physical=(await client.query(`SELECT enabled,network_genesis,node_public_key FROM physical_treasury_accounts
    WHERE id=$1`,[route.physicalId])).rows[0];
   if(!physical?.enabled||physical.network_genesis!==route.genesis||physical.node_public_key!==route.publicKey||
      !Number.isFinite(Date.parse(capacity.observedAt))||Date.now()-Date.parse(capacity.observedAt)>15000)
    throw Error('Testnet funding unavailable');
   const usage=(await client.query(`SELECT COALESCE(sum(allocation),0)::text AS total
    FROM testnet_funding_grants WHERE physical_account_id=$1`,[route.physicalId])).rows[0];
   if(amount+BigInt(usage.total)>policy.total||amount+BigInt(usage.total)>BigInt(capacity.available))
    throw Error('Testnet funding limit exceeded');
   const enrolled=await client.query(`SELECT 1 FROM treasury_enrollments
    WHERE community_id=$1 AND physical_account_id=$2`,[community,route.physicalId]);
   if(enrolled.rowCount)throw Error('Testnet funding already claimed');
   const id=randomUUID(),treasury=randomUUID();
   await client.query(`INSERT INTO treasury_accounts(id,community_id,custody_description,adapter_reference,physical_account_id)
    VALUES($1,$2,$3,$4,$5)`,[treasury,community,policy.custody,'enrolled:'+id,route.physicalId]);
   await client.query(`INSERT INTO treasury_enrollments(id,physical_account_id,owner_id,community_id,treasury_id,route_id,custody_description)
    VALUES($1,$2,$3,$4,$5,$6,$7)`,[id,route.physicalId,user,community,treasury,route.id,policy.custody]);
   await client.query(`INSERT INTO testnet_funding_grants(treasury_id,organizer_id,community_id,physical_account_id,allocation,request_key)
    VALUES($1,$2,$3,$4,$5,$6)`,[treasury,user,community,route.physicalId,allocation,key]);
   return {treasury_id:treasury,custody_description:policy.custody,node_public_key:route.publicKey,network_genesis:route.genesis};
  });
 }

 async availableRoutes(user:string,community:string){
  const member=await this.organizerIdentity(this.pool,user,community);
  if(!member)throw Error('Organizer access required');
  const email=member.email.toLowerCase();
  const signer=this.routes.some(route=>route.claimByVerifiedSigner)?await this.verifiedPudgeSigner(this.pool,user):undefined;
  return this.routes.filter(route=>!route.rewardOnly&&
   (route.claimByVerifiedSigner?route.publicKey===signer:route.ownerUserId?route.ownerUserId===user:
    [route.ownerEmail,...(route.sharedWithEmails??[])].some(owner=>owner.toLowerCase()===email)))
   .map(route=>({id:route.id,custodyDescription:route.custody,settlementAssetId:route.assetId??'CKB',enrollmentCodeRequired:!route.ownerUserId&&!route.claimByVerifiedSigner,
    ...(route.pudgeDepositAddress&&{pudgeDepositAddress:route.pudgeDepositAddress})}));
 }
 async dedicatedFunding(user:string,community:string,treasuryId:string){
  const routes=await this.availableRoutes(user,community);
  const enrollment=(await this.pool.query(`SELECT route_id,physical_account_id FROM treasury_enrollments
   WHERE treasury_id=$1 AND community_id=$2`,[treasuryId,community])).rows[0];
  const route=this.routes.find(item=>item.id===enrollment?.route_id&&item.physicalId===enrollment.physical_account_id);
  if(!route||(!route.pudgeDepositAddress&&(route.assetId??'CKB')==='CKB')||!routes.some(item=>item.id===route.id))return null;
  const view=await this.adapters.get(route.id)!.capacity().catch((cause:unknown)=>{
   throw new DedicatedFundingUnavailable('Dedicated treasury capacity unavailable',{cause});
  });
  const age=Date.now()-Date.parse(view.observedAt);
  if(view.physicalId!==route.physicalId||view.identity?.genesis!==route.genesis||
    view.identity?.publicKey!==route.publicKey||view.identity?.asset!==(route.assetId??'CKB')||
    !Number.isFinite(age)||age>15000||age< -2000||
    !/^\d+$/.test(view.available)||!/^\d+$/.test(view.reserved))
   throw new DedicatedFundingUnavailable('Dedicated treasury capacity unavailable');
  const ledger=(await this.pool.query(`SELECT COUNT(*)::int AS "programmeCount",
    COALESCE(SUM(p.allocation),0)::text AS "allocatedShannons",
    COALESCE(SUM(p.reserved),0)::text AS "checkoutReservedShannons",
    COALESCE(SUM(p.task_reserved),0)::text AS "benefitAndRewardReservedShannons",
    COALESCE(SUM(p.spent),0)::text AS "settledShannons",
    COALESCE(SUM(GREATEST(p.allocation::numeric-p.reserved-p.task_reserved-p.spent,0)),0)::text AS "unusedProgrammeShannons"
   FROM programmes p JOIN memberships m ON m.community_id=p.community_id
   WHERE p.treasury_id=$1 AND p.community_id=$2 AND m.user_id=$3 AND m.role='organizer'`,
   [treasuryId,community,user])).rows[0];
  if((route.assetId??'CKB')!=='CKB')return {network:'pudge',settlementAssetId:route.assetId,
   depositAddress:route.pudgeDepositAddress,custodyDescription:route.custody,available:view.available,
   reserved:view.reserved,settled:ledger.settledShannons,chainCapacity:null,observedAt:view.observedAt,
   programmeLedger:{programmeCount:ledger.programmeCount,allocatedUnits:ledger.allocatedShannons,checkoutReservedUnits:ledger.checkoutReservedShannons,
    benefitAndRewardReservedUnits:ledger.benefitAndRewardReservedShannons,settledUnits:ledger.settledShannons,unusedProgrammeUnits:ledger.unusedProgrammeShannons}};
  return {network:'pudge',asset:'CKB',settlementAssetId:'CKB',pudgeDepositAddress:route.pudgeDepositAddress,
   available:view.available,reserved:view.reserved,settled:ledger.settledShannons,chainCapacity:null,
   custodyDescription:route.custody,availableShannons:view.available,reservedShannons:view.reserved,
   observedAt:view.observedAt,programmeLedger:ledger};
 }
 async enroll(user:string,community:string,routeId:string,code?:string){
  const route=this.routes.find(r=>r.id===routeId);
  if(!route||(code!==undefined&&code.length>256))throw Error('Treasury enrollment rejected');
  const codeRequired=!route.ownerUserId&&!route.claimByVerifiedSigner;
  if(codeRequired&&typeof code!=='string')throw Error('Treasury enrollment rejected');
  const allowed=[route.ownerEmail,...(route.sharedWithEmails??[])].map(email=>email.toLowerCase());
  const authorize=async(db:Pick<Pool,'query'>,lock=false)=>{
   const member=await this.organizerIdentity(db,user,community,lock);
   if(!member)throw Error('Organizer access required');
   if(route.claimByVerifiedSigner){
    if(await this.verifiedPudgeSigner(db,user,lock)!==route.publicKey)throw Error('Organizer access required');
   }else if(route.ownerUserId?route.ownerUserId!==user:!allowed.includes(member.email.toLowerCase())){
    throw Error('Organizer access required');
   }
  };
  await authorize(this.pool);
  if(codeRequired){
   const digest=createHash('sha256').update(code!).digest();
   if(!timingSafeEqual(digest,Buffer.from(route.enrollmentHash,'hex')))throw Error('Treasury enrollment rejected');
  }
  // Authenticated gateway capacity verifies native identity and canonical admission.
  const capacity=await this.adapters.get(route.id)!.capacity() as any;
  if(capacity.physicalId!==route.physicalId||capacity.identity?.genesis!==route.genesis||capacity.identity?.publicKey!==route.publicKey||capacity.identity?.asset!==(route.assetId??'CKB'))throw Error('Gateway physical identity mismatch');
  if(route.claimByVerifiedSigner){
   const age=Date.now()-Date.parse(capacity.observedAt);
   if(!Number.isFinite(age)||age>15000||age< -2000)throw Error('Treasury capacity is not verified');
  }
  const client=await this.pool.connect();try{
   await client.query('BEGIN');
   await authorize(client,true);
   await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['treasury-enrollment:'+route.physicalId]);
   const physical=(await client.query('SELECT * FROM physical_treasury_accounts WHERE id=$1',[route.physicalId])).rows[0];
   if(!physical?.enabled||physical.network_genesis!==route.genesis||physical.node_public_key!==route.publicKey||physical.asset!==(route.assetId??'CKB'))throw Error('Admitted treasury identity mismatch');
   const existing=(await client.query('SELECT * FROM treasury_enrollments WHERE physical_account_id=$1 AND community_id=$2',[route.physicalId,community])).rows[0];
   if(existing){
    if(route.claimByVerifiedSigner&&existing.owner_id!==user)throw Error('Treasury already assigned');
    await client.query('COMMIT');return existing;
   }
   const other=await client.query('SELECT 1 FROM treasury_accounts WHERE physical_account_id=$1 AND community_id<>$2',[route.physicalId,community]);
   if(other.rowCount&&!route.sharedWithEmails?.length)throw Error('Shared treasury requires explicit authorization');
   const treasury=randomUUID(),id=randomUUID();
   // Alias references differ, while the physical aggregate remains authoritative.
   await client.query('INSERT INTO treasury_accounts(id,community_id,custody_description,adapter_reference,physical_account_id,settlement_asset_id) VALUES($1,$2,$3,$4,$5,$6)',[treasury,community,route.custody,'enrolled:'+id,route.physicalId,route.assetId??'CKB']);
   const row=(await client.query('INSERT INTO treasury_enrollments(id,physical_account_id,owner_id,community_id,treasury_id,route_id,custody_description) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[id,route.physicalId,user,community,treasury,route.id,route.custody])).rows[0];
   await client.query('COMMIT');return row;
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 }
 async resolve(programmeId:string,kind:'sponsored'|'reward'|'task'|'budget'='sponsored'){
  const row=(await this.pool.query('SELECT e.*,g.treasury_id IS NOT NULL AS testnet_grant,t.physical_account_id AS bound_physical,a.network_genesis,a.node_public_key,a.asset FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id JOIN treasury_enrollments e ON e.treasury_id=t.id JOIN physical_treasury_accounts a ON a.id=t.physical_account_id LEFT JOIN testnet_funding_grants g ON g.treasury_id=t.id WHERE p.id=$1',[programmeId])).rows[0];
  if(!row)return null;
  const route=this.routes.find(r=>r.id===row.route_id);
  if(!route||route.physicalId!==row.physical_account_id||row.bound_physical!==route.physicalId||row.network_genesis!==route.genesis||row.node_public_key!==route.publicKey||row.asset!==(route.assetId??'CKB'))throw Error('Treasury enrollment binding mismatch');
  if((row.testnet_grant||row.asset!=='CKB')&&(kind==='reward'||kind==='task'))throw Error('Testnet grants support sponsored commerce');
  const useRewardRoute=kind==='reward'||((kind==='task'||kind==='budget')&&route.rewardOnly===true);
  return (useRewardRoute?this.rewards:this.adapters).get(route.id)!;
 }
 async createProgramme(user:string,community:string,treasury:string,name:string,allocation:string,assetId?:string){
  const enrollment=(await this.pool.query(
   "SELECT e.route_id FROM treasury_enrollments e JOIN memberships m ON m.community_id=e.community_id WHERE e.treasury_id=$1 AND e.community_id=$2 AND m.user_id=$3 AND m.role='organizer'",
   [treasury,community,user],
  )).rows[0];
  const adapter=enrollment&&this.adapters.get(enrollment.route_id);
  if(!adapter)throw Error('Enrolled treasury required');
  await adapter.capacity();
  const client=await this.pool.connect();try{await client.query('BEGIN');
   const binding=(await client.query("SELECT t.id,t.settlement_asset_id FROM treasury_accounts t JOIN treasury_enrollments e ON e.treasury_id=t.id JOIN memberships m ON m.community_id=t.community_id WHERE t.id=$1 AND t.community_id=$2 AND m.user_id=$3 AND m.role='organizer' FOR UPDATE OF t",[treasury,community,user])).rows[0];
   if(!binding||(assetId!==undefined&&assetId!==binding.settlement_asset_id))throw Error('Enrolled treasury required');
   const id=randomUUID();await client.query("INSERT INTO programmes(id,community_id,treasury_id,name,status,allocation,settlement_asset_id) VALUES($1,$2,$3,$4,'draft',$5,$6)",[id,community,treasury,name,allocation,binding.settlement_asset_id]);await client.query('COMMIT');return {id,name,status:'draft',allocation,settlementAssetId:binding.settlement_asset_id};
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 }
}
