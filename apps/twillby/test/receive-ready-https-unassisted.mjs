import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fiberClient} from '../../../examples/receive-ready/verifier.mjs';
const base=process.env.RR_STAGE_ORIGIN;
const customer=fiberClient(process.env.RR_STAGE_CUSTOMER_RPC), verifier=fiberClient(process.env.RR_STAGE_RPC);
const info=await customer('node_info');
const browser=await chromium.launch({executablePath:process.env.TWILLBY_CHROMIUM_EXECUTABLE});
try {
 const page=await browser.newPage({ignoreHTTPSErrors:true});
 await page.goto(base);
 // With a built-in browser node, the form for an external node is folded away.
 const own=page.getByText('Use my own Fiber node instead');
 if(await own.count())await own.click();
 await page.locator('input[name=node]').fill(info.pubkey);
 await page.locator('form[action="/start"] input[name=code]').fill(readFileSync(join(process.env.RR_STAGE_DIR,'access.txt'),'utf8'));
 await page.getByRole('button',{name:'Start',exact:true}).click();
 try{await page.locator('[data-outbound-invoice]').waitFor({timeout:20000});}catch(error){console.log((await page.getByRole('alert').allTextContents()).join(' '));throw error;}
 const outbound=await page.locator('[data-outbound-invoice]').innerText();
 await page.getByRole('button',{name:/Open my case/}).click();
 await page.getByRole('button',{name:'Accept case'}).click();
 await page.waitForURL(base+'/');
 const sent=await customer('send_payment',[{invoice:outbound,max_fee_amount:'0x0',keysend:false,allow_self_payment:false}]);
 async function poll(fn,status){
  for(let i=0;i<24;i++){
   const v=await fn();
   if(v.status===status)return v;
   await delay(750);
  }
  throw Error('No '+status);
 }
 await poll(()=>verifier('get_invoice',[{payment_hash:sent.payment_hash}]),'Paid');
 await page.reload();
 const terms=await page.locator('[data-inbound-amount]').evaluate(node=>({amount:node.dataset.inboundAmount,description:node.dataset.inboundDescription}));
 const invoice=await customer('new_invoice',[{currency:'Fibt',description:terms.description,amount:'0x'+BigInt(terms.amount).toString(16),expiry:'0x384',hash_algorithm:'sha256'}]);
 await page.locator('textarea[name=invoice]').fill(invoice.invoice_address);
 await page.getByRole('button',{name:/Verify both payments/}).click();
 for(let n=0;n<15;n++){
  if(await page.getByText('Verified: your node received our payment').count())break;
  await delay(3300);
  const check=page.getByRole('button',{name:'Check again'});
  if(await check.count())await check.first().click(); else await page.reload();
 }
 await page.getByText('Verified: your node received our payment').waitFor({timeout:5000});
 const inbound=invoice.invoice.data.payment_hash;
 const [first,second,received]=await Promise.all([
  poll(()=>customer('get_payment',[{payment_hash:sent.payment_hash}]),'Success'),
  poll(()=>verifier('get_payment',[{payment_hash:inbound}]),'Success'),
  poll(()=>customer('get_invoice',[{payment_hash:inbound}]),'Paid'),
 ]);
 const record={observedAt:new Date().toISOString(),stage:base,network:info.chain_hash,customerNode:info.pubkey,assistanceBooked:false,customerSigningRuntime:'Independent native FNN',outbound:{hash:sent.payment_hash,payer:first.status,invoice:'Paid',fee:first.fee},inbound:{hash:inbound,payer:second.status,invoice:received.status,fee:second.fee},principalShannons:terms.amount};
 writeFileSync(process.env.RR_EVIDENCE_FILE,JSON.stringify(record,null,2)+'\n',{flag:'wx'});
 console.log(record);
}finally{await browser.close()}
