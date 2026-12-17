// Local WASM verification using a retained public invoice. No native RPC or spend.
import {chromium} from 'playwright-core';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const record=JSON.parse(readFileSync('../../.runtime/transactions/remote-accounts-browser-devnet-r3.json'));
const invoice=record.spend.receiver,encoded=record.spend.invoice;
assert.equal(typeof encoded,'string');
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{const page=await browser.newPage();await page.goto('http://127.0.0.1:8767/');const result=await page.evaluate(async({encoded,timestamp})=>{
 const wasm=await import('/pkg/twillby_fiber_browser.js');await wasm.default();
 const decode=(value,currency,now)=>JSON.parse(wasm.decodeSignedInvoice(value,currency,now));
 const valid=decode(encoded,'fibd',timestamp+1000),rejects=[];
 for(const args of [[encoded,'fibt',timestamp+1000],[encoded,'fibb',timestamp+1000],[encoded,'fibd',valid.expiresAtMs],[encoded,'fibd',timestamp-3000],[encoded,'fibd',NaN],[encoded.slice(0,-1)+(encoded.endsWith('q')?'p':'q'),'fibd',timestamp+1000]]){try{decode(...args);rejects.push(false);}catch{rejects.push(true);}}
 return {valid,rejects};
},{encoded,timestamp:Number(invoice.invoice.data.timestamp)});
 assert.equal(result.valid.paymentHash,record.spend.hash);assert.equal(result.valid.amountShannons,'1000000');assert.ok(result.rejects.every(Boolean));assert.equal(result.valid.destination.replace(/^0x/,''),invoice.invoice.data.attrs.find(a=>a.payee_public_key).payee_public_key.replace(/^0x/,''));
 console.log(JSON.stringify({localWasmInvoiceVerification:true,validSignedInvoice:true,negativeCases:result.rejects.length,network:'isolated-devnet',paymentDispatched:false}));
}finally{await browser.close();}
