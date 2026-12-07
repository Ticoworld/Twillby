import {AccessToken,RoomServiceClient,WebhookReceiver} from 'livekit-server-sdk';
import {createHash} from 'node:crypto';
import {publicMediaReady} from './public-media.js';
import type {Pool} from 'pg';
import type {MediaRooms,MediaParticipant} from './commercial-provider-service.js';

export class LiveSessionMedia implements MediaRooms {
 private rooms:RoomServiceClient;private receiver:WebhookReceiver;
 constructor(private pool:Pool,private url:string,private key:string,private secret:string){
  const parsed=new URL(url);if(!['ws:','wss:'].includes(parsed.protocol))throw Error('LiveKit websocket URL required');
  this.rooms=new RoomServiceClient(url.replace(/^ws/,'http'),key,secret);this.receiver=new WebhookReceiver(key,secret);
 }
 async ensure(name:string){await this.rooms.createRoom({name,maxParticipants:20,emptyTimeout:30,departureTimeout:10});}
 async publicReady(){return publicMediaReady(this.url,()=>this.rooms.listRooms());}
 async participants(name:string):Promise<MediaParticipant[]>{
  try{return (await this.rooms.listParticipants(name)).map(item=>({identity:item.identity,sid:item.sid,state:item.state,tracks:item.tracks.map(track=>({muted:track.muted,type:track.type}))}));}
  catch(error){if((error as {code?:string}).code==='not_found')return [];throw error;}
 }
 async close(name:string){try{await this.rooms.deleteRoom(name);}catch(error){if((error as {code?:string}).code!=='not_found')throw error;}}
 async token(agreementId:string,identity:string,displayName?:string){
  const client=await this.pool.connect();try{
   await client.query('BEGIN');const agreement=(await client.query('SELECT * FROM provider_commerce_agreements WHERE id=$1 FOR UPDATE',[agreementId])).rows[0];
   if(!agreement||agreement.stopped_at||![agreement.host_identity,agreement.member_identity].includes(identity)||agreement.kind!=='session')throw Error('Session access unavailable');
   await this.ensure(agreement.room_name);
   const name=typeof displayName==='string'&&displayName.trim()?displayName.trim().slice(0,80):identity===agreement.host_identity?'Session host':'Community member';
   const token=new AccessToken(this.key,this.secret,{identity,name,ttl:30});
   token.addGrant({roomJoin:true,room:agreement.room_name,canPublish:true,canSubscribe:true,canPublishData:true,roomCreate:false,roomAdmin:false,roomRecord:false});
   const encoded=await token.toJwt();await client.query('COMMIT');return {url:this.url,token:encoded,room:agreement.room_name,joinExpiresInSeconds:30};
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 }
 async webhook(raw:string,authorization:string|undefined){
  const event=await this.receiver.receive(raw,authorization);if(!event.id)throw Error('Media event identifier required');
  const digest=createHash('sha256').update(raw).digest('hex');
  const inserted=await this.pool.query('INSERT INTO provider_media_events(id,event_type,room_name,event_at,digest) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id',[event.id,event.event,event.room?.name??null,event.createdAt?new Date(Number(event.createdAt)*1000):null,digest]);
  if(!inserted.rowCount){const old=(await this.pool.query('SELECT digest FROM provider_media_events WHERE id=$1',[event.id])).rows[0];if(old.digest!==digest)throw Error('Media event identity conflict');return {duplicate:true};}
  if(['participant_left','room_finished'].includes(event.event))await this.pool.query('UPDATE provider_commerce_agreements SET last_connected=false,last_observed_at=NULL WHERE room_name=$1',[event.room?.name]);
  // Webhooks invalidate continuity only. Authoritative snapshots establish it;
  // no webhook alone authorizes consumption, an invoice or a payment.
  return {duplicate:false};
 }
 async enforceStopped(){
  // Removing participants does not universally revoke tokens. Stop retires the
  // room and denies token minting. Repeated deletion covers old token rejoin
  // attempts during their remaining short join validity, without new charges.
  const rows=(await this.pool.query("SELECT room_name FROM provider_commerce_agreements WHERE kind='session' AND stopped_at>now()-interval '45 seconds'")).rows;
  for(const row of rows)await this.close(row.room_name);
 }
}
