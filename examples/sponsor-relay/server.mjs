import {createServer} from 'node:http';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';

const escape = value => String(value).replace(/[&<>"']/g, character =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const opaque = /^[A-Za-z0-9_-]{24,128}$/;

export function referenceApp(config) {
  const origin = new URL(config.origin).origin;
  const twillby = new URL(config.twillby).origin;
  if (!origin.startsWith('https://') || !twillby.startsWith('https://') ||
      !opaque.test(config.sponsorSecret) || !opaque.test(config.cookieKey) ||
      !Array.isArray(config.accessCodes) || !config.accessCodes.length ||
      config.accessCodes.some(code => !opaque.test(code))) throw Error('Invalid reference app configuration');
  const mac = value => createHmac('sha256', config.cookieKey).update(value).digest('base64url');
  const cases = new Map(config.accessCodes.map(code => [mac('access:'+code), mac('case:'+code)]));
  const allowed = new Set(cases.values());
  const equal = (left,right) => left.length===right.length && timingSafeEqual(Buffer.from(left),Buffer.from(right));
  async function sponsor(path,requestKey) {
    const response = await fetch(twillby+'/api/sponsor-integrations/handoff'+path,{
      method:'POST', redirect:'error', signal:AbortSignal.timeout(9000),
      headers:{authorization:'Bearer '+config.sponsorSecret,'content-type':'application/json'},
      body:JSON.stringify({requestKey}),
    });
    if(path && response.status===404)return null;
    if(!response.ok)throw Error('Sponsored help is temporarily unavailable');
    return response.json();
  }

  return createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','same-origin');
    res.setHeader('Content-Security-Policy',`default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${twillby}; frame-ancestors 'none'; base-uri 'none'`);
    res.setHeader('X-Content-Type-Options','nosniff');
    const path = new URL(req.url,origin).pathname;
    if (req.method === 'GET' && path === '/health') { res.writeHead(200);return res.end('ok'); }
    if (req.method === 'GET' && path === '/api/sample') {
      const verified = req.headers.authorization === 'Bearer relay-sandbox';
      res.writeHead(verified?200:401,{'Content-Type':'application/json'});
      return res.end(JSON.stringify(verified?{status:'connected'}:{error:'missing or invalid sandbox token'}));
    }
    const cookie = req.headers.cookie?.match(/(?:^|;\s*)__Host-relay=([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})(?:;|$)/);
    let key = cookie && allowed.has(cookie[1]) && equal(cookie[2],mac('cookie:'+cookie[1])) ? cookie[1] : undefined;
    let notice = '', checked = false;
    try {
      if (req.method === 'POST') {
        if (req.headers.origin !== origin) {res.writeHead(403);return res.end();}
        let body='';
        for await (const chunk of req) {
          body+=chunk;
          if(body.length>2048){res.writeHead(413);return res.end();}
        }
        const fields=new URLSearchParams(body);
        if(path==='/access'){
          key=cases.get(mac('access:'+fields.get('code')));
          if(key)res.setHeader('Set-Cookie','__Host-relay='+key+'.'+mac('cookie:'+key)+'; Secure; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800');
          notice=key?'Your sponsored test access is ready.':'This tester code is unavailable.';
        }else if(path==='/help' && key){
          const handoff=await sponsor('',key);
          const target=new URL(handoff.url);
          if(target.origin!==twillby || !/^\/app\/join\/[A-Za-z0-9_-]{43}$/.test(target.pathname))throw Error('Unexpected handoff URL');
          res.writeHead(303,{Location:target.href});
          return res.end();
        }else if(path==='/verify'){
          checked=fields.get('authorization')==='Bearer relay-sandbox';
          notice=checked?'200 OK. Your first request is connected.':'401 Unauthorized. The sample API requires an Authorization header.';
        }else{res.writeHead(404);return res.end();}
      }else if(req.method!=='GET'|| !['/','/resume'].includes(path)){res.writeHead(404);return res.end();}
    }catch{notice='Twillby is temporarily unavailable. Retry to reopen your existing request.';}
    let progress=null;
    if(key && req.method==='GET') {
      try{progress=await sponsor('/status',key);}
      catch{notice='Support status is temporarily unavailable. You can still retry the API request.';}
    }
    const status=progress?(progress.confirmed_resolution?'Sponsor confirmed the resolution':progress.paid_agreements?'Sponsored assistance delivered':progress.accepted?'Sponsored access accepted':progress.closed?'Invitation closed':'Invitation issued'):'';
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Relay API | First request</title>
<style>body{background:#f0f5f7;color:#132d38;font:16px system-ui;margin:0}header{background:#143440;color:#fff;padding:20px max(20px,calc((100vw - 720px)/2));font-weight:700}main{max-width:720px;margin:auto;padding:28px 20px 48px}section{background:#fff;border:1px solid #cbdde4;border-radius:16px;padding:22px;margin:16px 0}h1{font-size:clamp(32px,7vw,54px);margin:.4em 0}h2{margin-top:0}label,input,button{display:block}input,button{box-sizing:border-box;padding:12px;border-radius:8px;font:inherit}input{width:100%;border:1px solid #71929e;margin:8px 0}button{background:#155b60;color:#fff;border:0;cursor:pointer}code{background:#e6f0f1;padding:4px 8px;border-radius:5px}.state{padding:10px;background:#e7f4ef;border-radius:8px}a{color:#075f69}</style>
<header>Relay API · Sandbox</header><main><h1>Make your first API request</h1><p>Connect the sample endpoint using its Authorization header. If you get stuck, your sponsor has set aside testnet help.</p>
${notice?`<p class="state" role="status">${escape(notice)}</p>`:''}
<section><h2>Test the connection</h2><p><code>GET /api/sample</code></p><form action="/verify" method="post"><label for="authorization">Authorization header</label><input id="authorization" name="authorization" placeholder="Paste the sandbox header" maxlength="160"><button>Send test request</button></form>
${checked?'<p><a href="/api/sample">View the sample endpoint</a></p>':''}
<details><summary>Sandbox documentation</summary><p>For this endpoint, use <code>Bearer relay-sandbox</code> as the Authorization header.</p></details></section>
<section><h2>Sponsored help</h2>${status?`<p class="state">${escape(status)}</p>`:''}
${key?`<form action="/help" method="post"><button>${progress?'Reopen Twillby':'Request sponsored help'}</button></form>`:
'<form action="/access" method="post"><label for="code">Tester access code</label><input id="code" name="code" type="password" required maxlength="128"><button>Unlock sponsored help</button></form>'}
<p>Return here from Twillby to retry the API request. Sponsored charges use Pudge test CKB.</p></section></main></html>`);
  });
}

if (process.argv[2]) {
  const config = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  referenceApp(config).listen(config.port ?? 18964,'127.0.0.1',()=>console.log('Relay sandbox listening'));
}
