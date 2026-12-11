export type AccountObservation={publicKey:string;network:'isolated-devnet'|'pudge-testnet';inboundShannons:string;localShannons:string;observedAt:string;channelIds:string[]};
import type {PaymentResult} from './treasury.js';
export interface MemberAccountObserver {observe(publicKey:string):Promise<AccountObservation>;payment(publicKey:string,paymentHash:string):Promise<PaymentResult>;exit(publicKey:string):Promise<{outputs:unknown[];returnedShannons:string}>}
type Rpc=(method:string,params:unknown[])=>Promise<any>;

/** Operator-configured read-only RPC only; member input can never select an endpoint. */
export class ExternalFiberAccountObserver implements MemberAccountObserver {
  constructor(private rpc:Rpc,private network:'isolated-devnet'|'pudge-testnet',private chainRpc?:Rpc){}
  async exit(publicKey:string){ return this.verifyClosedChannels(publicKey); }
  async channelExit(publicKey:string,channelId:string){
    if(!/^0x[0-9a-f]{64}$/.test(channelId))throw Error('Invalid channel identity');
    return this.verifyClosedChannels(publicKey,channelId);
  }
  private async verifyClosedChannels(publicKey:string,channelId?:string){
    await this.observe(publicKey);
    if(!this.chainRpc)throw Error('Independent closure verification is unavailable');
    const expectedChain=this.network==='isolated-devnet'?'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19':'0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606';
    if(await this.chainRpc('get_block_hash',['0x0'])!==expectedChain)throw Error('Independent closure network mismatch');
    const info=await this.rpc('node_info',[]),result=await this.rpc('list_channels',[{include_closed:true}]);
    const channels=Array.isArray(result?.channels)?result.channels.filter((c:any)=>!channelId||c.channel_id===channelId):[];
    if(!channels.length||channels.some((c:any)=>c.state?.state_name!=='Closed'||!c.shutdown_transaction_hash||(c.pending_tlcs||[]).length))
      throw Error(channelId?'Channel closure is not independently confirmed yet':'All account channels must finish closing first');
    const outputs:unknown[]=[];let returned=0n;
    const sameScript=(left:any,right:any)=>left?.code_hash===right?.code_hash&&left?.hash_type===right?.hash_type&&left?.args===right?.args;
    for(const channel of channels){
      const closed=await this.chainRpc('get_transaction',[channel.shutdown_transaction_hash,'0x2']);
      if(closed?.tx_status?.status!=='committed'||!closed.transaction)throw Error('Account closure is not committed');
      const tx=closed.transaction,point=channel.channel_outpoint;
      if(typeof point!=='string'||!/^0x[0-9a-f]{72}$/i.test(point)||tx.inputs?.length!==1)throw Error('Invalid account closure input');
      const index=Buffer.from(point.slice(66),'hex').readUInt32LE(0),input=tx.inputs[0].previous_output;
      if(input.tx_hash!==point.slice(0,66)||BigInt(input.index)!==BigInt(index))throw Error('Account closure funding input mismatch');
      const funding=await this.chainRpc('get_transaction',[input.tx_hash,'0x2']);
      const initial=BigInt(funding.transaction.outputs[index].capacity),total=tx.outputs.reduce((sum:bigint,item:any)=>sum+BigInt(item.capacity),0n),fee=initial-total;
      if(fee<0n||fee>1000000n||tx.outputs.some((o:any)=>o.type)||tx.outputs_data.some((data:string)=>data!=='0x'))throw Error('Account closure violates fee or asset policy');
      const owned=tx.outputs.flatMap((output:any,index:number)=>sameScript(output.lock,info.default_funding_lock_script)?[{output,index}]:[]);
      if(owned.length!==1)throw Error('Account closure destination is not independently verified');
      const live=await this.chainRpc('get_live_cell',[{tx_hash:channel.shutdown_transaction_hash,index:'0x'+owned[0].index.toString(16)},true]);
      if(live.status!=='live'||!sameScript(live.cell?.output?.lock,info.default_funding_lock_script))throw Error('Account exit output is not live');
      const capacity=BigInt(owned[0].output.capacity);returned+=capacity;
      outputs.push({channelId:channel.channel_id,transactionHash:channel.shutdown_transaction_hash,outputIndex:owned[0].index,capacityShannons:capacity.toString(),transactionFeeShannons:fee.toString(),destination:owned[0].output.lock,live:true,committed:true});
    }
    return {outputs,returnedShannons:returned.toString()};
  }
  async payment(publicKey:string,paymentHash:string):Promise<PaymentResult>{
    if(!/^0x[0-9a-f]{64}$/i.test(paymentHash))throw Error('Invalid payment hash');
    await this.observe(publicKey);
    try{
      const result=await this.rpc('get_payment',[{payment_hash:paymentHash}]);
      if(String(result?.payment_hash).toLowerCase()!==paymentHash.toLowerCase())return {state:'ambiguous'};
      const channels=await this.rpc('list_channels',[{only_pending:false}]);
      if(!Array.isArray(channels?.channels))return {state:'ambiguous'};
      if(channels.channels.some((channel:any)=>(channel.pending_tlcs||[]).some((tlc:any)=>String(tlc.payment_hash).toLowerCase()===paymentHash.toLowerCase())))return {state:'pending'};
      if(result.status==='Success')return {state:'settled',fee:BigInt(result.fee).toString(),evidence:{paymentHash}};
      if(result.status==='Failed')return {state:'failed',evidence:{paymentHash}};
      return {state:'pending'};
    }catch{return {state:'ambiguous'};}
  }
  async observe(publicKey:string):Promise<AccountObservation>{
    const chain=this.network==='isolated-devnet'?'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19':'0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606';
    const info=await this.rpc('node_info',[]);
    if(info?.chain_hash!==chain||String(info.pubkey).toLowerCase().replace(/^0x/,'')!==publicKey.toLowerCase().replace(/^0x/,''))throw Error('External account identity or network mismatch');
    const result=await this.rpc('list_channels',[{only_pending:false}]);
    if(!Array.isArray(result?.channels))throw Error('External account channels unavailable');
    let inbound=0n,local=0n;const channelIds:string[]=[];
    for(const channel of result.channels){
      if(channel.state?.state_name!=='ChannelReady'||!channel.enabled||(channel.pending_tlcs||[]).length)continue;
      const remote=BigInt(channel.remote_balance),balance=BigInt(channel.local_balance);
      if(remote<0n||balance<0n)throw Error('Invalid external account capacity');
      inbound+=remote;local+=balance;channelIds.push(channel.channel_id);
    }
    return {publicKey,network:this.network,inboundShannons:inbound.toString(),localShannons:local.toString(),observedAt:new Date().toISOString(),channelIds};
  }
}
