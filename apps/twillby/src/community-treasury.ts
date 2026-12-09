import {createHash,timingSafeEqual,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import type {Pool} from 'pg';
import {RemoteTreasury} from './remote-treasury.js';
import type {TreasuryAdapter} from './treasury.js';
export type EnrolledRoute={id:string;physicalId:string;genesis:string;publicKey:string;gateway:string;observerFile:string;payerFile:string;enrollmentHash:string;ownerEmail:string;custody:string;sharedWithEmails?:string[];rewardOnly?:boolean};
export class CommunityTreasuries{
 private rewards=new Map<string,TreasuryAdapter>();
 private adapters=new Map<string,TreasuryAdapter>();
 constructor(private pool:Pool,private routes:EnrolledRoute[]){
  if(new Set(routes.map(r=>r.id)).size!==routes.length)throw Error('Duplicate treasury route');
  for(const r of routes){
   if(!/^[a-z0-9-]{3,80}$/.test(r.id)||!/^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(r.gateway)||!/^[a-f0-9]{64}$/.test(r.enrollmentHash)||!r.ownerEmail||!r.custody||!r.physicalId||!/^(02|03)[a-f0-9]{64}$/.test(r.publicKey))throw Error('Invalid admitted treasury route');
   this.rewards.set(r.id,new RemoteTreasury(r.gateway,readFileSync(r.observerFile,'utf8').trim(),readFileSync(r.payerFile,'utf8').trim(),'reward'));
   this.adapters.set(r.id,new RemoteTreasury(r.gateway,readFileSync(r.observerFile,'utf8').trim(),readFileSync(r.payerFile,'utf8').trim(),'sponsored_order'));
  }
 }
 async availableRoutes(user:string,community:string){
  const member=(await this.pool.query(`SELECT u.email FROM users u
   JOIN memberships m ON m.user_id=u.id
   WHERE u.id=$1 AND m.community_id=$2 AND m.role='organizer'`,[user,community])).rows[0];
  if(!member)throw Error('Organizer access required');
  const email=member.email.toLowerCase();
  return this.routes.filter(route=>!route.rewardOnly&&
   [route.ownerEmail,...(route.sharedWithEmails??[])].some(owner=>owner.toLowerCase()===email))
   .map(route=>({id:route.id,custodyDescription:route.custody}));
 }
 async enroll(user:string,community:string,routeId:string,code:string){
  const route=this.routes.find(r=>r.id===routeId);if(!route||typeof code!=='string'||code.length>256)throw Error('Treasury enrollment rejected');
  const digest=createHash('sha256').update(code).digest();if(!timingSafeEqual(digest,Buffer.from(route.enrollmentHash,'hex')))throw Error('Treasury enrollment rejected');
  // Authenticated gateway capacity verifies native identity and canonical admission.
  const capacity=await this.adapters.get(route.id)!.capacity() as any;
  if(capacity.physicalId!==route.physicalId||capacity.identity?.genesis!==route.genesis||capacity.identity?.publicKey!==route.publicKey||capacity.identity?.asset!=='CKB')throw Error('Gateway physical identity mismatch');
  const client=await this.pool.connect();try{
   await client.query('BEGIN');
   const member=(await client.query("SELECT u.email FROM users u JOIN memberships m ON m.user_id=u.id WHERE u.id=$1 AND m.community_id=$2 AND m.role='organizer'",[user,community])).rows[0];
   const allowed=[route.ownerEmail,...(route.sharedWithEmails??[])].map(x=>x.toLowerCase());
   if(!member||!allowed.includes(member.email.toLowerCase()))throw Error('Treasury owner authorization required');
   await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['treasury-enrollment:'+route.physicalId]);
   const physical=(await client.query('SELECT * FROM physical_treasury_accounts WHERE id=$1',[route.physicalId])).rows[0];
   if(!physical?.enabled||physical.network_genesis!==route.genesis||physical.node_public_key!==route.publicKey||physical.asset!=='CKB')throw Error('Admitted treasury identity mismatch');
   const existing=(await client.query('SELECT * FROM treasury_enrollments WHERE physical_account_id=$1 AND community_id=$2',[route.physicalId,community])).rows[0];
   if(existing){await client.query('COMMIT');return existing;}
   const other=await client.query('SELECT 1 FROM treasury_accounts WHERE physical_account_id=$1 AND community_id<>$2',[route.physicalId,community]);
   if(other.rowCount&&!route.sharedWithEmails?.length)throw Error('Shared treasury requires explicit authorization');
   const treasury=randomUUID(),id=randomUUID();
   // Alias references differ, while the physical aggregate remains authoritative.
   await client.query('INSERT INTO treasury_accounts(id,community_id,custody_description,adapter_reference,physical_account_id) VALUES($1,$2,$3,$4,$5)',[treasury,community,route.custody,'enrolled:'+id,route.physicalId]);
   const row=(await client.query('INSERT INTO treasury_enrollments(id,physical_account_id,owner_id,community_id,treasury_id,route_id,custody_description) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[id,route.physicalId,user,community,treasury,route.id,route.custody])).rows[0];
   await client.query('COMMIT');return row;
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 }
 async resolve(programmeId:string,kind:'sponsored'|'reward'|'task'='sponsored'){
  const row=(await this.pool.query('SELECT e.*,t.physical_account_id AS bound_physical,a.network_genesis,a.node_public_key,a.asset FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id JOIN treasury_enrollments e ON e.treasury_id=t.id JOIN physical_treasury_accounts a ON a.id=t.physical_account_id WHERE p.id=$1',[programmeId])).rows[0];
  if(!row)return null;
  const route=this.routes.find(r=>r.id===row.route_id);
  if(!route||route.physicalId!==row.physical_account_id||row.bound_physical!==route.physicalId||row.network_genesis!==route.genesis||row.node_public_key!==route.publicKey||row.asset!=='CKB')throw Error('Treasury enrollment binding mismatch');
  const useRewardRoute=kind==='reward'||(kind==='task'&&route.rewardOnly===true);
  return (useRewardRoute?this.rewards:this.adapters).get(route.id)!;
 }
 async createProgramme(user:string,community:string,treasury:string,name:string,allocation:string){
  const enrollment=(await this.pool.query(
   "SELECT e.route_id FROM treasury_enrollments e JOIN memberships m ON m.community_id=e.community_id WHERE e.treasury_id=$1 AND e.community_id=$2 AND m.user_id=$3 AND m.role='organizer'",
   [treasury,community,user],
  )).rows[0];
  const adapter=enrollment&&this.adapters.get(enrollment.route_id);
  if(!adapter)throw Error('Enrolled treasury required');
  await adapter.capacity();
  const client=await this.pool.connect();try{await client.query('BEGIN');
   const binding=(await client.query("SELECT t.id FROM treasury_accounts t JOIN treasury_enrollments e ON e.treasury_id=t.id JOIN memberships m ON m.community_id=t.community_id WHERE t.id=$1 AND t.community_id=$2 AND m.user_id=$3 AND m.role='organizer' FOR UPDATE OF t",[treasury,community,user])).rows[0];
   if(!binding)throw Error('Enrolled treasury required');
   const id=randomUUID();await client.query("INSERT INTO programmes(id,community_id,treasury_id,name,status,allocation) VALUES($1,$2,$3,$4,'draft',$5)",[id,community,treasury,name,allocation]);await client.query('COMMIT');return {id,name,status:'draft',allocation};
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 }
}
