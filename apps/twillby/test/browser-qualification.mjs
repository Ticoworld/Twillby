// Disposable, testnet-only browser qualification. This is a standalone test tool,
// never included in the product build; the browser context and phrase are ephemeral.
import { chromium } from 'playwright-core';
import { randomBytes } from 'node:crypto';
const phrase=randomBytes(32).toString('base64url');
const browser=await chromium.launch({headless:true, executablePath:process.env.TWILLBY_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
const context=await browser.newContext(); const page=await context.newPage();
const events=[]; page.on('pageerror',e=>events.push({stage:'client_exception',message:e.message}));
page.on('console',message=>{if(message.type()==='error')events.push({stage:'console_error',message:message.text().slice(0,300)});});
page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.startsWith('/api/'))events.push({stage:'http_request',path:new URL(request.url()).pathname});});
page.on('requestfailed',request=>events.push({stage:'http_request_failed',path:new URL(request.url()).pathname,error:request.failure()?.errorText||'unknown'}));
try{
 await page.goto('http://127.0.0.1:8766/',{waitUntil:'networkidle'});
 await page.locator('#passphrase').fill(phrase);await page.locator('#create').click();
 await page.waitForFunction(() => document.querySelector('#account')?.textContent?.includes('Hosted LSP registration: required'),null,{timeout:30000}); events.push({stage:'create',result:'pass'});
 await page.reload({waitUntil:'networkidle'});await page.locator('#passphrase').fill(phrase);await page.locator('#unlock').click();
 await page.waitForFunction(() => document.querySelector('#account')?.textContent?.includes('Hosted LSP registration: required'),null,{timeout:30000});events.push({stage:'reopen',result:'pass'});
 const registerEnabled=await page.locator('#register').isEnabled();events.push({stage:'registration_control',enabled:registerEnabled});
 if(registerEnabled){const responsePromise=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/register',{timeout:35000}).catch(()=>null);await page.locator('#register').click();const response=await responsePromise;if(response){try{const j=await response.json();events.push({stage:'registration_response',http:response.status(),rpc_error_code:j.error?.code??null,upstream_status:j.upstream_status??null,helper_error_type:j.type??null,token_present:!!j.result?.access_token});}catch{events.push({stage:'registration_response',http:response.status(),body:'unreadable'});}await page.waitForTimeout(100);}else events.push({stage:'registration_response',result:'no HTTP response within helper timeout'});}
 const account=await page.locator('#account').innerText();
 const registrationQualified=account.includes('Hosted LSP registration: ready');
 events.push({stage:'registration',result:registrationQualified?'pass':'not-qualified',detail:registrationQualified?'registered':(await page.locator('#runtime').innerText()).slice(0,300)});
 if(!registrationQualified)process.exitCode=1;
 if(account.includes('Hosted LSP registration: ready')){await page.locator('#allocate').click();await page.waitForFunction(() => document.querySelector('#channel')?.textContent?.includes('Allocated durable browser channel signer.'),null,{timeout:10000});events.push({stage:'allocate',result:'pass'}); await page.reload({waitUntil:'networkidle'});await page.locator('#passphrase').fill(phrase);await page.locator('#unlock').click();await page.waitForFunction(() => document.querySelector('#account')?.textContent?.includes('Hosted LSP registration: ready'),null,{timeout:30000});if(await page.locator('#register').isEnabled())throw Error('Registration control must stay disabled after successful registration');await page.locator('#allocate').click();await page.waitForFunction(() => document.querySelector('#channel')?.textContent?.includes('Allocated durable browser channel signer.'),null,{timeout:10000});events.push({stage:'reopen_registered_signer',result:'pass'});}
}catch(e){events.push({stage:'harness',result:'failed',message:e instanceof Error?e.message.split('\n')[0]:'unknown', runtime:(await page.locator('#runtime').innerText().catch(()=>'' )).slice(0,300),channel:(await page.locator('#channel').innerText().catch(()=>'' )).slice(0,300)});process.exitCode=1;}
finally{console.log(JSON.stringify({network:'Pudge testnet',disposable:true,events},null,2));await browser.close();}
