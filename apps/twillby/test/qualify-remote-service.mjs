import {unresolvedChannelTlcs} from '../../../packages/fiber-browser/js/member-spending-policy.mjs';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

export async function qualifyRemoteService({phase,record,prior,privateRoot,origin,context,page,wallet,credentials,call,save}) {
  assert.equal(record.personal?.completed,true);
  record.services??={};
  if(record.services[phase]?.completed)return;
  if(process.argv.includes('--fresh-after-empty-session')){
    assert.ok(phase.startsWith('session'));
    const original=record.services[phase];assert.ok(original?.id);
    const outcome=await call(context,'/commerce/agreements/'+original.id);
    assert.equal(outcome.state,'finished');
    assert.ok(outcome.units.length===0||original.confirmedNoSend&&outcome.units.length===1&&outcome.units[0].state==='failed');
    assert.equal(outcome.reserved_shannons,'0');assert.equal(outcome.spent_shannons,'0');
    record.emptySessionAttempts??=[];record.emptySessionAttempts.push({...original,agreement:outcome});
    delete record.services[phase];save();
  }
  const session=phase.startsWith('session'),cancel=phase==='review-cancel';
  const offer=prior.offers[session?'session':'review'];
  const maxFee=10000n,rate=BigInt(offer.rate_shannons),maxUnits=session?3:1;
  const cap=((rate+maxFee)*BigInt(maxUnits)).toString();
  const item=record.services[phase]??={key:randomUUID(),sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),syntheticMedia:session};
  save();
  const rawNative=async(port,method,params=[])=>{
    const token=readFileSync('//wsl.localhost/Ubuntu/home/timot/twillby-work/tw-wo005b-pudge/secrets/observer.biscuit','utf8').trim();
    const response=await fetch(`http://127.0.0.1:${port}`,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(15000)});
    const body=await response.json();assert.equal(body.error,undefined);return body.result;
  };
  const own=async(method,params)=>{
    const body=await wallet.evaluate(async({method,params})=>JSON.parse(await window.twillbyRpc('fiber',method,JSON.stringify(params),'')),{method,params});
    assert.equal(body.error,undefined);return body.result;
  };
  const snapshot=async()=>({at:new Date().toISOString(),member:(await own('list_channels',[{include_closed:true}])).channels.find(c=>c.channel_id===record.opening.channelId),treasury:await rawNative(18514,'list_channels',[{include_closed:true}]),provider:await rawNative(18515,'list_channels',[{include_closed:true}]),budget:await call(context,'/commerce/programmes/'+prior.programme.id+'/budget')});
  if(!item.before){item.before=await snapshot();assert.equal(unresolvedChannelTlcs(item.before.member.pending_tlcs).length,0);save();}
  if(!item.id){
    item.id=(await call(context,'/commerce/agreements',{offerId:offer.id,funding:'personal',key:item.key,cap,confirm:true})).id;
    save();
  }
  const agreementPath='/commerce/agreements/'+item.id;
  async function openAgreement(target){
    await target.goto(origin);
    await target.evaluate(({programme,id})=>sessionStorage.setItem('twillby:commerce:'+programme,id),{programme:prior.programme.id,id:item.id});
    await target.getByRole('button',{name:prior.community.name,exact:false}).click();
    await target.getByRole('button',{name:prior.programme.name,exact:false}).click();
    await target.getByRole('button',{name:'Sessions & reviews',exact:true}).click();
  }
  const host=await context.browser().newContext({permissions:session?['camera','microphone']:[]});
  try{
    const hostUser=JSON.parse(readFileSync(privateRoot+'pudge-qualification.private.json')).users.host;
    await call(host,'/auth/sign-in/email',{email:hostUser.email,password:hostUser.password});
    assert.equal((await call(host,'/me')).id,hostUser.id);
    let agreement=await call(context,agreementPath);
    if(process.argv.includes('--reconcile-service-nosend')){
      assert.equal(agreement.units.length,1);
      const hash=agreement.units[0].payment_hash,end=Date.now()+90000;
      while(Date.now()<end&&agreement.units[0].state!=='failed'){
        await new Promise(resolve=>setTimeout(resolve,750));agreement=await call(context,agreementPath);
      }
      assert.equal(agreement.units[0].state,'failed');assert.equal(agreement.reserved_shannons,'0');
      const proof=await wallet.evaluate(async hash=>{
        const wasm=await import('/pkg/twillby_fiber_browser.js');
        const data=JSON.parse(await wasm.loadWalletData(localStorage.getItem('twillby.member-wallet.database.v2')));
        return {noSend:data.noSendHashes?.[hash],attempted:Boolean(data.payments?.[hash])};
      },hash);
      assert.ok(proof.noSend);assert.equal(proof.attempted,false);
      const after=await snapshot();assert.equal(after.member.local_balance,item.before.member.local_balance);assert.equal(unresolvedChannelTlcs(after.member.pending_tlcs).length,0);
      item.agreement=agreement;item.confirmedNoSend=proof.noSend;item.after=after;save();
      console.log(JSON.stringify({phase,hash,independentlyVerifiedNotSent:true}));return;
    }
    if(!item.startedAt&&agreement.state==='authorized'){
      await openAgreement(page);
      if(session){
        const hostPage=await host.newPage();await openAgreement(hostPage);
        await hostPage.getByRole('button',{name:'Open host room',exact:true}).click();
        await hostPage.getByLabel('Shared working notes and next steps').fill('Record the verification input and result. Ask a peer to reproduce the outcome before publishing.');
        await hostPage.getByRole('button',{name:'Publish session checkpoint notes',exact:true}).click();
      }else{
        await page.getByLabel('Work type').selectOption('document');
        await page.getByLabel('Title',{exact:true}).fill('Practical peer verification guide');
        await page.getByLabel('Your artifact').fill('Record the network, exact financial terms, initial balance, verified earnings and the delivered artifact. Have a peer repeat the verification independently.');
        await page.getByLabel('What should the provider help you resolve?').fill('Which checks make this guide independently reproducible?');
      }
      const navigation=wallet.waitForEvent('domcontentloaded',{timeout:45000});navigation.catch(()=>{});
      await page.getByRole('button',{name:session?'Join session':'Submit funded review request',exact:true}).click();
      item.startedAt=new Date().toISOString();save();
      await navigation;
      await wallet.locator('#network').filter({hasText:'Pudge testnet'}).waitFor();
      await wallet.locator('#phrase').fill(credentials.unlock);
      await wallet.locator('#unlock').click();
      await wallet.locator('#ownerReview').waitFor({state:'visible'});
      const terms=JSON.parse(await wallet.locator('#ownerTerms').textContent());
      const provider=await rawNative(18515,'node_info');
      assert.equal(provider.chain_hash,'0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606');
      for(const [key,value] of Object.entries({id:item.id,memberId:record.memberId,providerKey:provider.pubkey.replace(/^0x/,''),rate:rate.toString(),maxFee:maxFee.toString(),cap,maxUnits,kind:session?'session':'review'}))assert.equal(terms[key],value);
      item.terms=terms;save();
      await wallet.locator('#approveOwner').click();
      await wallet.locator('#status').filter({hasText:'Exact service approved.'}).waitFor({timeout:30000});
    }
    const end=Date.now()+220000;
    while(Date.now()<end){
      agreement=await call(context,agreementPath);item.agreement=agreement;save();
      if(cancel&&await wallet.locator('#reviewCancellation').isVisible()){
        const unit=agreement.units[0];assert.equal(unit.decision,'cancel');
        assert.equal(await wallet.locator('#cancellationHash').textContent(),unit.payment_hash);
        const receiver=await rawNative(18515,'get_invoice',[{payment_hash:unit.payment_hash}]);assert.equal(receiver.status,'Cancelled');
        await wallet.locator('#approveCancellation').click();
      }
      if(await wallet.locator('#review').isVisible()){
        const review=JSON.parse(await wallet.locator('#signatureReview').textContent());
        assert.ok(['CommitmentTransaction','Revocation'].includes(review.intent));
        for(const tlc of review.commitment?.tlcs||[])assert.ok(agreement.units.some(unit=>unit.payment_hash===tlc.payment_hash));
        await wallet.locator('#approveSignature').click();
      }
      if(phase==='session-stop'&&!item.stoppedAt&&agreement.units.some(unit=>unit.state==='settled')){
        await wallet.locator('#approvedServices article').filter({hasText:'session · '+item.terms.providerKey}).getByRole('button',{name:'Stop this service',exact:true}).filter({visible:true}).last().click();
        item.stoppedAt=new Date().toISOString();save();
        await page.getByRole('button',{name:'Stop session',exact:true}).click();
      }
      if(!session&&!item.decisionAt&&agreement.units[0]?.state==='held'){
        const unit=agreement.units[0];
        item.held??={unit,sender:await own('get_payment',[{payment_hash:unit.payment_hash}]),receiver:await rawNative(18515,'get_invoice',[{payment_hash:unit.payment_hash}])};save();
        assert.equal(item.held.receiver.status,'Received');
        if(!cancel&&!unit.delivery)await call(host,'/commerce/units/'+unit.id+'/delivery',{delivery:{summary:'The guide makes the ownership and financial verification steps concrete.',strengths:'It clearly separates approved claims from received funds.',actions:'Add the original payment hash and the independent receiver result. Ask a peer to reproduce the balance checks.',criteria:agreement.requirements.map(requirement=>({requirement,met:true,note:'The guide provides a concrete check with independent evidence.'}))}});
        await page.getByRole('button',{name:cancel?'Cancel review payment':'Accept delivery and release payment',exact:true}).click();
        item.decisionAt=new Date().toISOString();save();
      }
      if(['finished','failed'].includes(agreement.state)&&agreement.reserved_shannons==='0'&&agreement.units.every(unit=>['settled','failed'].includes(unit.state)))break;
      await new Promise(resolve=>setTimeout(resolve,350));
    }
    assert.equal(agreement.state,'finished');assert.equal(agreement.reserved_shannons,'0');
    const settled=agreement.units.filter(unit=>unit.state==='settled');
    if(phase==='session-cap')assert.equal(settled.length,maxUnits);
    if(phase==='session-stop')assert.ok(item.stoppedAt&&settled.length>=1&&settled.length<maxUnits);
    if(!session)assert.equal(agreement.units[0]?.state,cancel?'failed':'settled');
    item.payments=[];
    for(const unit of agreement.units.filter(unit=>unit.state==='settled'||cancel)){
      const sender=await own('get_payment',[{payment_hash:unit.payment_hash}]),receiver=await rawNative(18515,'get_invoice',[{payment_hash:unit.payment_hash}]);
      assert.equal(sender.status,cancel?'Failed':'Success');assert.equal(receiver.status,cancel?'Cancelled':'Paid');
      if(!cancel)assert.ok(unit.provider_receipt);
      if(!session&&!cancel)assert.ok(unit.delivery);
      item.payments.push({unit,sender,receiver});
    }
    item.after=await snapshot();assert.equal(unresolvedChannelTlcs(item.after.member.pending_tlcs).length,0);
    const debit=cancel?0n:item.payments.reduce((sum,p)=>sum+BigInt(p.unit.amount_shannons)+BigInt(p.sender.fee),0n);
    assert.equal(BigInt(item.before.member.local_balance)-BigInt(item.after.member.local_balance),debit);
    assert.equal(BigInt(agreement.spent_shannons),debit);assert.ok(debit<=BigInt(cap));
    for(const field of ['spent','reserved','task_reserved'])assert.equal(item.after.budget[field],item.before.budget[field]);
    item.completed=true;item.confirmedAt=new Date().toISOString();save();
    console.log(JSON.stringify({phase,publicPudge:true,hashes:item.payments.map(p=>p.unit.payment_hash),memberDebitShannons:debit.toString(),syntheticMedia:session}));
  }finally{await host.close();}
}
