import {unresolvedChannelTlcs} from '../../../packages/fiber-browser/js/member-spending-policy.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

export async function qualifyRemoteWithdrawal({record,wallet,credentials,save}) {
  for(const phase of ['session-cap','session-stop','review-accept','review-cancel'])assert.equal(record.services[phase]?.completed,true);
  if(record.withdrawal?.completed){
    const other=await wallet.context().newPage();
    try{
      await other.goto(wallet.url());await other.locator('#phrase').fill(credentials.unlock);await other.locator('#unlock').click();
      await other.waitForFunction(async()=>{
        const {held,pending}=await navigator.locks.query();
        return pending.some(request=>request.mode==='exclusive'&&held.some(lock=>lock.name===request.name&&lock.mode==='exclusive'));
      });
      assert.equal(await other.locator('#identity').textContent(),'');
      await wallet.locator('#lock').click();
      await other.locator('#status').filter({hasText:'Account unlocked'}).waitFor({timeout:90000});
      await other.getByText('Withdraw to your CKB address',{exact:true}).click();
      await other.locator('#withdrawalState').filter({hasText:record.withdrawal.approval.transactionHash}).waitFor();
      const event=other.waitForEvent('download');
      await other.getByRole('button',{name:'Download the CKB withdrawal key'}).click();
      const download=await event;
      try{
        const key=JSON.parse(readFileSync(await download.path()));
        assert.equal(key.network,'pudge-testnet');assert.deepEqual(key.lock,record.withdrawal.exitScript);
        const matches=await other.evaluate(async key=>{
          const wasm=await import('/pkg/twillby_fiber_browser.js');
          const lock=JSON.parse(wasm.memberExitLock(key.privateKey,key.lock.code_hash));
          return ['code_hash','hash_type','args'].every(field=>lock[field]===key.lock[field]);
        },key);
        assert.equal(matches,true);
      }finally{await download.delete();}
      record.withdrawal.recovery={exclusiveTabHandoff:true,localKeyExportMatchesCommittedOutput:true,sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()};
      save();console.log(JSON.stringify(record.withdrawal.recovery));
    }finally{await other.close();}
    return;
  }
  const browserState=()=>wallet.evaluate(async()=>{
    const wasm=await import('/pkg/twillby_fiber_browser.js');
    const data=JSON.parse(await wasm.loadWalletData(localStorage.getItem('twillby.member-wallet.database.v2')));
    const derived=JSON.parse(wasm.memberExitLock(data.exitSecret,data.exitScript.code_hash));
    return {ownershipVerified:['code_hash','hash_type','args'].every(key=>derived[key]===data.exitScript[key]),exitScript:data.exitScript,fundingAnchor:data.fundingAnchor,withdrawal:data.withdrawal};
  });
  const rpc=async(method,params)=>{
    const response=await fetch('http://172.23.32.1:18116/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(15000)});
    const body=await response.json();assert.equal(body.error,undefined);return body.result;
  };
  let local=await browserState();assert.equal(local.ownershipVerified,true);
  const item=record.withdrawal??={sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),...local};save();
  if(!item.before){
    assert.equal(local.withdrawal,undefined);
    const observed=await wallet.evaluate(async()=>JSON.parse(await window.twillbyRpc('fiber','list_channels','[{"include_closed":true}]','')));
    assert.equal(observed.error,undefined);
    item.before=observed.result.channels.find(channel=>channel.channel_id===record.opening.channelId);
    assert.equal(item.before.state.state_name,'ChannelReady');assert.equal(unresolvedChannelTlcs(item.before.pending_tlcs).length,0);
    assert.equal(await rpc('get_block_hash',['0x0']),'0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606');
    item.beforeFunding=await rpc('get_live_cell',[local.fundingAnchor,true]);assert.equal(item.beforeFunding.status,'live');save();
  }
  if(!local.withdrawal){
    for(const button of await wallet.getByRole('button',{name:'Stop this service',exact:true}).all()){
      if(await button.isEnabled())await button.click();
    }
    await wallet.getByText('Withdraw to your CKB address',{exact:true}).click();
    await wallet.getByRole('button',{name:'Request cooperative withdrawal',exact:true}).click();
    await wallet.locator('#withdrawalState').filter({hasText:/Withdrawal (requested|response unclear)/}).waitFor();
  }
  const end=Date.now()+250000;
  while(Date.now()<end){
    local=await browserState();if(local.withdrawal?.confirmedAt)break;
    if(await wallet.locator('#review').isVisible()){
      const review=JSON.parse(await wallet.locator('#signatureReview').textContent());
      assert.ok(review.withdrawal,'Only approve the exact cooperative withdrawal during this phase');
      assert.deepEqual(review.withdrawal.destination,local.exitScript);
      assert.equal(BigInt(review.withdrawal.amountShannons),10000000000n+BigInt(item.before.local_balance)-BigInt(review.withdrawal.feeShannons));
      item.approval=review.withdrawal;save();
      await wallet.locator('#approveSignature').click();
    }
    await new Promise(resolve=>setTimeout(resolve,750));
  }
  const confirmed=local.withdrawal;assert.ok(confirmed?.confirmedAt);
  const approval=confirmed.approval;
  const onChain=await rpc('get_transaction',[approval.transactionHash,'0x2']);assert.equal(onChain.tx_status.status,'committed');
  const output=await rpc('get_live_cell',[{tx_hash:approval.transactionHash,index:'0x'+approval.index.toString(16)},true]);assert.equal(output.status,'live');
  assert.deepEqual(output.cell.output.lock,local.exitScript);
  assert.equal(BigInt(output.cell.output.capacity),BigInt(approval.amountShannons));
  assert.deepEqual(onChain.transaction.inputs[0].previous_output,local.fundingAnchor);
  assert.equal(BigInt(item.beforeFunding.cell.output.capacity)-onChain.transaction.outputs.reduce((sum,out)=>sum+BigInt(out.capacity),0n),BigInt(approval.feeShannons));
  await wallet.reload();await wallet.locator('#phrase').fill(credentials.unlock);await wallet.locator('#unlock').click();
  await wallet.locator('#status').filter({hasText:'Account unlocked'}).waitFor({timeout:90000});
  const reopened=await browserState();assert.equal(reopened.ownershipVerified,true);assert.equal(reopened.withdrawal.confirmedAt,confirmed.confirmedAt);
  Object.assign(item,{approval,onChain,output,reopened:true,completed:true,confirmedAt:confirmed.confirmedAt});save();
  console.log(JSON.stringify({phase:'withdrawal',publicPudge:true,hash:approval.transactionHash,amountShannons:approval.amountShannons,feeShannons:approval.feeShannons,memberOwnershipVerified:true,reopened:true}));
}
